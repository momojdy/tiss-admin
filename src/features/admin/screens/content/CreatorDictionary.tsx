import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { publishCmsVersion, saveCmsVersion } from '../../lib/adminBackend';
import { supabase } from '../../lib/supabase';
import { can } from '../../state/access';
import { REQ } from '../../state/requirements';
import { Card, Section } from '../../ui/Card';
import { OutlineBtn } from '../../ui/Controls';
import { useForm } from '../../ui/FormSheet';
import { useToast } from '../../ui/Toast';
import { Txt } from '../../ui/Txt';

const contentKey = 'dictionary.creator_center';
const field = 'friend_works_title';
const source = '{nickname}’s work';
const languages = [
  { locale: 'en', name: 'English', fallback: source },
  { locale: 'fr', name: 'Français', fallback: 'Créations de {nickname}' },
  { locale: 'ht', name: 'Kreyòl Ayisyen', fallback: 'Kreyasyon {nickname}' },
  { locale: 'es', name: 'Español', fallback: 'Creaciones de {nickname}' },
  { locale: 'zh-CN', name: '简体中文', fallback: '{nickname}的作品' },
] as const;
type Language = typeof languages[number];
type Version = { id: string; version: number; payload: Record<string, unknown> };

async function loadVersions(language: Language, signal?: AbortSignal) {
  async function latest(status: 'draft' | 'published') {
    const query = supabase.from('wantiss_cms_content').select('id,version,payload')
      .eq('content_key', contentKey).eq('locale', language.locale).eq('status', status)
      .order('version', { ascending: false }).limit(1);
    const { data, error } = await (signal ? query.abortSignal(signal) : query).maybeSingle();
    if (error) throw error;
    return data as Version | null;
  }

  const [draft, live] = await Promise.all([latest('draft'), latest('published')]);
  return { language, draft: draft && draft.version > (live?.version ?? 0) ? draft : null, live };
}

function titleValue(locale: string, value: unknown) {
  if (typeof value !== 'string') return null;
  const title = value.trim();
  if (title.length > 120 || title.split('{nickname}').length !== 2 ||
      /[{}]/.test(title.replace('{nickname}', ''))) return null;
  if (locale === 'ht' && (!/\bkreyasyon\b/i.test(title) || /\btravay\b/i.test(title))) return null;
  return title;
}

export function CreatorDictionary() {
  const form = useForm();
  const toast = useToast();
  const editAllowed = can(...REQ.content);
  const publishAllowed = can(...REQ.publish);
  const [rows, setRows] = useState<{ language: Language; draft: Version | null; live: Version | null }[]>([]);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [revision, setRevision] = useState(0);
  const submitting = useRef(false);
  const reload = useCallback(() => setRevision(current => current + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setStatus('loading');
    void Promise.all(languages.map(language => loadVersions(language, signal))).then(result => {
      if (!signal.aborted) { setRows(result); setStatus('ready'); }
    }).catch(() => { if (!signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [revision]);

  function edit(language: Language, base: Version | null, current: string) {
    form({
      title: 'Friend’s Works title · ' + language.name,
      sub: 'Keep {nickname} once. This title refers to artwork and other creations on a member’s profile.',
      fields: [{ id: 'title', label: 'Translation', type: 'text', required: true, value: current }],
      buttons: [{ label: 'Save draft', key: 'save', primary: true }],
      onSubmit: async (_key, values) => {
        const value = titleValue(language.locale, values.title);
        if (!value) return language.locale === 'ht'
          ? 'Use kreyasyon and keep {nickname} exactly once.'
          : 'Enter up to 120 characters and keep {nickname} exactly once.';
        if (submitting.current) return 'A translation update is already in progress.';
        submitting.current = true;
        try {
          const { draft, live } = await loadVersions(language);
          const latest = draft ?? live;
          if (latest?.id !== base?.id) {
            reload();
            return 'This translation changed. Reopen the editor before saving.';
          }
          await saveCmsVersion({ key: contentKey, locale: language.locale, payload: { ...latest?.payload, [field]: value } });
          reload();
          toast('Translation draft saved.');
        } catch (error) {
          return error instanceof Error ? error.message : 'Could not save this translation.';
        } finally {
          submitting.current = false;
        }
      },
    });
  }

  function publish(language: Language, draft: Version) {
    const value = titleValue(language.locale, draft.payload[field]);
    if (!value) { toast('Fix this translation before publishing.'); return; }
    form({
      title: 'Publish translation · ' + language.name,
      sub: value.replace('{nickname}', 'Momo'),
      fields: [],
      buttons: [{ label: 'Publish', key: 'publish', primary: true }],
      onSubmit: async () => {
        if (submitting.current) return 'A translation update is already in progress.';
        submitting.current = true;
        try {
          const current = await loadVersions(language);
          if (current.draft?.id !== draft.id) {
            reload();
            return 'This draft changed. Reopen the editor before publishing.';
          }
          await publishCmsVersion(draft.id);
          reload();
          toast('Translation published.');
        } catch (error) {
          return error instanceof Error ? error.message : 'Could not publish this translation.';
        } finally {
          submitting.current = false;
        }
      },
    });
  }

  return <Section title="General">
    <Card style={{ gap: 7 }}>
      <Txt weight={600}>Creator Center · Friend’s Works title</Txt>
      <Txt>{source}</Txt>
      <Txt mut>Shown above the Works grid and artwork feed when viewing another member’s creative posts.</Txt>
    </Card>
    {status === 'loading' ? <Txt>Loading translations…</Txt> : null}
    {status === 'error' ? <OutlineBtn onPress={reload}>Retry loading translations</OutlineBtn> : null}
    {status === 'ready' ? rows.map(({ language, draft, live }) => {
      const published = titleValue(language.locale, live?.payload[field]);
      const staged = titleValue(language.locale, draft?.payload[field]);
      const current = staged ?? published ?? language.fallback;
      return <Card key={language.locale} style={{ gap: 6 }}>
        <Txt weight={600}>{language.name}</Txt>
        <Txt>{published ?? language.fallback}</Txt>
        <Txt mut>{published ? 'Live · Version ' + live?.version : 'In-app translation'}</Txt>
        {draft ? <Txt mut>{staged ? 'Draft · ' + staged : 'Draft needs correction'}</Txt> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {editAllowed ? <OutlineBtn onPress={() => edit(language, draft ?? live, current)}>Edit translation</OutlineBtn> : null}
          {publishAllowed && draft && staged ? <OutlineBtn primary onPress={() => publish(language, draft)}>Publish draft</OutlineBtn> : null}
        </View>
      </Card>;
    }) : null}
  </Section>;
}
