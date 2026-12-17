import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { publishCmsVersion, saveCmsVersion } from '../../lib/adminBackend';
import { supabase } from '../../lib/supabase';
import { can, session } from '../../state/access';
import { useDb } from '../../state/db';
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
type CopyTarget = { key: string; locale: string; owner: string | null; attempt: number };
type ViewState = {
  target: CopyTarget;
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
  useDb();
  const [group, setGroup] = useState<(typeof groups)[number]>(initialGroup);
  const [selection, setSelection] = useState('');
  const [locale, setLocale] = useState<(typeof languages)[number]>('en');
  const [search, setSearch] = useState('');
  const [version, setVersion] = useState<ViewState | null>(null);
  const [failedTarget, setFailedTarget] = useState<CopyTarget | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [fieldLimit, setFieldLimit] = useState(20);
  const pages = registry.filter(item => item.group === group);
  const page = pages.find(item => item.title === selection) ?? pages[0];
  const key = page.key;
  const cmsLocale = storageLocale(locale);
  const owner = session.userId;
  const target = useMemo(() => ({ key, locale, owner, attempt }), [key, locale, owner, attempt]);
  const activeTarget = useRef<CopyTarget | null>(null);
  const current = version?.target === target ? version : null;
  const draft = current?.draft && current.draft.version > (current.published?.version ?? 0) ? current.draft : null;
  const form = useForm();
  const toast = useToast();
  const writing = useRef(false);
  const editAllowed = can(...REQ.content);
  const publishAllowed = can(...REQ.publish);
  const expiredForm = 'This screen, language, or your access changed. Reopen the form to continue.';
  const isCurrent = () => activeTarget.current === target && session.userId === owner;

  function reload() {
    if (!isCurrent()) return;
    activeTarget.current = null;
    setAttempt(previous => previous + 1);
  }

  useLayoutEffect(() => {
    activeTarget.current = target;
    return () => { activeTarget.current = null; };
  }, [target]);

  useEffect(() => {
    const controller = new AbortController();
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
        if (!signal.aborted && isCurrent()) setVersion({ target, draft: draftRow, published, referenceChinese });
      }).catch(() => { if (!signal.aborted && isCurrent()) setFailedTarget(target); });
    return () => controller.abort();
  }, [key, locale, cmsLocale, target]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return page.fields.filter(field => !term || field.fallback.toLowerCase().includes(term));
  }, [page, search]);

  function edit(field: Field, value: string) {
    const maySave = () => isCurrent() && can(...REQ.content);
    if (!current || !maySave() || writing.current) return;
    form({
      title: 'Edit ' + page.title + ' · ' + locale,
      sub: field.fallback,
      fields: [{ id: 'value', label: 'Interface text', type: 'textarea', value, required: true }],
      buttons: [{ label: 'Save draft', key: 'save', primary: true }],
      onSubmit: async (_key, values) => {
        if (!maySave()) return expiredForm;
        const next = String(values.value ?? '').trim();
        if (!next || next.length > 300) return 'Enter 1–300 characters.';
        const tokens = field.fallback.match(/\{[a-zA-Z_]+\}/g) ?? [];
        if (tokens.some(token => !next.includes(token))) return 'Keep the example placeholders.';
        if (writing.current) return 'A save is already in progress.';
        writing.current = true;
        try {
          const [latestDraft, live] = await Promise.all([latest(key, cmsLocale, 'draft'), latest(key, cmsLocale, 'published')]);
          if (!maySave()) return expiredForm;
          const staged = latestDraft && latestDraft.version > (live?.version ?? 0) ? latestDraft : live;
          const draftValue = (draft ?? current.published)?.payload[field.id];
          if (staged?.payload[field.id] !== draftValue) {
            reload();
            return 'This field changed in another editor. Reopen it before saving.';
          }
          const payload = { ...staged?.payload, [field.id]: next };
          await saveCmsVersion({ key, locale: cmsLocale, payload });
          const confirmedHere = maySave();
          reload();
          if (!confirmedHere) return expiredForm;
          toast('Account copy draft saved.');
        } catch {
          reload();
          return 'The draft save could not be confirmed. Reopen the form after the copy reloads.';
        }
        finally { writing.current = false; }
      },
    });
  }

  function publish(row: Version) {
    const mayPublish = () => isCurrent() && can(...REQ.publish);
    if (!current || !mayPublish() || writing.current) return;
    form({
      title: 'Publish ' + page.title + ' · ' + locale,
      sub: 'Publish the latest draft for this screen and language.',
      fields: [],
      buttons: [{ label: 'Publish', key: 'publish', primary: true }],
      onSubmit: async () => {
        if (!mayPublish()) return expiredForm;
        if (writing.current) return 'A copy change is already in progress.';
        writing.current = true;
        try {
          const [latestDraft, live] = await Promise.all([latest(key, cmsLocale, 'draft'), latest(key, cmsLocale, 'published')]);
          if (!mayPublish()) return expiredForm;
          if (latestDraft?.id !== row.id || row.version <= (live?.version ?? 0) || live?.id !== current.published?.id) {
            reload();
            return 'The draft or published version changed. Review the current copy before publishing.';
          }
          await publishCmsVersion(row.id);
          const confirmedHere = mayPublish();
          reload();
          if (!confirmedHere) return expiredForm;
          toast('Account copy published.');
        } catch {
          reload();
          return 'Publication could not be confirmed. Reopen the form after the copy reloads.';
        } finally { writing.current = false; }
      },
    });
  }

  return <Section title="Account, Social, Wallet & Business Space copy">
    <SelectMenu label="Surface" options={groups} value={group} onChange={value => { setGroup(value); setSelection(''); setFieldLimit(20); }} />
    <SelectMenu label="Screen" options={pages.map(item => item.title)} value={page.title}
      onChange={value => { setSelection(value); setFieldLimit(20); }} />
    <SelectMenu label="Language" options={languages} value={locale} onChange={setLocale} />
    <SearchInput value={search} onChangeText={value => { setSearch(value); setFieldLimit(20); }} placeholder="Search screen fields" />
    {failedTarget === target ? <OutlineBtn onPress={reload}>Retry loading copy</OutlineBtn>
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
