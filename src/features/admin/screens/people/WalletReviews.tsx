import { useEffect, useRef, useState } from 'react';
import { Linking, TextInput, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { supabase } from '../../lib/supabase';
import { Card, Section } from '../../ui/Card';
import { OutlineBtn, SelectMenu } from '../../ui/Controls';
import { useForm } from '../../ui/FormSheet';
import { useToast } from '../../ui/Toast';
import { Txt } from '../../ui/Txt';

type ReviewKind = 'Identity' | 'Withdrawal limits';
type Review = { id: string; member: string; date: string; legalName?: string; paths: string[] };
const reviewKinds = ['Identity', 'Withdrawal limits'] as const;
type Factor = { id: string; uri?: string; secret?: string };

export function WalletReviews() {
  const [kind, setKind] = useState<ReviewKind>('Withdrawal limits');
  const [rows, setRows] = useState<Review[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const form = useForm();
  const toast = useToast();
  const opening = useRef(false);
  const [factor, setFactor] = useState<Factor | null>(null);
  const [code, setCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);
  const [needsMfa, setNeedsMfa] = useState(false);
  const [mfaError, setMfaError] = useState('');
  const identity = kind === 'Identity';
  const bucket = identity ? 'wallet-identity-documents' : 'wallet-source-of-funds';

  useEffect(() => {
    const controller = new AbortController();
    setRows([]);
    setState('loading');
    void (async () => {
      const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (controller.signal.aborted) return;
      if (level.error) { setState('error'); return; }
      if (level.data.currentLevel !== 'aal2') {
        setNeedsMfa(true);
        setState('error');
        return;
      }
      setNeedsMfa(false);
      const { data, error } = await supabase.rpc(identity ? 'list_wallet_identity_reviews' : 'list_wallet_withdrawal_reviews')
        .abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error || !Array.isArray(data)) {
          setState(error?.code === 'PGRST202' || error?.code === '42883' ? 'unavailable' : 'error');
          return;
        }
        setRows(data.map(row => identity
          ? { id: row.case_id, member: row.member_id, date: row.submitted_at, legalName: row.legal_name, paths: row.files }
          : { id: row.review_id, member: row.member_id, date: row.submitted_at, paths: [row.document_path] }));
        setState('ready');
      })().catch(() => { if (!controller.signal.aborted) setState('error'); });
    return () => controller.abort();
  }, [identity, attempt]);

  async function verifyReviewer() {
    if (mfaBusy) return;
    setMfaBusy(true);
    setMfaError('');
    try {
      if (factor) {
        const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
        if (error) throw error;
        setFactor(null);
        setCode('');
        setAttempt(previous => previous + 1);
        return;
      }
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error || !data) throw error;
      if (data.totp[0]) { setFactor({ id: data.totp[0].id }); return; }
      const old = data.all.find(item => item.factor_type === 'totp'
        && item.status === 'unverified' && item.friendly_name === 'Wantiss Admin reviews');
      if (old) {
        const { error: cleanup } = await supabase.auth.mfa.unenroll({ factorId: old.id });
        if (cleanup) throw cleanup;
      }
      const enrolled = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Wantiss Admin reviews', issuer: 'Wantiss Admin' });
      if (enrolled.error || !enrolled.data?.totp) throw enrolled.error;
      setFactor({ id: enrolled.data.id, uri: enrolled.data.totp.uri, secret: enrolled.data.totp.secret });
    } catch {
      setMfaError('Could not confirm your authenticator. Check the code or restart setup.');
    } finally { setMfaBusy(false); }
  }

  async function openDocument(path: string) {
    if (opening.current) return;
    opening.current = true;
    try {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 60);
      if (error || !data?.signedUrl) throw error;
      await Linking.openURL(data.signedUrl);
    } catch {
      toast('Could not open the private document. Confirm reviewer access and MFA.');
    } finally { opening.current = false; }
  }

  function decide(row: Review, approval: boolean) {
    form({
      title: approval ? 'Approve ' + kind.toLowerCase() : 'Reject ' + kind.toLowerCase(),
      sub: identity ? 'Record the document authenticity and liveness review reference.'
        : approval ? 'Approve the 500,000 HTG limit after reviewing the proof of source of funds.'
        : 'Record why this proof of source of funds did not satisfy the review.',
      fields: [{ id: 'reference', label: 'Review reference', type: 'text', required: true }],
      buttons: [{ label: approval ? 'Approve review' : 'Reject review', key: 'confirm', primary: true }],
      onSubmit: async (_button, values) => {
        const reference = String(values.reference ?? '').trim();
        if (!reference || reference.length > 200) return 'Enter a review reference of up to 200 characters.';
        const { error } = await supabase.rpc(identity ? 'decide_wallet_identity' : 'decide_wallet_withdrawal_review', {
          [identity ? 'p_case_id' : 'p_review']: row.id,
          p_decision: approval ? 'approved' : 'rejected',
          p_reference: reference,
        });
        if (error) return 'Could not confirm the decision. Check reviewer access and MFA.';
        setAttempt(previous => previous + 1);
        toast(approval ? 'Review approved.' : 'Review rejected.');
      },
    });
  }

  return <Section title="Wallet document reviews">
    <SelectMenu label="Review type" options={reviewKinds} value={kind} onChange={setKind} />
    {state === 'loading' ? <Txt mut>Loading reviews…</Txt> : null}
    {state === 'unavailable' ? <Txt mut>This review queue is awaiting backend rollout.</Txt> : null}
    {state === 'error' && needsMfa ? <Card style={{ gap: 8 }}>
      <Txt>Use your authenticator app to access verification documents.</Txt>
      {factor?.uri ? <><View style={{ backgroundColor: '#FFFFFF', padding: 8, alignSelf: 'flex-start' }}>
        <QRCode value={factor.uri} size={145} />
      </View><TextInput accessibilityLabel="Authenticator setup key" editable={false}
        selectTextOnFocus value={factor.secret} /></> : null}
      {factor ? <TextInput accessibilityLabel="Reviewer authenticator code" placeholder="Six-digit code"
        value={code} keyboardType="number-pad" onChangeText={value => setCode(value.replace(/\D/g, '').slice(0, 6))} /> : null}
      {mfaError ? <Txt>{mfaError}</Txt> : null}
      <OutlineBtn primary disabled={mfaBusy || (!!factor && code.length !== 6)}
        onPress={() => void verifyReviewer()}>{factor ? 'Verify authenticator' : 'Continue with authenticator'}</OutlineBtn>
    </Card> : state === 'error' ? <OutlineBtn onPress={() => setAttempt(previous => previous + 1)}>Retry loading reviews</OutlineBtn> : null}
    {state === 'ready' && rows.length === 0 ? <Txt mut>No submitted reviews.</Txt> : null}
    {state === 'ready' ? rows.map(row => <Card key={row.id} style={{ gap: 8 }}>
      <Txt weight={600}>{row.legalName || 'Wantiss member'} · {row.member}</Txt>
      <Txt mut>{new Date(row.date).toLocaleString()}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
        {row.paths.map(path => <OutlineBtn key={path} onPress={() => void openDocument(path)}>
          {identity ? 'Open ' + path.split('/').at(-1) : 'Open proof of source of funds'}
        </OutlineBtn>)}
        <OutlineBtn onPress={() => decide(row, false)}>Reject</OutlineBtn>
        <OutlineBtn primary onPress={() => decide(row, true)}>Approve</OutlineBtn>
      </View>
    </Card>) : null}
  </Section>;
}
