import { WalletPolicyEditor } from './WalletPolicyEditor';
import { FinanceAvailabilityNotice } from './FinanceAvailabilityNotice';
import { MoneyRequestReviews } from './MoneyRequestReviews';
import {GoodiesSettlementAdmin} from '../goodies/GoodiesSettlementAdmin';
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { adminSnapshotStatus, bump, dataMode, db, mny, ui, useDb } from '../../state/db';
import { can, hasServerPermission, session } from '../../state/access';
import { REQ, useGuard } from '../../state/requirements';
import { useNav } from '../../shell/Nav';
import { useOpen } from '../../overlays/registry';
import { AdminSnapshotBoundary } from '../../ui/AdminSnapshotBoundary';
import { Card, CardTitle, Section } from '../../ui/Card';
import { Btn, Chips, Pill, Row, SearchInput, SelectMenu, StatusPill } from '../../ui/Controls';
import { useForm } from '../../ui/FormSheet';
import { Heading } from '../../ui/Heading';
import { AppIcon } from '../../ui/AppIcon';
import { ListRows, Small, Table } from '../../ui/Lists';
import { LineChart } from '../../ui/Charts';
import { useToast } from '../../ui/Toast';
import { Txt } from '../../ui/Txt';
import { useTheme } from '../../theme/ThemeContext';
import { listFinancialActions, requestFinancialAction, reviewFinancialAction, type AdminFinancialAction } from '../../lib/adminBackend';

const sum = (a: { a: number }[]) => a.reduce((n, x) => n + x.a, 0);

type FinancialActionRead = { owner: string | null } & (
  { state: 'loading' | 'failed' } | { state: 'ready'; actions: AdminFinancialAction[] }
);

export const txRows = () => {
  const q = String(ui.fq).toLowerCase();
  return db.INV.filter((x) => (ui.fs === 'All' || (ui.fs === 'Refunds' ? x.rq || x.s === 'Refunded' || x.s === 'Refund pending' : x.s === ui.fs)) && (!q || (x.id + x.f + x.u).toLowerCase().includes(q)));
};

export function FinanceScreen() {
  useDb();
  const { go } = useNav();
  const open = useOpen();
  const form = useForm();
  const guard = useGuard();
  const toast = useToast();
  const { c } = useTheme();
  const owner = session.userId;
  const liveFinance = Boolean(owner) || dataMode === 'live';
  const snapshotReady = !liveFinance || adminSnapshotStatus.finance === 'ready';
  const withSnapshot = (content: React.ReactNode) => liveFinance
    ? <AdminSnapshotBoundary domain="finance">{content}</AdminSnapshotBoundary>
    : content;
  const transactionTab = ui.fv === 'Transactions';
  const mayReadActions = hasServerPermission('finance.view', 'view');
  const mayReviewActions = hasServerPermission('finance.approve', 'manage');
  const [actionRead, setActionRead] = useState<FinancialActionRead>({ owner, state: 'loading' });
  const actionReadId = useRef(0);
  const refreshFinancialActions = async () => {
    if (session.userId !== owner || ui.fv !== 'Transactions' || !hasServerPermission('finance.view', 'view')) return;
    const readId = ++actionReadId.current;
    const canCommit = () => actionReadId.current === readId && session.userId === owner;
    setActionRead({ owner, state: 'loading' });
    try {
      const actions = await listFinancialActions();
      if (canCommit()) setActionRead({ owner, state: 'ready', actions });
    } catch {
      if (canCommit()) setActionRead({ owner, state: 'failed' });
    }
  };
  useEffect(() => {
    if (transactionTab && mayReadActions) void refreshFinancialActions();
    return () => { actionReadId.current += 1; };
  }, [owner, transactionTab, mayReadActions]);
  const set = (k: string, v: unknown) => { ui[k] = v; bump(); };
  const cs = db.INV.filter((x) => x.s === 'Completed'), ps = db.INV.filter((x) => x.s === 'Pending'), fl = db.INV.filter((x) => x.s === 'Failed');

  const manual = () => form({ title: 'Manual adjustment', fields: [
    { id: 'l', label: 'Linked transaction', type: 'select', options: db.INV.map((x) => x.id), required: true },
    { id: 't', label: 'Direction', type: 'select', options: ['Credit', 'Debit'], required: true },
    { id: 'a', label: 'Amount ($)', type: 'number', required: true }, { id: 'r', label: 'Reason', type: 'textarea', required: true }],
    buttons: [{ label: 'Record adjustment', key: 's', primary: true }], sub: 'This adds a new entry for review. The original transaction is never edited.',
    onSubmit: async (_k, v) => {
      if (!(+v.a > 0)) return 'Enter an amount above zero.';
      const o = db.INV.find((x) => x.id === v.l);
      if (!o || !o.u) return 'Select a real transaction with a target user.';
      try {
        await requestFinancialAction({
          actionType: 'wallet_adjustment', transactionId: o.id, targetUserId: o.u,
          amount: +v.a, direction: String(v.t).toLowerCase() as 'credit' | 'debit', reason: String(v.r),
        });
        await refreshFinancialActions();
        toast('Adjustment request saved for review. The wallet has not changed yet.');
      } catch (e) { return e instanceof Error ? e.message : 'Adjustment request could not be saved.'; }
    } });

  const reviewAction = (action: AdminFinancialAction) => form({
    title: action.action_type === 'refund_request' ? 'Review refund request' : 'Review wallet adjustment',
    sub: action.action_type === 'refund_request' ? 'Approval queues this request for payment-provider processing. No money moves here.' : 'Approval changes the wallet balance and writes a ledger entry.',
    fields: [{ id: 'reason', label: 'Review reason', type: 'textarea', required: true }],
    buttons: [{ label: 'Approve', key: 'approve', primary: true }, { label: 'Reject', key: 'reject' }],
    onSubmit: async (key, values) => {
      try {
        await reviewFinancialAction(action.id, key === 'approve' ? 'approve' : 'reject', String(values.reason));
        await refreshFinancialActions();
        toast(key === 'approve' ? (action.action_type === 'refund_request' ? 'Refund queued for provider processing.' : 'Wallet adjustment approved.') : 'Financial request rejected.');
      } catch (e) { return e instanceof Error ? e.message : 'Financial action could not be reviewed.'; }
    },
  });
  const right = (label: string, extra?: string) => (<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{extra === 'navigate' ? <AppIcon name="chevron-right" size={12} /> : extra ? <Txt size={10.1}>{extra}</Txt> : null}<StatusPill label={label} /></View>);
  const currentActionRead = actionRead.owner === owner ? actionRead : null;
  const actionRows = (currentActionRead?.state === 'ready' ? currentActionRead.actions : []).map((action) => ({
    key: action.id,
    main: (action.action_type === 'refund_request' ? 'Refund request' : 'Wallet adjustment') + ' · ' + mny(action.amount),
    sub: action.target_user_id + ' · ' + action.reason,
    right: right(action.status === 'pending_provider' ? 'Provider action required' : action.status,
      mayReviewActions && action.status === 'pending' ? 'navigate' : undefined),
    onPress: mayReviewActions && action.status === 'pending' ? () => reviewAction(action) : undefined,
  }));
  const txTable = () => {
    const r = txRows();
    return r.length ? (
      <Table columns={[{ title: 'Reference', flex: 1.1 }, { title: 'Feature', flex: 1.5 }, { title: 'Date', flex: 1 }, { title: 'Amount', flex: 1 }, { title: 'Status', flex: 1.3 }]}
        rows={r.map((x) => ({ key: x.id, onPress: () => open('inv', x.id), cells: [x.id, <View key="f"><Txt size={9.5}>{x.f}</Txt><Small>{x.u}</Small></View>, <View key="d"><Txt size={9.5}>{x.d}</Txt><Small>{x.n}</Small></View>, <Txt key="a" size={9.5} weight={500}>{mny(x.a)}</Txt>, <StatusPill key="s" label={x.s} small />] }))} />
    ) : <Txt size={12} mut align="center" style={{ paddingVertical: 14 }}>No transactions match these filters.</Txt>;
  };

  let body;
  if (ui.fv === 'Wallet policy') { body = <WalletPolicyEditor />; } else if (ui.fv === 'Goodies settlement') {body=<GoodiesSettlementAdmin/>;} else if (ui.fv === 'Transactions') {
    body = (
      <>
        <Card>
          <CardTitle title="Financial action requests" right={mayReadActions ? (
            <Btn disabled={currentActionRead?.state === 'loading'} onPress={() => void refreshFinancialActions()}>
              {currentActionRead?.state === 'failed' ? 'Retry' : 'Refresh'}
            </Btn>
          ) : undefined} />
          {mayReadActions && currentActionRead?.state === 'ready' && actionRows.length ? <ListRows rows={actionRows} /> : (
            <Txt size={12} mut align="center" accessibilityLiveRegion="polite" style={{ paddingVertical: 12 }}>
              {!mayReadActions ? 'Viewing financial action requests requires Finance access.'
                : currentActionRead?.state === 'ready' ? 'No financial action requests.'
                : currentActionRead?.state === 'failed' ? 'Financial action requests could not be loaded.'
                : 'Loading financial action requests…'}
            </Txt>
          )}
        </Card>
        {liveFinance ? <Card>
          <CardTitle title="Wallet volume" />
          <Txt size={12} mut>Wallet volume history is unavailable.</Txt>
        </Card> : <Card>
          <CardTitle title="Wallet volume" right={['6M', '12M'].map((m) => <Pill key={m} on={ui.fm === m} onPress={() => set('fm', m)}>{m}</Pill>)} />
          <LineChart vals={ui.fm === '6M' ? [30, 60, 45, 12, 5, 35, 125] : [20, 40, 55, 70, 50, 80, 95, 60, 75, 90, 110, 125]} color={c.gr} max={200} dash />
        </Card>}
        {withSnapshot(<Card>
          <CardTitle title="Transactions" right={can(...REQ.money) ? <Btn onPress={guard(REQ.money, manual)}>+ Manual entry</Btn> : undefined} />
          {liveFinance && <Txt size={11} mut>Totals and filters use the recent transaction snapshot.</Txt>}
          <Chips options={['All', 'Completed', 'Pending', 'Failed', 'Refunds'] as const} value={ui.fs} onChange={(v) => set('fs', v)} />
          <Row><SearchInput value={ui.fq} onChangeText={(v) => set('fq', v)} placeholder="Search reference, feature, user" /></Row>
          {txTable()}
        </Card>)}
      </>
    );
  } else if (ui.fv === 'Wallet') {
    body = withSnapshot(<Section title="Wallet ledger"><ListRows rows={db.INV.filter((x) => /Top up|refund|Adjustment/i.test(x.f)).map((x) => ({ key: x.id, main: x.id + ' · ' + x.f, sub: x.u + ' · ' + x.d, right: right(x.s, (/refund|Debit|Fee/i.test(x.f) ? '−' : '+') + mny(x.a)), onPress: () => open('inv', x.id) }))} /></Section>);
  } else if (ui.fv === 'Refunds') {
    body = <>
      {withSnapshot(<Section title="Refund requests and outcomes"><ListRows rows={db.INV.filter((x) => x.rq || x.s === 'Refunded' || x.s === 'Refund pending' || x.ref).map((x) => ({ key: x.id, main: x.id + ' · ' + x.u, sub: x.rq ? 'Requested ' + mny(x.rq) + ' of ' + mny(x.a) : 'Refunded ' + mny(x.ref || x.a), right: right(x.rq ? 'Pending' : x.s === 'Refunded' ? 'Refunded' : 'Refund pending', 'navigate'), onPress: () => open(x.rq ? 'rfd' : 'inv', x.id) }))} /></Section>)}
      <MoneyRequestReviews />
    </>;
  } else if (ui.fv === 'Settlements' || ui.fv === 'Payouts' || ui.fv === 'Reconciliation') {
    const title = ui.fv === 'Reconciliation' ? 'Reconciliation exceptions' : ui.fv;
    body = <Section title={title}><FinanceAvailabilityNotice /></Section>;
  }

  const unavailable = ui.fv === 'Settlements' || ui.fv === 'Payouts' || ui.fv === 'Reconciliation';
  return (
    <View>
      <Heading title="Money & Transactions" kpis={!snapshotReady || unavailable || ui.fv === 'Goodies settlement' ? [] : [
        { icon: 'wallet', value: mny(sum(cs)), label: 'Completed', onPress: () => go('finance', { fv: 'Transactions', fs: 'Completed' }) },
        { icon: 'clock-alert', value: mny(sum(ps)), label: liveFinance ? 'Pending' : 'Pending settlement', onPress: () => go('finance', { fv: 'Transactions', fs: 'Pending' }) },
        { icon: 'shield-alert', value: mny(sum(fl)), label: liveFinance ? 'Failed' : 'Failed or flagged', tag: fl.length + ' to review', tone: 'r', onPress: () => go('finance', { fv: 'Transactions', fs: 'Failed' }) },
      ]} />
      <SelectMenu label="Financial area" options={['Transactions', 'Wallet', 'Wallet policy', 'Refunds', 'Settlements', 'Payouts', 'Reconciliation', 'Goodies settlement'] as const} value={ui.fv} onChange={(v) => set('fv', v)} />
      {body}
    </View>
  );
}
