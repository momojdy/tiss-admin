import {useWantissLanguage} from '../lib/wantissLanguage';
import {AdminLanguagePicker} from './AdminLanguagePicker';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme, ThemeMode } from '../theme/ThemeContext';
import { useOverlay, DrawerBody } from '../ui/Overlay';
import { Card, CardTitle } from '../ui/Card';
import { AppIcon } from '../ui/AppIcon';
import { OutlineBtn } from '../ui/Controls';
import { Txt } from '../ui/Txt';
import { can, session } from '../state/access';
import { REQ } from '../state/requirements';
import { useToast } from '../ui/Toast';
import { useNav } from './Nav';
import { useForm, FieldType } from '../ui/FormSheet';
import { aud, bump } from '../state/db';

const STORAGE_KEY = '@wantiss-admin-settings-v1';
type SettingValue = string | boolean;
type SettingField = { id: string; label: string; type: FieldType; options?: string[]; required?: boolean; value: SettingValue; placeholder?: string };
const defaults: Record<string, SettingField[]> = {
  Appearance: [
    { id: 'mode', label: 'Theme', type: 'select', options: ['Light', 'Dark', 'System'], value: 'Light' },
    { id: 'dens', label: 'Table density', type: 'select', options: ['Comfortable', 'Compact'], value: 'Comfortable' },
    { id: 'land', label: 'Landing page', type: 'select', options: ['Overview', 'Operations', 'Ecosystem', 'Content', 'Finance', 'Analytics', 'People'], value: 'Overview' },
  ],
  Platform: [
    { id: 'cur', label: 'Display currency', type: 'select', options: ['USD', 'HTG'], value: 'USD' },
    { id: 'reg', label: 'Supported regions', type: 'text', value: 'Haiti, diaspora' },
    { id: 'note', label: 'Service configuration note', type: 'textarea', value: '' },
  ],
  Notifications: [
    { id: 'push', label: 'Push notifications', type: 'check', value: true },
    { id: 'mail', label: 'Email notifications', type: 'check', value: true },
    { id: 'crit', label: 'Critical alerts only after hours', type: 'check', value: false },
  ],
  'Documents and requirements': [
    { id: 'exp', label: 'Warn before document expiry (days)', type: 'number', value: '30', required: true },
    { id: 'rev', label: 'Require a second reviewer for licences', type: 'check', value: false },
  ],
  Workflows: [
    { id: 'sla', label: 'Review target (hours)', type: 'number', value: '48', required: true },
    { id: 'asg', label: 'Auto-assign new applications', type: 'check', value: false },
  ],
  Finance: [
    { id: 'conf', label: 'Require confirmation for refunds', type: 'check', value: true },
    { id: 'lim', label: 'Refund approval limit (USD)', type: 'number', value: '200', required: true },
  ],
  'Team and access': [
    { id: 'mfa', label: 'Require MFA for staff', type: 'check', value: true },
    { id: 'sess', label: 'Session length (minutes)', type: 'number', value: '30', required: true },
  ],
  'Help and information': [
    { id: 'sup', label: 'Support contact', type: 'text', value: 'support@wantiss.example' },
  ],
};
const categories = [
  ['Appearance', 'Table density and landing page'],
  ['Platform', 'Display currency and supported regions'],
  ['Notifications', 'Push, email and after-hours critical alerts'],
  ['Documents and requirements', 'Expiry warnings and second-review rules'],
  ['Workflows', 'Review targets and application assignment'],
  ['Finance', 'Refund confirmation and approval limits'],
  ['Team and access', 'MFA and staff session rules'],
  ['Help and information', 'Support contact and platform information'],
] as const;
const personal = new Set(['Appearance', 'Notifications']);
const initial = () => Object.fromEntries(Object.entries(defaults).map(([key, fields]) => [key, Object.fromEntries(fields.map((field) => [field.id, field.value]))])) as Record<string, Record<string, SettingValue>>;

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const { setMode } = useTheme();
  const {t}=useWantissLanguage();
  const { closeAll } = useOverlay();
  const { go } = useNav();
  const toast = useToast();
  const form = useForm();
  const [selected, setSelected] = useState<string | null>(null);
  const [settings, setSettings] = useState<Record<string, Record<string, SettingValue>>>(initial);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;
    void AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (!mounted) return;
      if (raw) {
        try {
          const saved = JSON.parse(raw) as Record<string, Record<string, SettingValue>>;
          setSettings({ ...initial(), ...saved, Appearance: { ...initial().Appearance, ...(saved.Appearance || {}) }, Platform: { ...initial().Platform, ...(saved.Platform || {}), note: saved.Platform?.note ?? saved.Ecosystem?.note ?? '' } });
          const savedMode = String(saved.Appearance?.mode || 'Light').toLowerCase();
          setMode(savedMode === 'dark' || savedMode === 'system' ? savedMode as ThemeMode : 'light');
        } catch { /* keep defaults if local data is malformed */ }
      }
      setLoaded(true);
    }).catch(() => { if (mounted) setLoaded(true); });
    return () => { mounted = false; };
  }, [setMode]);

  const destinations: Record<string, () => void> = {
    Platform: () => go('ecosystem'),
    Notifications: () => go('operations'),
    'Documents and requirements': () => go('operations'),
    Workflows: () => go('operations'),
    Finance: () => go('finance'),
    'Team and access': () => go('people'),
    'Help and information': () => go('people'),
    'Branding & identity': () => go('branding'),
  };

  const editCategory = (name: string) => {
    if (!personal.has(name) && !can(...REQ.settings)) { toast('You need Manage settings access to edit ' + name + '.'); return; }
    const fields = (defaults[name] || [{ id: 'note', label: 'Configuration note', type: 'textarea' as const, value: '' }]).map((field) => ({
      ...field,
      value: settings[name]?.[field.id] ?? field.value,
    }));
    form({
      title: name + ' settings',
      sub: personal.has(name) ? 'Personal preference saved on this device.' : 'Local-only settings; production behavior is unchanged.',
      fields,
      buttons: [{ label: 'Save settings', key: 'save', primary: true }],
      onSubmit: async (_key, values) => {
        const next = { ...settings, [name]: { ...(settings[name] || {}), ...values } as Record<string, SettingValue> };
        setSettings(next);
        try {
          await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          return 'Settings could not be saved on this device.';
        }
        if (name === 'Appearance') {
          const nextMode = String(values.mode || 'Light').toLowerCase() as ThemeMode;
          setMode(nextMode === 'dark' || nextMode === 'system' ? nextMode : 'light');
        }
        aud('Settings changed · ' + name, session.view);
        bump();
        toast(personal.has(name) ? 'Saved on this device.' : 'Saved locally; production unchanged.');
      },
    });
  };

  return (
    <DrawerBody title={t('dock.settings')} onClose={onClose}>
      <AdminLanguagePicker />
      {[
        ...categories,
        ...(session.role === 'super_admin' && session.status === 'active' ? [['Branding & identity', 'Logo and wordmark used in the admin header'] as const] : []),
      ].map(([name, description]) => (
        <View key={name}>
          <Pressable onPress={() => { if (name === 'Branding & identity') { closeAll(); go('branding'); return; } setSelected((current) => current === name ? null : name); }} accessibilityRole="button" accessibilityState={{ expanded: selected === name }}
            style={{ paddingVertical: 13, paddingHorizontal: 12, borderRadius: 12, backgroundColor: selected === name ? '#00000008' : 'transparent', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Txt size={12.5} weight={500}>{name}</Txt>
              <Txt size={10.1} mut>{description}</Txt>
            </View>
            <AppIcon name={selected === name ? 'chevron-down' : 'chevron-right'} size={16} />
          </Pressable>
          {selected === name ? (
            <Card style={{ marginTop: 2, marginBottom: 8 }}>
              <CardTitle title={selected} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10, gap: 6 }}>
                {selected === 'Branding & identity' ? null : <OutlineBtn primary onPress={() => editCategory(selected)}>Edit settings</OutlineBtn>}
                {destinations[selected] ? <OutlineBtn onPress={() => { const destination = destinations[selected]; closeAll(); destination?.(); }}>Open related workspace</OutlineBtn> : null}
              </View>
            </Card>
          ) : null}
        </View>
      ))}
      {!loaded ? <Txt size={9.5} mut style={{ marginTop: 10 }}>Loading saved preferences…</Txt> : null}
    </DrawerBody>
  );
}
