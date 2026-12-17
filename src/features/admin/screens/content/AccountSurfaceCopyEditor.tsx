import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { publishCmsVersion, saveCmsVersion } from '../../lib/adminBackend';
import { supabase } from '../../lib/supabase';
import { can } from '../../state/access';
import { REQ } from '../../state/requirements';
import { Card, Section } from '../../ui/Card';
import { OutlineBtn, SearchInput, SelectMenu } from '../../ui/Controls';
import { useForm } from '../../ui/FormSheet';
import { useToast } from '../../ui/Toast';
import { Txt } from '../../ui/Txt';
import registry from './accountSurfaceCopy.json';

const groups = ['Me', 'Social', 'Wallet', 'Vendor'] as const;
const languages = ['en', 'fr', 'ht', 'es', 'zh-Hans'] as const;
type Version = { id: string; version: number; payload: Record<string, unknown> };
type ViewState = {
  key: string;
  locale: string;
  draft: Version | null;
  published: Version | null;
  referenceChinese: Version | null;
};
type Field = { id: string; fallback: string };

async function latest(key: string, locale: string, status: 'draft' | 'published', signal?: AbortSignal) {
  const query = supabase.from('wantiss_cms_content').select('id,version,payload')
    .eq('content_key', key).eq('locale', locale).eq('status', status).order('version', { ascending: false }).limit(1);
  const { data, error } = await (signal ? query.abortSignal(signal) : query).maybeSingle();
  if (error) throw error;
  return data as Version | null;
}

function text(value: unknown, fallback: string) {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

function storageLocale(locale: (typeof languages)[number]) {
  return locale === 'zh-Hans' ? 'zh-CN' : locale;
}

export function AccountSurfaceCopyEditor({ initialGroup = 'Me' }: { initialGroup?: (typeof groups)[number] }) {
  const [group, setGroup] = useState<(typeof groups)[number]>(initialGroup);
  const [selection, setSelection] = useState('');
  const [locale, setLocale] = useState<(typeof languages)[number]>('en');
  const [search, setSearch] = useState('');
  const [version, setVersion] = useState<ViewState | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [fieldLimit, setFieldLimit] = useState(20);
  const pages = registry.filter(item => item.group === group);
  const page = pages.find(item => item.title === selection) ?? pages[0];
  const key = page.key;
  const cmsLocale = storageLocale(locale);
  const current = version?.key === key && version.locale === locale ? version : null;
  const draft = current?.draft && current.draft.version > (current.published?.version ?? 0) ? current.draft : null;
  const form = useForm();
  const toast = useToast();
  const writing = useRef(false);
  const editAllowed = can(...REQ.content);
  const publishAllowed = can(...REQ.publish);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setVersion(null);
    const signal = controller.signal;
    const readReferenceChinese = async () => {
      if (locale !== 'zh-Hans') return null;
      const [referenceDraft, referencePublished] = await Promise.all([
        latest(key, 'zh-Hans', 'draft', signal),
        latest(key, 'zh-Hans', 'published', signal),
      ]);
      return referenceDraft && referenceDraft.version > (referencePublished?.version ?? 0) ? referenceDraft : referencePublished;
    };
    void Promise.all([latest(key, cmsLocale, 'draft', signal), latest(key, cmsLocale, 'published', signal), readReferenceChinese()])
      .then(([draftRow, published, referenceChinese]) => {
        if (!signal.aborted) setVersion({ key, locale, draft: draftRow, published, referenceChinese });
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [key, locale, cmsLocale, attempt]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return page.fields.filter(field => !term || field.fallback.toLowerCase().includes(term));
  }, [page, search]);

  function edit(field: Field, value: string) {
    form({
      title: 'Edit ' + page.title + ' · ' + locale,
      sub: field.fallback,
      fields: [{ id: 'value', label: 'Interface text', type: 'textarea', value, required: true }],
      buttons: [{ label: 'Save draft', key: 'save', primary: true }],
      onSubmit: async (_key, values) => {
        const next = String(values.value ?? '').trim();
        if (!next || next.length > 300) return 'Enter 1–300 characters.';
        const tokens = field.fallback.match(/\{[a-zA-Z_]+\}/g) ?? [];
        if (tokens.some(token => !next.includes(token))) return 'Keep the example placeholders.';
        if (writing.current) return 'A save is already in progress.';
        writing.current = true;
        try {
          const [latestDraft, live] = await Promise.all([latest(key, cmsLocale, 'draft'), latest(key, cmsLocale, 'published')]);
          const staged = latestDraft && latestDraft.version > (live?.version ?? 0) ? latestDraft : live;
          const draftValue = draft?.payload[field.id] ?? current?.published?.payload[field.id];
          if (staged?.payload[field.id] !== draftValue) {
            setAttempt(previous => previous + 1);
            return 'This field changed in another editor. Reopen it before saving.';
          }
          const payload = { ...staged?.payload, [field.id]: next };
          await saveCmsVersion({ key, locale: cmsLocale, payload });
          setAttempt(previous => previous + 1);
          toast('Account copy draft saved.');
        } catch { return 'Could not save this draft.'; }
        finally { writing.current = false; }
      },
    });
  }

  function publish(row: Version) {
    form({
      title: 'Publish ' + page.title + ' · ' + locale,
      sub: 'Publish the latest draft for this screen and language.',
      fields: [],
      buttons: [{ label: 'Publish', key: 'publish', primary: true }],
      onSubmit: async () => {
        try {
          const latestDraft = await latest(key, cmsLocale, 'draft');
          if (latestDraft?.id !== row.id) return 'A newer draft exists. Reload before publishing.';
          await publishCmsVersion(row.id);
          setAttempt(previous => previous + 1);
          toast('Account copy published.');
        } catch { return 'Could not publish the draft.'; }
      },
    });
  }

  return <Section title="Account, Social, Wallet & Business Space copy">
    <SelectMenu label="Surface" options={groups} value={group} onChange={value => { setGroup(value); setSelection(''); setFieldLimit(20); }} />
    <SelectMenu label="Screen" options={pages.map(item => item.title)} value={page.title}
      onChange={value => { setSelection(value); setFieldLimit(20); }} />
    <SelectMenu label="Language" options={languages} value={locale} onChange={setLocale} />
    <SearchInput value={search} onChangeText={value => { setSearch(value); setFieldLimit(20); }} placeholder="Search screen fields" />
    {failed ? <OutlineBtn onPress={() => setAttempt(previous => previous + 1)}>Retry loading copy</OutlineBtn>
      : !current ? <Txt mut>Loading screen copy…</Txt> : <>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <Txt mut>{filtered.length} fields{draft ? ' · Draft ' + draft.version : ''}</Txt>
          {publishAllowed && draft ? <OutlineBtn primary onPress={() => publish(draft)}>Publish screen draft</OutlineBtn> : null}
        </View>
        {filtered.slice(0, fieldLimit).map(field => {
          const published = text(current.published?.payload[field.id], field.fallback);
          const staged = text(draft?.payload[field.id], published);
          const reference = text(current.referenceChinese?.payload[field.id], '');
          return <Card key={field.id}>
            <Txt mut size={11}>{field.fallback}</Txt>
            <Txt>{published}</Txt>
            {staged !== published ? <Txt mut>Draft · {staged}</Txt> : null}
            {reference && reference !== staged ? <Txt mut>Reference zh-Hans · {reference}</Txt> : null}
            {editAllowed ? <OutlineBtn onPress={() => edit(field, staged)}>Edit text</OutlineBtn> : null}
          </Card>;
        })}
        {filtered.length > fieldLimit ? <OutlineBtn onPress={() => setFieldLimit(previous => previous + 20)}>Show more fields</OutlineBtn> : null}
      </>}
  </Section>;
}
