import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { supabase } from '../../lib/supabase';
import { hasServerPermission, session } from '../../state/access';
import { useDb } from '../../state/db';
import { Card, Section } from '../../ui/Card';
import { OutlineBtn } from '../../ui/Controls';
import { useForm } from '../../ui/FormSheet';
import { useToast } from '../../ui/Toast';
import { Txt } from '../../ui/Txt';

const fields = [
  { id: 'standard_withdrawal_htg', label: 'Standard withdrawal limit (HTG per 24 hours)', scale: 1 },
  { id: 'enhanced_withdrawal_htg', label: 'Enhanced withdrawal limit (HTG per 24 hours)', scale: 1 },
  { id: 'withdrawal_fee_bps', label: 'Withdrawal fee added on top (%)', scale: 100 },
  { id: 'mobile_min_cents', label: 'Mobile money top-up minimum (HTG)', scale: 100 },
  { id: 'mobile_fee_bps', label: 'Mobile money top-up fee (%)', scale: 100 },
  { id: 'digital_min_cents', label: 'Digital wallet top-up minimum (HTG)', scale: 100 },
  { id: 'digital_fee_bps', label: 'Digital wallet top-up fee (%)', scale: 100 },
  { id: 'bank_min_cents', label: 'Bank transfer top-up minimum (USD)', scale: 100 },
  { id: 'bank_fee_bps', label: 'Bank transfer top-up fee (%)', scale: 100 },
  { id: 'card_min_cents', label: 'Card top-up minimum (USD)', scale: 100 },
  { id: 'card_fee_bps', label: 'Card top-up fee (%)', scale: 100 },
] as const;

type FieldId = typeof fields[number]['id'];
type Pricing = Record<FieldId, number> & { version: number };
type PolicyRead = { status: 'loading' | 'failed' } | { status: 'ready'; pricing: Pricing };

function validAmount(id: FieldId, value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value)
    && (id.endsWith('_bps') ? value >= 0 && value <= 10000 : value >= 1 && value <= 2147483647);
}

function isPricing(value: unknown): value is Pricing {
  if (!value || typeof value !== 'object') return false;
  const policy = value as Record<string, unknown>;
  return typeof policy.version === 'number' && Number.isSafeInteger(policy.version) && policy.version >= 1
    && fields.every(field => validAmount(field.id, policy[field.id]))
    && Number(policy.enhanced_withdrawal_htg) >= Number(policy.standard_withdrawal_htg);
}

export function WalletPolicyEditor() {
  useDb();
  const owner = session.userId;
  return owner ? <WalletPolicyPanel key={owner} owner={owner} /> : <Section title="Consumer Wallet policy">
    <Txt mut>Sign in to view the current Wallet policy.</Txt>
  </Section>;
}

function WalletPolicyPanel({ owner }: { owner: string }) {
  const [read, setRead] = useState<PolicyRead>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const active = useRef(false);
  const generation = useRef(0);
  const currentPolicy = useRef<Pricing | null>(null);
  const saving = useRef(false);
  const form = useForm();
  const toast = useToast();
  const mayEdit = hasServerPermission('wallet.policy.manage', 'manage');
  const isCurrent = () => active.current && session.userId === owner && generation.current === attempt;

  function refresh() {
    if (!isCurrent()) return;
    currentPolicy.current = null;
    setRead({ status: 'loading' });
    setAttempt(++generation.current);
  }

  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const canCommit = () => !controller.signal.aborted && isCurrent();
    void supabase.rpc('get_wallet_pricing_policy').abortSignal(controller.signal).then(({ data, error }) => {
      if (!canCommit()) return;
      if (error || !isPricing(data)) {
        setRead({ status: 'failed' });
        return;
      }
      currentPolicy.current = data;
      setRead({ status: 'ready', pricing: data });
    }, () => { if (canCommit()) setRead({ status: 'failed' }); });
    return () => controller.abort();
  }, [attempt]);

  function edit(current: Pricing) {
    const maySubmit = () => isCurrent() && currentPolicy.current === current
      && hasServerPermission('wallet.policy.manage', 'manage');
    if (!maySubmit() || saving.current) return;
    form({
      title: 'Edit consumer Wallet policy',
      sub: 'Updates apply to new transactions. Existing reservations keep their quoted fees. The enhanced tier still requires an approved document review.',
      fields: [
        ...fields.map(field => ({ id: field.id, label: field.label, type: 'number' as const, required: true, value: String(current[field.id] / field.scale) })),
        { id: 'reason', label: 'Reason for change', type: 'textarea', required: true },
      ],
      buttons: [{ key: 'save', label: 'Save Wallet policy', primary: true }],
      onSubmit: async (_key, values) => {
        if (!maySubmit()) return 'Policy or access changed. Reopen the editor to continue.';
        if (saving.current) return 'A Wallet policy change is already being submitted.';
        const reason = String(values.reason ?? '').trim();
        if (!reason || reason.length > 300) return 'Enter a reason of 1 to 300 characters.';
        const payload: Record<string, number | string> = { p_version: current.version, p_reason: reason };
        for (const field of fields) {
          const raw = String(values[field.id] ?? '').trim();
          const valid = (field.scale === 1 ? /^\d+$/ : /^\d+(?:\.\d{1,2})?$/).test(raw);
          const amount = Math.round(Number(raw) * field.scale);
          if (!valid || !validAmount(field.id, amount)) {
            return 'Enter a valid amount for ' + field.label + '.';
          }
          payload['p_' + field.id] = amount;
        }
        if (Number(payload.p_enhanced_withdrawal_htg) < Number(payload.p_standard_withdrawal_htg)) {
          return 'The enhanced limit must be at least the standard limit.';
        }
        const unconfirmed = 'The save could not be confirmed. Reopen the editor after the policy reloads.';
        saving.current = true;
        try {
          const { data, error } = await supabase.rpc('update_wallet_pricing_policy', payload);
          if (!isCurrent()) return unconfirmed;
          if (error?.code === '40001') {
            refresh();
            return 'Someone changed the policy. Close this form and reopen it to see the latest settings.';
          }
          if (!maySubmit() || error || !isPricing(data) || data.version !== current.version + 1) {
            refresh();
            return unconfirmed;
          }
          currentPolicy.current = data;
          setRead({ status: 'ready', pricing: data });
          toast('Wallet policy saved.');
        } catch {
          refresh();
          return unconfirmed;
        } finally { saving.current = false; }
      },
    });
  }

  const pricing = read.status === 'ready' ? read.pricing : null;
  return <Section title="Consumer Wallet policy">
    {read.status === 'loading' ? <Txt mut>Loading Wallet policy…</Txt> : null}
    {read.status === 'failed' ? <OutlineBtn onPress={refresh}>
      Retry loading Wallet policy
    </OutlineBtn> : null}
    {pricing ? <Card style={{ gap: 8 }}>
      <Txt mut>Version {pricing.version} · Withdrawal limits are shared across consumer payout methods.</Txt>
      {fields.map(field => <View key={field.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Txt>{field.label}</Txt>
        <Txt weight={600}>{(pricing[field.id] / field.scale).toLocaleString()}</Txt>
      </View>)}
      {mayEdit ? <OutlineBtn primary onPress={() => edit(pricing)}>Edit Wallet policy</OutlineBtn> : null}
    </Card> : null}
  </Section>;
}
