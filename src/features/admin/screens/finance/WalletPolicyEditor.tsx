import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { supabase } from '../../lib/supabase';
import { hasServerPermission } from '../../state/access';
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

export function WalletPolicyEditor() {
  const [pricing, setPricing] = useState<Pricing | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const form = useForm();
  const toast = useToast();
  const mayEdit = hasServerPermission('wallet.policy.manage', 'manage');

  useEffect(() => {
    const controller = new AbortController();
    void supabase.rpc('get_wallet_pricing_policy').abortSignal(controller.signal).then(({ data, error }) => {
      if (controller.signal.aborted) return;
      if (error || !Number.isSafeInteger(data?.version) || !fields.every(field => Number.isSafeInteger(data[field.id]))) {
        setStatus('failed');
        return;
      }
      setPricing(data);
      setStatus('ready');
    }, () => { if (!controller.signal.aborted) setStatus('failed'); });
    return () => controller.abort();
  }, [attempt]);

  function edit(current: Pricing) {
    form({
      title: 'Edit consumer Wallet policy',
      sub: 'Updates apply to new transactions. Existing reservations keep their quoted fees. The enhanced tier still requires an approved document review.',
      fields: [
        ...fields.map(field => ({ id: field.id, label: field.label, type: 'number' as const, required: true, value: String(current[field.id] / field.scale) })),
        { id: 'reason', label: 'Reason for change', type: 'textarea', required: true },
      ],
      buttons: [{ key: 'save', label: 'Save Wallet policy', primary: true }],
      onSubmit: async (_key, values) => {
        const reason = String(values.reason ?? '').trim();
        if (!reason || reason.length > 300) return 'Enter a reason of 1 to 300 characters.';
        const payload: Record<string, number | string> = { p_version: current.version, p_reason: reason };
        for (const field of fields) {
          const raw = String(values[field.id] ?? '').trim();
          const valid = (field.scale === 1 ? /^\d+$/ : /^\d+(?:\.\d{1,2})?$/).test(raw);
          const amount = Math.round(Number(raw) * field.scale);
          const fee = field.id.endsWith('_bps');
          if (!valid || !Number.isSafeInteger(amount) || (fee ? amount > 10000 : amount < 1 || amount > 2147483647)) {
            return 'Enter a valid amount for ' + field.label + '.';
          }
          payload['p_' + field.id] = amount;
        }
        if (Number(payload.p_enhanced_withdrawal_htg) < Number(payload.p_standard_withdrawal_htg)) {
          return 'The enhanced limit must be at least the standard limit.';
        }
        try {
          const { data, error } = await supabase.rpc('update_wallet_pricing_policy', payload);
          if (error?.code === '40001') {
            setAttempt(previous => previous + 1);
            return 'Someone changed the policy. Close this form and reopen it to see the latest settings.';
          }
          if (error || !Number.isSafeInteger(data?.version)) return 'The save could not be confirmed. Reload the policy before retrying.';
          setPricing(data);
          toast('Wallet policy saved.');
        } catch { return 'The save could not be confirmed. Reload the policy before retrying.'; }
      },
    });
  }

  return <Section title="Consumer Wallet policy">
    {status === 'loading' ? <Txt mut>Loading Wallet policy…</Txt> : null}
    {status === 'failed' ? <OutlineBtn onPress={() => { setStatus('loading'); setAttempt(previous => previous + 1); }}>
      Retry loading Wallet policy
    </OutlineBtn> : null}
    {status === 'ready' && pricing ? <Card style={{ gap: 8 }}>
      <Txt mut>Version {pricing.version} · Withdrawal limits are shared across consumer payout methods.</Txt>
      {fields.map(field => <View key={field.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Txt>{field.label}</Txt>
        <Txt weight={600}>{(pricing[field.id] / field.scale).toLocaleString()}</Txt>
      </View>)}
      {mayEdit ? <OutlineBtn primary onPress={() => edit(pricing)}>Edit Wallet policy</OutlineBtn> : null}
    </Card> : null}
  </Section>;
}
