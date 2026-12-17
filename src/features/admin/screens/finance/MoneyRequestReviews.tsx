import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { hasServerPermission, session } from '../../state/access';
import { useDb } from '../../state/db';
import { Card, Section } from '../../ui/Card';
import { OutlineBtn } from '../../ui/Controls';
import { KeyValue } from '../../ui/Lists';
import { Txt } from '../../ui/Txt';

const PAGE_SIZE = 50;
const labels = {
  uncredited_refund: 'Refund required',
  credited_refund_review: 'Refund after credit',
  unattached_checkout: 'Checkout reference unavailable',
} as const;
type ReviewState = keyof typeof labels;
type Review = {
  paymentId: string;
  requestId: string;
  state: ReviewState;
  currency: string;
  captured: number | null;
  remaining: number | null;
  refundedAfterCredit: number | null;
};
type Ready = { status: 'ready'; rows: Review[]; hasMore: boolean; continuation: 'idle' | 'loading' | 'failed' };
type ReadState = Ready | { status: 'loading' | 'failed' | 'denied' | 'unavailable' };

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const currencies = new Set(['USD', 'HTG', 'DOP', 'CAD', 'PHP']);

function minorUnits(value: unknown): number | null {
  const amount = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof amount === 'number' && Number.isSafeInteger(amount) && amount >= 0 ? amount : null;
}

function readPage(value: unknown, after: string | null): Review[] {
  if (!Array.isArray(value) || value.length > PAGE_SIZE) throw new Error('Invalid money request review page');
  let previous = after;
  return value.map((row: Record<string, unknown>) => {
    if (!row || typeof row.payment_id !== 'string' || !uuid.test(row.payment_id)
      || (previous !== null && row.payment_id <= previous)
      || typeof row.request_id !== 'string' || !uuid.test(row.request_id)
      || typeof row.currency !== 'string' || !currencies.has(row.currency)
      || typeof row.review_state !== 'string' || !Object.hasOwn(labels, row.review_state)) {
      throw new Error('Invalid money request review row');
    }
    const state = row.review_state as ReviewState;
    const captured = minorUnits(row.captured_minor), remaining = minorUnits(row.refund_remaining_minor);
    const refundedAfterCredit = minorUnits(row.refunded_after_credit_minor);
    if (state === 'unattached_checkout'
      ? [row.captured_minor, row.refund_remaining_minor, row.refunded_after_credit_minor].some(amount => amount !== null)
      : captured === null || remaining === null || refundedAfterCredit === null) {
      throw new Error('Invalid money request review amounts');
    }
    previous = row.payment_id;
    return { paymentId: row.payment_id, requestId: row.request_id, state, currency: row.currency, captured, remaining, refundedAfterCredit };
  });
}

function displayMoney(currency: string, minor: number | null) {
  if (minor === null) return 'Unavailable';
  return `${currency} ${Math.floor(minor / 100).toLocaleString('en-US')}.${String(minor % 100).padStart(2, '0')}`;
}

export function MoneyRequestReviews() {
  useDb();
  const owner = session.userId;
  if (!owner || !hasServerPermission('finance.view', 'view')) return null;
  return <ReviewQueue key={owner} owner={owner} />;
}

function ReviewQueue({ owner }: { owner: string }) {
  const [read, setRead] = useState<ReadState>({ status: 'loading' });
  const pending = useRef<AbortController | null>(null);

  const load = useCallback(async (previous?: Ready) => {
    const mayRead = () => session.userId === owner && hasServerPermission('finance.view', 'view');
    if (!mayRead() || pending.current) return;
    const request = new AbortController();
    const after = previous?.rows.at(-1)?.paymentId ?? null;
    pending.current = request;
    const canCommit = () => pending.current === request && !request.signal.aborted && mayRead();
    const fail = () => setRead(previous ? { ...previous, continuation: 'failed' } : { status: 'failed' });
    setRead(previous ? { ...previous, continuation: 'loading' } : { status: 'loading' });
    try {
      const { data, error } = await supabase.rpc('wantiss_admin_money_request_reviews', { p_after: after, p_limit: PAGE_SIZE })
        .abortSignal(request.signal);
      if (!canCommit()) return;
      if (error?.code === '42501') { setRead({ status: 'denied' }); return; }
      if (error?.code === 'PGRST202' || error?.code === '42883') { setRead({ status: 'unavailable' }); return; }
      if (error) { fail(); return; }
      const page = readPage(data, after);
      setRead({ status: 'ready', rows: [...(previous?.rows ?? []), ...page], hasMore: page.length === PAGE_SIZE, continuation: 'idle' });
    } catch { if (canCommit()) fail(); }
    finally { if (pending.current === request) pending.current = null; }
  }, [owner]);

  useEffect(() => {
    void load();
    return () => { pending.current?.abort(); pending.current = null; };
  }, [load]);

  const busy = read.status === 'loading' || (read.status === 'ready' && read.continuation === 'loading');
  return <Section title="Money request exceptions" right={
    <OutlineBtn disabled={busy} onPress={() => void load()}>{read.status === 'failed' ? 'Retry' : 'Refresh'}</OutlineBtn>
  }>
    {read.status === 'loading' ? <Txt mut accessibilityLiveRegion="polite">Loading money request exceptions…</Txt> : null}
    {read.status === 'failed' ? <Txt accessibilityRole="alert">Money request exceptions could not be loaded.</Txt> : null}
    {read.status === 'unavailable' ? <Txt mut>Money request exception review is awaiting backend rollout.</Txt> : null}
    {read.status === 'denied' ? <Txt mut>Finance access is required to view these exceptions.</Txt> : null}
    {read.status === 'ready' && !read.rows.length ? <Txt mut>No unresolved money request exceptions.</Txt> : null}
    {read.status === 'ready' ? read.rows.map(row => {
      const details: [string, string][] = [['Payment reference', row.paymentId], ['Request reference', row.requestId]];
      if (row.state !== 'unattached_checkout') details.push(['Captured amount', displayMoney(row.currency, row.captured)]);
      if (row.state === 'uncredited_refund') details.push(['Refund remaining', displayMoney(row.currency, row.remaining)]);
      if (row.state === 'credited_refund_review') details.push(['Refunded after credit', displayMoney(row.currency, row.refundedAfterCredit)]);
      return <Card key={row.paymentId}>
        <Txt weight={600}>{labels[row.state]}</Txt>
        <KeyValue rows={details} />
      </Card>;
    }) : null}
    {read.status === 'ready' && read.hasMore ? <>
      {read.continuation === 'failed' ? <Txt accessibilityRole="alert">The next page could not be loaded.</Txt> : null}
      <OutlineBtn disabled={busy} onPress={() => void load(read)}>
        {read.continuation === 'failed' ? 'Retry next page' : busy ? 'Loading more…' : 'Load more'}
      </OutlineBtn>
    </> : null}
  </Section>;
}
