import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {ActivityIndicator, View} from 'react-native';
import {hasServerPermission, session} from '../../state/access';
import {useDb} from '../../state/db';
import {Section} from '../../ui/Card';
import {OutlineBtn, Row, StatusPill} from '../../ui/Controls';
import {useForm} from '../../ui/FormSheet';
import {useToast} from '../../ui/Toast';
import {Txt} from '../../ui/Txt';
import {importerRpc} from './generalImportApi';

const permission = 'general.customer_feedback.manage';
const pageSize = 50;
const maximumOffset = 10000;
const feedbackTitle = {
  review: 'Verified purchase review',
  question: 'Product question',
  answer: 'Product answer',
};
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

type Feedback = {
  kind: keyof typeof feedbackTitle;
  id: string;
  product_id: string;
  body: string;
  rating: number | null;
  seller_rating: number | null;
  created_at: string;
};

function isFeedback(value: unknown): value is Feedback {
  const row = value as Feedback | null;
  return !!row && Object.hasOwn(feedbackTitle, row.kind) &&
    typeof row.id === 'string' && uuid.test(row.id) &&
    typeof row.product_id === 'string' && uuid.test(row.product_id) &&
    typeof row.body === 'string' && typeof row.created_at === 'string' && Number.isFinite(Date.parse(row.created_at)) &&
    (row.rating === null || Number.isInteger(row.rating) && row.rating >= 1 && row.rating <= 5) &&
    (row.seller_rating === null || Number.isInteger(row.seller_rating) && row.seller_rating >= 1 && row.seller_rating <= 5);
}

export function GeneralFeedbackQueue() {
  useDb();
  const staff = session.userId;
  if (!staff || !hasServerPermission(permission, 'manage')) return null;
  return <StaffFeedbackQueue key={staff} staff={staff} />;
}

function StaffFeedbackQueue({staff}: {staff: string}) {
  const [target, setTarget] = useState({offset: 0});
  const [result, setResult] = useState<{target: typeof target; rows: Feedback[] | null}>();
  const [saving, setSaving] = useState(false);
  const currentTarget = useRef<typeof target | null>(null);
  const writing = useRef(false);
  const form = useForm(), toast = useToast();
  const rows = result?.target === target ? result.rows : undefined;
  const currentStaff = () => session.userId === staff && hasServerPermission(permission, 'manage');

  useLayoutEffect(() => {
    currentTarget.current = target;
    return () => { currentTarget.current = null; };
  }, [target]);

  useEffect(() => {
    const abort = new AbortController();
    const isCurrent = () => !abort.signal.aborted && currentTarget.current === target &&
      session.userId === staff && hasServerPermission(permission, 'manage');
    void importerRpc<unknown>('wantiss_general_feedback_queue', {p_offset: target.offset}, abort.signal).then(data => {
      if (!isCurrent()) return;
      const valid = Array.isArray(data) && data.length <= pageSize && data.every(isFeedback);
      setResult({target, rows: valid ? data : null});
    }).catch(() => {
      if (isCurrent()) setResult({target, rows: null});
    });
    return () => abort.abort();
  }, [staff, target]);

  function loadPage(offset: number) {
    if (!currentStaff() || writing.current) return;
    currentTarget.current = null;
    setTarget({offset});
  }

  function decide(row: Feedback, approve: boolean) {
    const canSubmit = () => currentStaff() && currentTarget.current === target;
    if (!canSubmit() || writing.current) return;

    const invalidForm = 'This feedback page or your access changed. Close the form and reopen the current item.';
    const uncertain = 'Could not confirm the decision. Close this form and check the refreshed queue before trying again.';
    form({
      title: approve ? 'Approve feedback' : 'Reject feedback',
      sub: feedbackTitle[row.kind] + ' · ' + row.id,
      fields: [{id: 'reason', label: 'Audit reason', type: 'textarea', required: true, maxLength: 500}],
      buttons: [{label: 'Confirm', key: 'save', primary: true}],
      onSubmit: async (_, values) => {
        if (!canSubmit() || writing.current) return invalidForm;
        const reason = String(values.reason ?? '').trim();
        if (reason.length < 3 || reason.length > 500) return 'An audit reason (3–500 characters) is required.';

        writing.current = true;
        setSaving(true);
        let receipt: unknown;
        try {
          receipt = await importerRpc<unknown>('wantiss_general_feedback_decide', {
            p_kind: row.kind, p_id: row.id, p_approve: approve, p_reason: reason,
          });
        } catch {
          // A failed transport can arrive after a committed decision. Read the queue again before another write.
        } finally {
          writing.current = false;
          if (canSubmit()) setSaving(false);
        }
        if (!canSubmit()) return invalidForm;
        loadPage(0);
        if (receipt !== true) return uncertain;
        toast(approve ? 'Feedback approved' : 'Feedback rejected');
      },
    });
  }

  return <View>
    <Row><OutlineBtn disabled={saving} onPress={() => loadPage(target.offset)}>Refresh feedback</OutlineBtn></Row>
    {rows === undefined ? <ActivityIndicator accessibilityLabel="Loading customer feedback" /> :
      rows === null ? <View accessibilityRole="alert">
        <Txt>Could not load customer feedback.</Txt>
        <OutlineBtn onPress={() => loadPage(target.offset)}>Retry feedback</OutlineBtn>
      </View> : <>
        {!rows.length ? <Txt mut>No pending feedback on this page.</Txt> : rows.map(row =>
          <Section key={row.kind + row.id} title={feedbackTitle[row.kind]} right={<StatusPill label="Pending" />}>
            <Txt mut size={11}>{row.product_id} · {new Date(row.created_at).toLocaleDateString()}</Txt>
            {row.rating !== null ? <Txt>Product: {row.rating}/5{row.seller_rating === null ? '' : ' · Seller: ' + row.seller_rating + '/5'}</Txt> : null}
            <Txt>{row.body || 'Rating only'}</Txt>
            <Row wrap>
              <OutlineBtn disabled={saving} onPress={() => decide(row, true)}>Approve</OutlineBtn>
              <OutlineBtn disabled={saving} onPress={() => decide(row, false)}>Reject</OutlineBtn>
            </Row>
          </Section>
        )}
        <Row>
          {target.offset > 0 ? <OutlineBtn disabled={saving} onPress={() => loadPage(target.offset - pageSize)}>Previous</OutlineBtn> : null}
          {rows.length === pageSize && target.offset < maximumOffset ?
            <OutlineBtn disabled={saving} onPress={() => loadPage(target.offset + pageSize)}>Next</OutlineBtn> : null}
        </Row>
      </>}
  </View>;
}
