import { useWantissLanguage } from '../../lib/wantissLanguage';
import { reviewText } from '../../lib/reviewText';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Linking, TextInput, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { supabase } from '../../lib/supabase';
import { hasServerPermission, session } from '../../state/access';
import { useDb } from '../../state/db';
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
  const {locale}=useWantissLanguage();
  const tr=(source:string)=>reviewText(locale,source);
  useDb();
  const owner = session.userId;
  const [kind, setKind] = useState<ReviewKind>('Withdrawal limits');
  if (!owner || !hasServerPermission('wallet.kyc.review', 'manage')) return null;

  return <Section title={tr('Wallet document reviews')}>
    <SelectMenu label={tr('Review type')} options={reviewKinds} labelFor={tr} value={kind} onChange={setKind} />
    <WalletReviewQueue key={`${owner}:${kind}`} owner={owner} kind={kind} />
  </Section>;
}

function reviewFromRow(input: unknown, identity: boolean): Review {
  if (!input || typeof input !== 'object') throw new Error('Wallet review data is unavailable');
  const row = input as Record<string, unknown>;
  const id = identity ? row.case_id : row.review_id;
  const member = row.member_id;
  const date = row.submitted_at;
  const paths = identity ? row.files : [row.document_path];
  if (typeof id !== 'string' || !id || typeof member !== 'string' || !member || typeof date !== 'string'
    || !Number.isFinite(Date.parse(date)) || !Array.isArray(paths)
    || paths.some(path => typeof path !== 'string' || !path.startsWith(`${member}/${id}/`) || path === `${member}/${id}/`)) {
    throw new Error('Wallet review data is unavailable');
  }
  return { id, member, date, paths, legalName: identity && typeof row.legal_name === 'string' ? row.legal_name : undefined };
}

function WalletReviewQueue({owner, kind}: {owner: string; kind: ReviewKind}) {
  const {locale}=useWantissLanguage();
  const tr=(source:string)=>reviewText(locale,source);
  const [rows, setRows] = useState<Review[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const form = useForm();
  const toast = useToast();
  const opening = useRef(false);
  const deciding = useRef(false);
  const mounted = useRef(false);
  const generation = useRef(0);
  const [factor, setFactor] = useState<Factor | null>(null);
  const [code, setCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);
  const [needsMfa, setNeedsMfa] = useState(false);
  const [mfaError, setMfaError] = useState('');
  const identity = kind === 'Identity';
  const bucket = identity ? 'wallet-identity-documents' : 'wallet-source-of-funds';
  const isCurrent = () => mounted.current && generation.current === attempt
    && session.userId === owner && hasServerPermission('wallet.kyc.review', 'manage');
  const refresh = () => {
    if (!isCurrent()) return;
    generation.current += 1;
    setRows([]);
    setState('loading');
    setNeedsMfa(false);
    setAttempt(generation.current);
  };

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const canRead = () => !controller.signal.aborted && isCurrent();
    void (async () => {
      if (!canRead()) return;
      const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (!canRead()) return;
      if (level.error) { setState('error'); return; }
      if (level.data.currentLevel !== 'aal2') {
        setNeedsMfa(true);
        setState('error');
        return;
      }
      setNeedsMfa(false);
      const { data, error } = await supabase.rpc(identity ? 'list_wallet_identity_reviews' : 'list_wallet_withdrawal_reviews')
        .abortSignal(controller.signal);
      if (!canRead()) return;
      if (error || !Array.isArray(data)) {
        setState(error?.code === 'PGRST202' || error?.code === '42883' ? 'unavailable' : 'error');
        return;
      }
      setRows(data.map(row => reviewFromRow(row, identity)));
      setState('ready');
    })().catch(() => { if (canRead()) setState('error'); });
    return () => controller.abort();
  }, [identity, attempt]);

  async function verifyReviewer() {
    if (!isCurrent() || mfaBusy) return;
    setMfaBusy(true);
    setMfaError('');
    try {
      if (factor) {
        const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
        if (!isCurrent()) return;
        if (error) throw error;
        setFactor(null);
        setCode('');
        refresh();
        return;
      }
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (!isCurrent()) return;
      if (error || !data) throw error;
      if (data.totp[0]) { setFactor({ id: data.totp[0].id }); return; }
      const old = data.all.find(item => item.factor_type === 'totp'
        && item.status === 'unverified' && item.friendly_name === 'Wantiss Admin reviews');
      if (old) {
        const { error: cleanup } = await supabase.auth.mfa.unenroll({ factorId: old.id });
        if (!isCurrent()) return;
        if (cleanup) throw cleanup;
      }
      const enrolled = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Wantiss Admin reviews', issuer: 'Wantiss Admin' });
      if (!isCurrent()) return;
      if (enrolled.error || !enrolled.data?.totp) throw enrolled.error;
      setFactor({ id: enrolled.data.id, uri: enrolled.data.totp.uri, secret: enrolled.data.totp.secret });
    } catch {
      if (isCurrent()) setMfaError('Could not confirm your authenticator. Check the code or restart setup.');
    } finally { if (mounted.current && session.userId === owner) setMfaBusy(false); }
  }

  async function openDocument(path: string) {
    if (!isCurrent() || opening.current) return;
    opening.current = true;
    try {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 60);
      if (!isCurrent()) return;
      if (error || !data?.signedUrl) throw error;
      await Linking.openURL(data.signedUrl);
    } catch {
      if (isCurrent()) toast(tr('Could not open the private document. Confirm reviewer access and MFA.'));
    } finally { opening.current = false; }
  }

  function decide(row: Review, approval: boolean) {
    if (!isCurrent()) return;
    form({
      title: tr(identity ? (approval ? 'Approve identity' : 'Reject identity') : (approval ? 'Approve withdrawal limits' : 'Reject withdrawal limits')),
      sub: identity ? tr('Record the document authenticity and liveness review reference.')
        : approval ? tr('Approve the enhanced withdrawal tier after reviewing the proof of source of funds. The current Wallet policy determines the limit.')
        : tr('Record why this proof of source of funds did not satisfy the review.'),
      fields: [{ id: 'reference', label: tr('Review reference'), type: 'text', required: true }],
      buttons: [{ label: approval ? tr('Approve review') : tr('Reject review'), key: 'confirm', primary: true }],
      onSubmit: async (_button, values) => {
        if (!isCurrent()) return tr('Review access changed. Reopen the request to continue.');
        if (deciding.current) return tr('A review decision is already being submitted.');
        const reference = String(values.reference ?? '').trim();
        if (!reference || reference.length > 200) return tr('Enter a review reference of up to 200 characters.');
        deciding.current = true;
        const failure = tr('Could not confirm the decision. Reopen the request after the queue refreshes.');
        try {
          const { error } = await supabase.rpc(identity ? 'decide_wallet_identity' : 'decide_wallet_withdrawal_review', {
            [identity ? 'p_case_id' : 'p_review']: row.id,
            p_decision: approval ? 'approved' : 'rejected',
            p_reference: reference,
          });
          if (!isCurrent()) return tr('Review access changed. Check the queue before submitting again.');
          refresh();
          if (error) return failure;
          toast(approval ? tr('Review approved.') : tr('Review rejected.'));
        } catch {
          refresh();
          return failure;
        }
        finally { deciding.current = false; }
      },
    });
  }

  return <>
    {state === 'loading' ? <Txt mut>{tr('Loading reviews…')}</Txt> : null}
    {state === 'unavailable' ? <Txt mut>{tr('This review queue is awaiting backend rollout.')}</Txt> : null}
    {state === 'error' && needsMfa ? <Card style={{ gap: 8 }}>
      <Txt>{tr('Use your authenticator app to access verification documents.')}</Txt>
      {factor?.uri ? <><View style={{ backgroundColor: '#FFFFFF', padding: 8, alignSelf: 'flex-start' }}>
        <QRCode value={factor.uri} size={145} />
      </View><TextInput accessibilityLabel={tr('Authenticator setup key')} editable={false}
        selectTextOnFocus value={factor.secret} /></> : null}
      {factor ? <TextInput accessibilityLabel={tr('Reviewer authenticator code')} placeholder={tr('Six-digit code')}
        value={code} keyboardType="number-pad" onChangeText={value => setCode(value.replace(/\D/g, '').slice(0, 6))} /> : null}
      {mfaError ? <Txt>{tr(mfaError)}</Txt> : null}
      <OutlineBtn primary disabled={mfaBusy || (!!factor && code.length !== 6)}
        onPress={() => void verifyReviewer()}>{factor ? tr('Verify authenticator') : tr('Continue with authenticator')}</OutlineBtn>
    </Card> : state === 'error' ? <OutlineBtn onPress={refresh}>{tr('Retry loading reviews')}</OutlineBtn> : null}
    {state === 'ready' && rows.length === 0 ? <Txt mut>{tr('No submitted reviews.')}</Txt> : null}
    {state === 'ready' ? rows.map(row => <Card key={row.id} style={{ gap: 8 }}>
      <Txt weight={600}>{row.legalName || tr('Wantiss member')} · {row.member}</Txt>
      <Txt mut>{new Date(row.date).toLocaleString(locale)}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
        {row.paths.map(path => <OutlineBtn key={path} onPress={() => void openDocument(path)}>
          {identity ? tr('Open {document}').replace('{document}',()=>path.split('/').at(-1)??'') : tr('Open proof of source of funds')}
        </OutlineBtn>)}
        <OutlineBtn onPress={() => decide(row, false)}>{tr('Reject')}</OutlineBtn>
        <OutlineBtn primary onPress={() => decide(row, true)}>{tr('Approve')}</OutlineBtn>
      </View>
    </Card>) : null}
  </>;
}
