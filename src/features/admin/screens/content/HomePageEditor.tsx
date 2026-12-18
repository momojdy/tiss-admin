import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { supabase } from '../../lib/supabase';
import { createAssetUploadId, listCmsAssets, publishCmsAsset, publishCmsVersion, saveCmsVersion, uploadCmsAsset } from '../../lib/adminBackend';
import { fetchPublishedWantissContent } from '../../lib/wantissCms';
import { DEFAULT_HOME_COPY, DEFAULT_CHANNEL_ORDER, parseHomeChannelOrder, HOME_CATEGORIES, HOME_CONTENT_KEY, HOME_MARKET_GROUPS, homeMarketEligibility, parseHomeMarketIds, buildHomeContent, homeCategorySlug, mergeHomeCopy, type HomeCopy } from '../../lib/wantissHomeContent';
import { homeEditorRequest } from '../../lib/homeEditorRequest';
import { HOME_CHANNELS } from '../../lib/homeChannelSelection';
import { useTheme } from '../../theme/ThemeContext';
import { Card, Section } from '../../ui/Card';
import { OutlineBtn } from '../../ui/Controls';
import { Txt } from '../../ui/Txt';
import { HOME_STATE_FIELDS, HOME_VISUAL_STATES, type HomeVisualState } from '../../lib/homeStatePresentation';
import { HomePagePreview } from './HomePagePreview';
import type { GoodiesShortcutState } from '../../lib/goodiesShortcutPolicy';
import { MarketCountrySelector, type MarketCountryData } from './MarketEntryNotice';
import { MarketPersistencePreview, type MarketPersistenceScenario } from './MarketPersistencePreview';
import { readMarketCountries, startMarketRead } from './MarketCatalogue';
import { ShoppingMarketManager } from './ShoppingMarketManager';
import { PhoneFrame } from './PhoneFrame';
import { FeatureEntryRegistryPanel } from './FeatureEntryRegistryPanel';
import { ShoppingGuideEditor } from './ShoppingGuideEditor';

type CmsRow = { id: string; content_key:string; locale:string; version: number; status: 'draft' | 'published' | 'archived'; payload: Record<string, unknown> };
type AssetRow = { id: string; asset_key: string; status: 'draft' | 'published' | 'archived'; storage_path: string; content_type: string };
type Field = { key: string; label: string; multiline?: boolean };
type TargetConfig = { title: string; fields: Field[]; images: { key: string; label: string }[]; toggle?: string };

const COLUMNS = 'id,content_key,locale,version,status,payload';
const ASSET_BUCKET = 'wantiss-cms-assets';
const f = (key: string, label: string, multiline = false): Field => ({ key, label, multiline });

const SINGLE: Record<string, TargetConfig> = {
  market_selector: { title: 'Shopping country selector', fields: [f('market_title', 'Title text'), f('market_loading', 'Loading text'), f('market_error', 'Error text'), f('market_unavailable', 'Unavailable text'), f('market_empty', 'Empty text'), f('market_cancel', 'Cancel text'), f('market_close', 'Close text'), f('market_confirm', 'Confirm text'), f('market_saving', 'Saving text'), f('market_save_error', 'Save failure text'), f('market_preference_error', 'Preference load failure text'), f('market_retry', 'Retry text')], images: [] },
  tab_favs: { title: 'Tab · Favs', fields: [f('tab_favs', 'Tab label')], images: [] },
  tab_for_you: { title: 'Tab · For you', fields: [f('tab_for_you', 'Tab label')], images: [] },
  tab_flash: { title: 'Tab · Flash', fields: [f('tab_flash', 'Tab label')], images: [] },
  tab_locals: { title: 'Tab · Locals', fields: [f('tab_locals', 'Tab label')], images: [] },
  tab_new_arrivals: { title: 'Tab · New Arrivals', fields: [f('tab_new_arrivals', 'Tab label (first word goes on the top line)')], images: [] },
  tab_live: { title: 'Tab · Live', fields: [f('tab_live', 'Tab label')], images: [] },
  categories_label: { title: 'Categories link', fields: [f('categories_label', 'Link text')], images: [] },
  channel_content_pending: { title: 'Homepage states and decorative sections', fields: HOME_STATE_FIELDS.map(key=>f(key,key.replace(/^home_/, '').replace(/_/g,' '),key.endsWith('_message')||key==='channel_content_pending')), images: [] },
  slogans: { title: 'Search bar slogans', fields: [f('slogan_2', 'Slogan 1'), f('slogan_3', 'Slogan 2'), f('slogan_1', 'Slogan 3')], images: [] },
  feature_shortcut_notice: { title: 'Feature shortcut notices', fields: [f('feature_shortcut_loading','Checking access message'),f('feature_shortcut_unavailable','Unavailable message',true),f('feature_shortcut_close','Close button'),f('feature_shortcut_preview_existing','Existing-route preview message',true),f('feature_shortcut_preview_development','Legacy development-only preview message',true)], images: [] },
  search_button: { title: 'Search button', fields: [f('search_button', 'Button text'), f('search_input_label', 'Search accessibility label'), f('search_unavailable', 'Search unavailable message')], images: [] },
  featured: { title: 'Featured picks card', fields: [f('featured_label', 'Card title'), f('featured_caption_1', 'Caption 1'), f('featured_caption_2', 'Caption 2'), f('featured_caption_3', 'Caption 3')], images: [] },
  flash: { title: 'Flash deals card', fields: [f('flash_label', 'Card title'), f('flash_caption_1', 'Caption 1'), f('flash_caption_2', 'Caption 2'), f('flash_caption_3', 'Caption 3')], images: [] },
  voucher: { title: 'Voucher card', fields: [f('voucher_amount', 'Amount'), f('voucher_text', 'Text')], images: [] },
  banner1: { title: 'Promo card 1', fields: [f('banner_caption_1', 'Caption')], images: [{ key: 'banner_image_1_asset_key', label: 'Image' }] },
  banner2: { title: 'Promo card 2', fields: [f('banner_caption_2', 'Caption')], images: [{ key: 'banner_image_2_asset_key', label: 'Image' }] },
  banner3: { title: 'Promo card 3', fields: [f('banner_caption_3', 'Caption')], images: [{ key: 'banner_image_3_asset_key', label: 'Image' }] },
  notice: { title: 'Promo notice bar', fields: [f('notice_1', 'Notice 1'), f('notice_2', 'Notice 2'), f('notice_3', 'Notice 3')], images: [] },
  popup: { title: 'Promo popup', fields: [f('popup_badge', 'Badge text'), f('popup_message_1', 'Message 1'), f('popup_message_2', 'Message 2'), f('popup_message_3', 'Message 3')], images: [], toggle: 'popup_enabled' },
  nav_logo: { title: 'Bottom bar logo', fields: [], images: [{ key: 'logo_asset_key', label: 'Logo' }] },
  nav_showcase: { title: 'Bottom bar · Showcase', fields: [f('nav_showcase', 'Label')], images: [] },
  nav_messages: { title: 'Bottom bar · Messages', fields: [f('nav_messages', 'Label')], images: [] },
  nav_cart: { title: 'Bottom bar · Cart', fields: [f('nav_cart', 'Label')], images: [] },
  nav_me: { title: 'Bottom bar · Me', fields: [f('nav_me', 'Label')], images: [] },
};

function targetConfig(id: string): TargetConfig | null {
  if (id.startsWith('cat:')) {
    const slug = id.slice(4);
    const label = HOME_CATEGORIES.find((item) => homeCategorySlug(item) === slug);
    if (!label) return null;
    return { title: 'Category · ' + label, fields: [f('cat_' + slug, 'Label'), ...(slug==='goodies'?['loading','unavailable','error','restricted','retry','history','close','preview_allowed'].map(key=>f('goodies_shortcut_'+key,key.replace(/_/g,' '),true)):[])], images: [{ key: 'cat_' + slug + '_asset_key', label: 'Light mode icon' }, { key: 'cat_' + slug + '_dark_asset_key', label: 'Dark mode icon' }] };
  }
  return SINGLE[id] || null;
}

const SECTIONS: { title: string; ids: string[] }[] = [
  { title: 'Shopping country', ids: ['market_selector'] },
  { title: 'Tabs and search', ids: ['tab_favs', 'tab_for_you', 'tab_flash', 'tab_locals', 'tab_new_arrivals', 'tab_live', 'categories_label', 'channel_content_pending', 'slogans', 'search_button'] },
  { title: 'Categories', ids: [...HOME_CATEGORIES.map((label) => 'cat:' + homeCategorySlug(label)), 'feature_shortcut_notice'] },
  { title: 'Featured and flash cards', ids: ['featured', 'flash'] },
  { title: 'Promo banner', ids: ['voucher', 'banner1', 'banner2', 'banner3', 'notice'] },
  { title: 'Promo popup', ids: ['popup'] },
  { title: 'Bottom bar', ids: ['nav_logo', 'nav_showcase', 'nav_messages', 'nav_cart', 'nav_me'] },
];

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export function HomePageEditor({ canEdit, canPublish }: { canEdit: boolean; canPublish: boolean }) {
  const { c } = useTheme();
  const [draft, setDraft] = useState<HomeCopy>(DEFAULT_HOME_COPY);
  const [row, setRow] = useState<CmsRow | null>(null);
  const [pending, setPending] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState<string[]>([]);
  const [unconfirmed, setUnconfirmed] = useState<string[]>([]);
  const uncertainImages = useRef(new Set<string>());
  const artworkSlots = useRef({draft, pending});
  artworkSlots.current = {draft, pending};
  const artworkGrants = useRef({canEdit, canPublish});
  artworkGrants.current = {canEdit, canPublish};
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [baseline, setBaseline] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [ready,setReady]=useState(false);
  const gate=useRef<{live:boolean;ready:boolean;load?:AbortController;mutation?:AbortController}>({live:true,ready:false});
  useEffect(()=>{gate.current.live=true;return()=>{gate.current.live=false;gate.current.load?.abort();gate.current.mutation?.abort();gate.current.load=undefined;gate.current.mutation=undefined;};},[]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [searchMetrics,setSearchMetrics]=useState<{submitted:number|null;emptyFirstPages:number|null}>();
  const [metricsStatus,setMetricsStatus]=useState<'idle'|'loading'|'error'>('idle');
  const metricsRequest=useRef<AbortController|null>(null);
  useEffect(()=>()=>metricsRequest.current?.abort(),[]);
  const loadMetrics=async()=>{
    metricsRequest.current?.abort();
    const controller=new AbortController();
    metricsRequest.current=controller;
    setMetricsStatus('loading');
    const timeout=setTimeout(()=>{setMetricsStatus('error');controller.abort();},8000);
    try{
      const {data,error}=await supabase.rpc('wantiss_search_admin_metrics_v1').abortSignal(controller.signal);
      if(controller.signal.aborted)return;
      const count=(value:unknown)=>value===null||(typeof value==='number'&&Number.isSafeInteger(value)&&value>=5);
      if(error||!data||data.days!==7||!count(data.submitted)||!count(data.emptyFirstPages))throw Error('Search metrics unavailable');
      setSearchMetrics({submitted:data.submitted,emptyFirstPages:data.emptyFirstPages});
      setMetricsStatus('idle');
    }catch{
      if(!controller.signal.aborted)setMetricsStatus('error');
    }finally{clearTimeout(timeout);}
  };

  const [mode, setMode] = useState<'Manual editor' | 'Phone preview'>('Manual editor');
  const [selected, setSelected] = useState<string | null>(null);
  const [darkCategoryPreview, setDarkCategoryPreview] = useState(false);
  const [marketState, setMarketState] = useState<MarketCountryData | null>(null);
  const [marketPersistence, setMarketPersistence] = useState<MarketPersistenceScenario | null>(null);

  const [catalogue, setCatalogue] = useState<MarketCountryData>({status:'loading'});
  const [catalogueRevision, reloadCatalogue] = useState(0);
  const [previewState, setPreviewState] = useState<HomeVisualState|undefined>();
  const [goodiesShortcutPreview,setGoodiesShortcutPreview]=useState<Exclude<GoodiesShortcutState,'idle'>>('allowed');
  const [previewMarket, setPreviewMarket] = useState<string>();
  useEffect(() => startMarketRead(signal => readMarketCountries(supabase, signal), setCatalogue), [catalogueRevision]);
  const markets = catalogue.status === 'ready' ? catalogue.countries : [];
  const effectivePreview = markets.some(m => m.marketId === previewMarket) ? previewMarket : undefined;
  const allowedMarketIds = new Set(markets.map(m => m.marketId.toLowerCase()));
  const channelOrder=parseHomeChannelOrder(draft.channel_order);
  const channelsValid=channelOrder!==null;
  const scopesValid = Object.keys(HOME_MARKET_GROUPS).every(group =>
    !draft[group+'_market_ids'] || (parseHomeMarketIds(draft[group+'_market_ids']).length > 0 &&
      parseHomeMarketIds(draft[group+'_market_ids']).every(id => allowedMarketIds.has(id))));
  const targetedCopyReady = Object.keys(HOME_MARKET_GROUPS).every(group => {
    const ids = parseHomeMarketIds(draft[group+'_market_ids']);
    return !ids.length || (group === 'popup' && draft.popup_enabled === 'false') ||
      homeMarketEligibility(draft, ids[0])[group as keyof typeof HOME_MARKET_GROUPS];
  });
  const manual = mode === 'Manual editor';
  const editOnPhone = manual && canEdit;
  const dirty = JSON.stringify(draft) !== baseline;
  const pendingFields = Object.keys(pending).filter((field) => pending[field]);

  const load = useCallback(async () => {
    if(gate.current.load)return;
    const controller=new AbortController();gate.current.load=controller;gate.current.ready=false;setReady(false);
    setLoading(true); setError('');
    try {
      const loaded=await homeEditorRequest(controller.signal,async signal=>{
        const [{ data, error: queryError }, assetRows] = await Promise.all([
          supabase.from('wantiss_cms_content').select(COLUMNS).eq('content_key', HOME_CONTENT_KEY).eq('locale', 'en')
            .in('status', ['draft', 'published']).order('version', { ascending: false }).limit(20).abortSignal(signal),
          listCmsAssets(signal),
        ]);
        if (queryError) throw new Error(queryError.code === '42501' ? 'You do not have permission to read Home page content.' : 'Home page content could not be loaded.');
        const usable = ((Array.isArray(assetRows) ? assetRows : []) as AssetRow[]).filter((asset) => asset.status !== 'archived' && /^image\//.test(asset.content_type));
        const latest = ((data || []) as CmsRow[])[0] || null;
        const next = mergeHomeCopy(latest?.payload);

        const found = new Map<string, AssetRow>();
        const imageFields = Object.keys(next).filter(field => field.endsWith('_asset_key') && next[field]);
        imageFields.forEach((field) => {
          const match = usable.filter((asset) => asset.asset_key === next[field]).sort((a, b) => Number(b.status === 'published') - Number(a.status === 'published'))[0];
          if (match) found.set(field, match);
        });
        const nextPending: Record<string, string> = {};
        found.forEach((asset, field) => { if (asset.status === 'draft') nextPending[field] = asset.id; });
        const paths = Array.from(found.values()).map((asset) => asset.storage_path);
        const nextPreviews: Record<string, string> = {};
        if(signal.aborted)throw new Error('Home page content could not be loaded.');
        if (paths.length) {
          const { data: signed } = await supabase.storage.from(ASSET_BUCKET).createSignedUrls(paths, 3600);
          const byPath = new Map<string, string>();
          (signed || []).forEach((item: any) => { if (item?.path && item?.signedUrl) byPath.set(item.path, item.signedUrl); });
          found.forEach((asset, field) => { const url = byPath.get(asset.storage_path); if (url) nextPreviews[field] = url; });
        }
        return {latest,next,nextPending,nextPreviews,missing:imageFields.filter(field => !found.has(field))};
      });
      if(!gate.current.live||gate.current.load!==controller||controller.signal.aborted)return;
      setRow(loaded.latest);setDraft(loaded.next);setBaseline(JSON.stringify(loaded.next));setSelected(null);setPending(loaded.nextPending);setPreviews(loaded.nextPreviews);
      setMissing(loaded.missing);
      uncertainImages.current.clear();
      setUnconfirmed([]);
      gate.current.ready=true;setReady(true);
    } catch (e) {
      if(gate.current.live&&gate.current.load===controller)setError(e instanceof Error ? e.message : 'Home page content could not be loaded.');
    } finally { if(gate.current.load===controller){gate.current.load=undefined;if(gate.current.live)setLoading(false);} }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const update = (key: string, value: string) => { if (!canEdit || busy || !gate.current.ready || gate.current.load || gate.current.mutation) return; setDraft((current) => ({ ...current, [key]: value })); setNotice(''); };
  const changeChannel=(id:string,action:'toggle'|'up'|'down')=>{
    if(!canEdit||busy||loading||!gate.current.ready||gate.current.load||gate.current.mutation||!channelOrder||!HOME_CHANNELS.some(item=>item.id===id))return;
    const ids=[...channelOrder],index=ids.indexOf(id);
    if(action==='toggle'){if(index<0)ids.push(id);else if(ids.length>1)ids.splice(index,1);else return;}
    else{const next=index+(action==='up'?-1:1);if(index<0||next<0||next>=ids.length)return;[ids[index],ids[next]]=[ids[next],ids[index]];}
    update('channel_order',ids.join(','));
  };
  const switchMode = (next: 'Manual editor' | 'Phone preview') => { setMode(next); setSelected(null); };

  const mayEditArtwork = (grant: 'canEdit' | 'canPublish') => artworkGrants.current[grant]
    && gate.current.live && gate.current.ready && !gate.current.load && !gate.current.mutation;

  const artworkOperation = async (
    label: string, grant: 'canEdit' | 'canPublish',
    operation: (context: {signal: AbortSignal; sameOwner: () => Promise<boolean>}) => Promise<void>,
  ) => {
    if (!mayEditArtwork(grant)) return;
    const controller = new AbortController();
    gate.current.mutation = controller;
    const current = () => gate.current.live && gate.current.mutation === controller && !controller.signal.aborted;
    const canContinue = () => current() && artworkGrants.current[grant];
    const readOwner = () => homeEditorRequest(controller.signal, async () => {
      const {data, error} = await supabase.auth.getUser();
      if (error || !data.user?.id) throw new Error('Sign in before changing Home artwork.');
      return data.user.id;
    });

    setBusy(label);setError('');setNotice('');
    try {
      // Web pickers must open during the original button press.
      const ownerAtStart = readOwner().catch(() => null);
      if (!canContinue()) return;
      const sameOwner = async () => {
        const owner = await ownerAtStart;
        if (!canContinue()) return false;
        if (!owner) throw new Error('Sign in before changing Home artwork.');
        return await readOwner() === owner && canContinue();
      };
      await operation({signal: controller.signal, sameOwner});
    } catch (e) {
      if (canContinue()) setError(e instanceof Error ? e.message : 'The image change could not be confirmed.');
    } finally {
      if (gate.current.mutation === controller) {
        gate.current.mutation = undefined;
        if (gate.current.live) setBusy('');
      }
    }
  };

  const clearArtworkRecovery = (field: string) => {
    uncertainImages.current.delete(field);
    setUnconfirmed(fields => fields.filter(value => value !== field));
    setMissing(fields => fields.filter(value => value !== field));
  };

  const uploadImage = (field: string, source: 'photos' | 'files') =>
    artworkOperation(field, 'canEdit', async ({signal, sameOwner}) => {
      let uri = '';
      let fileName = field + '-home-asset';
      let contentType = 'image/jpeg';
      let byteSize = 0;
      if (source === 'photos') {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: !field.startsWith('cat_'), quality: field.startsWith('cat_') ? 1 : 0.9 });
        if (result.canceled || !result.assets?.[0]) return;
        const file = result.assets[0];
        uri = file.uri; fileName = file.fileName || fileName; contentType = file.mimeType || contentType; byteSize = file.fileSize || 0;
      } else {
        const result = await DocumentPicker.getDocumentAsync({ type: 'image/*', multiple: false, copyToCacheDirectory: true });
        if (result.canceled || !result.assets?.[0]) return;
        const file = result.assets[0];
        uri = file.uri; fileName = file.name || fileName; contentType = file.mimeType || contentType; byteSize = file.size || 0;
      }
      if (!await sameOwner()) return;
      if (!byteSize) {
        const response = await fetch(uri, {signal});
        if (!response.ok) throw new Error('The selected image could not be read. Choose another image.');
        byteSize = (await response.blob()).size;
        if (!await sameOwner()) return;
      }
      if (!byteSize) throw new Error('The selected image size could not be read. Choose another image.');
      if (!IMAGE_TYPES.includes(contentType)) throw new Error('Choose a JPEG, PNG, WebP, or GIF image. If your photo is HEIC/HEIF, export it as JPEG first.');
      const assetKey = 'wantiss.home.' + field + '.' + createAssetUploadId();
      const id = await homeEditorRequest(signal, () => uploadCmsAsset({
        key: assetKey, uri, fileName, contentType, byteSize, altText: {en: 'Home page image'}, status: 'draft',
      }));
      if (!await sameOwner()) return;
      setPending(current => ({...current, [field]: id}));
      setPreviews(current => ({...current, [field]: uri}));
      setDraft(current => ({...current, [field]: assetKey}));
      clearArtworkRecovery(field);
      setNotice('Image uploaded as a private draft. Publish the image, then save and publish the page.');
    });

  const publishImage = (field: string) => {
    const id = pending[field], key = draft[field];
    const sameSlot = () => artworkSlots.current.pending[field] === id && artworkSlots.current.draft[field] === key;
    if (!id || !key || !sameSlot()) return;
    return artworkOperation('publish-' + field, 'canPublish', async ({signal, sameOwner}) => {
      if (!await sameOwner() || !sameSlot()) return;
      const checking = uncertainImages.current.has(field);
      try {
        if (!checking) {
          uncertainImages.current.add(field);
          setUnconfirmed(Array.from(uncertainImages.current));
          await homeEditorRequest(signal, () => publishCmsAsset(id));
        }
        if (!await sameOwner()) return;
        const {data, error: readError} = await homeEditorRequest(signal, requestSignal =>
          supabase.from('wantiss_cms_assets').select('id,asset_key,status')
            .eq('id', id).eq('asset_key', key).abortSignal(requestSignal).maybeSingle());
        if (!await sameOwner()) return;
        if (readError || data?.id !== id || data.asset_key !== key) throw new Error('Image status unavailable.');
        if (checking && data.status === 'draft') {
          clearArtworkRecovery(field);
          setNotice('This image is still a private draft. You can publish it now.');
          return;
        }
        if (data.status !== 'published') throw new Error('Image publication was not confirmed.');
        setPending(current => { const next = {...current}; delete next[field]; return next; });
        clearArtworkRecovery(field);
        setNotice('Image published. Save and publish the page to make it live.');
      } catch {
        throw new Error('Image publication could not be confirmed. Check its status before trying again.');
      }
    });
  };

  const applyDefaultImage = (field: string) => {
    if (!mayEditArtwork('canEdit')) return;
    setDraft(current => ({...current, [field]: ''}));
    setNotice('');
    setPending(current => { const next = {...current}; delete next[field]; return next; });
    setPreviews(current => { const next = {...current}; delete next[field]; return next; });
    clearArtworkRecovery(field);
  };

  const save = async () => {
    if (!canEdit || busy || !gate.current.ready || gate.current.load || gate.current.mutation || catalogue.status !== 'ready' || !scopesValid || !channelsValid) return;
    const controller=new AbortController();gate.current.mutation=controller;
    setBusy('save'); setError(''); setNotice('');
    try {
      const saved=await homeEditorRequest(controller.signal,async signal=>{
        const id=await saveCmsVersion({key:HOME_CONTENT_KEY,locale:'en',payload:draft,status:'draft'},signal);
        if(signal.aborted)throw new Error('Save could not be confirmed. Reload.');
        const {data,error:queryError}=await supabase.from('wantiss_cms_content').select(COLUMNS).eq('id',id).abortSignal(signal).maybeSingle();
        if(queryError||!data||data.id!==id||data.content_key!==HOME_CONTENT_KEY||data.locale!=='en'||data.status!=='draft'||!Number.isSafeInteger(data.version)||data.version<1||!data.payload||Object.keys(draft).some(key=>data.payload[key]!==draft[key]))throw new Error('The save request completed, but the new draft could not be confirmed. Reload before trying again.');
        return data as CmsRow;
      });
      if(!gate.current.live||gate.current.mutation!==controller)return;
      const merged = mergeHomeCopy(saved.payload);
      setRow(saved); setDraft(merged); setBaseline(JSON.stringify(merged));
      setNotice('Home page saved as draft version ' + saved.version + '. The live app is unchanged.');
    } catch (e) { if(gate.current.live&&gate.current.mutation===controller){gate.current.ready=false;setReady(false);setError(e instanceof Error ? e.message : 'Home page draft could not be saved.');} }
    finally { if(gate.current.mutation===controller){gate.current.mutation=undefined;if(gate.current.live)setBusy('');} }
  };

  const publish = async () => {
    if (!row || row.status !== 'draft' || !canPublish || busy || !gate.current.ready || gate.current.load || gate.current.mutation || dirty || pendingFields.length || missing.length || catalogue.status !== 'ready' || !scopesValid || !channelsValid || !targetedCopyReady) return;
    const controller=new AbortController();gate.current.mutation=controller;
    setBusy('publish'); setError(''); setNotice('');
    try {
      await homeEditorRequest(controller.signal,signal=>publishCmsVersion(row.id,signal));
      if(!gate.current.live||gate.current.mutation!==controller)return;
      // Read back what the customer app will receive and compare it with this draft.
      let message = 'Home page published as version ' + row.version + '.';
      try {
        const remote = await homeEditorRequest(controller.signal,signal=>fetchPublishedWantissContent('en',signal));
        const { content, found } = buildHomeContent(remote.content as any, remote.assets);
        const expected = mergeHomeCopy(row.payload);
        const publishedHome=remote.content.find(item=>item.content_key===HOME_CONTENT_KEY&&item.version===row.version);
        const same = found && !!publishedHome && publishedHome.payload.channel_order===row.payload.channel_order && Object.keys(expected).every((key) => content.copy[key] === expected[key]);
        const missingImages = Object.keys(expected).filter((key) => key.endsWith('_asset_key') && expected[key] && !content.images[key]);
        if (same && !missingImages.length) message += ' Confirmed: the public endpoint serves this exact content. The app refreshes on Home entry, market change, foreground and its active refresh interval.';
        else if (!found) message += ' The public endpoint has not returned it yet. Press Reload in a minute to check.';
        else message += ' Warning: the public endpoint does not match this draft' + (missingImages.length ? ' (images not served: ' + missingImages.join(', ') + ')' : '') + '. Press Reload in a minute and check again.';
      } catch { message += ' Could not read it back from the public endpoint; press Reload to check.'; }
      if(!gate.current.live||gate.current.mutation!==controller)return;
      await load();
      if(gate.current.live&&gate.current.mutation===controller)setNotice(message);
    } catch (e) { if(gate.current.live&&gate.current.mutation===controller){gate.current.ready=false;setReady(false);reloadCatalogue(value => value + 1);setError(e instanceof Error ? e.message : 'Home page could not be published.');} }
    finally { if(gate.current.mutation===controller){gate.current.mutation=undefined;if(gate.current.live)setBusy('');} }
  };

  const fieldStyle = { borderWidth: 1, borderColor: c.bd, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9, marginTop: 5, marginBottom: 9, color: c.ink, backgroundColor: c.card, fontSize: 12 } as const;
  const input = (field: Field) => (
    <View key={field.key} style={{ marginTop: 5 }}>
      <Txt size={10.5} mut>{field.label}</Txt>
      <TextInput value={String(draft[field.key] ?? '')} onChangeText={(value) => update(field.key, value)} editable={canEdit && ready && !loading && !busy} multiline={field.multiline} style={[fieldStyle, field.multiline ? { minHeight: 64, textAlignVertical: 'top' } : null]} />
    </View>
  );

  const imageControl = (key: string, title: string) => {
    const darkAsset = key.endsWith('_dark_asset_key');
    const preview = previews[key];
    return (
      <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 10 }}>
        {preview ? <Image source={{ uri: preview }} resizeMode="contain" style={{ width: 100, height: 64, borderRadius: 8, backgroundColor: darkAsset ? '#17131B' : '#FFFFFF' }} /> : <View style={{ width: 100, height: 64, borderRadius: 8, backgroundColor: c.inset, alignItems: 'center', justifyContent: 'center' }}><Txt size={10} mut>{draft[key] ? 'Preview unavailable' : darkAsset ? 'Automatic fallback' : 'Built-in image'}</Txt></View>}
        <View style={{ flex: 1, minWidth: 160, gap: 6 }}>
          <Txt size={11}>{title}</Txt>
          {darkAsset ? <Txt size={10} mut>Optional. Transparent 500 × 500 PNG recommended; existing built-in icons retain their temporary dark treatment.</Txt> : null}
          <OutlineBtn onPress={() => { void uploadImage(key, 'photos'); }} disabled={!canEdit || !ready || loading || !!busy}>{busy === key ? 'Uploading…' : 'Choose from Photos / Live Photos'}</OutlineBtn>
          <OutlineBtn onPress={() => { void uploadImage(key, 'files'); }} disabled={!canEdit || !ready || loading || !!busy}>Choose from Files</OutlineBtn>
          {pending[key] ? <OutlineBtn onPress={() => { void publishImage(key); }} disabled={!canPublish || !ready || loading || !!busy}>{busy === 'publish-' + key ? 'Checking image…' : unconfirmed.includes(key) ? 'Check image status' : 'Publish image'}</OutlineBtn> : null}
          {draft[key] ? <OutlineBtn onPress={() => applyDefaultImage(key)} disabled={!canEdit || !ready || loading || !!busy}>{darkAsset ? 'Use automatic fallback' : 'Use built-in image'}</OutlineBtn> : null}
        </View>
      </View>
    );
  };

  const targetBody = (config: TargetConfig) => (
    <View>
      {config.toggle ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, marginBottom: 4 }}>
        <Txt size={10.5} mut>{draft[config.toggle] === 'false' ? 'Hidden from customers' : 'Shown to customers'}</Txt>
        <OutlineBtn onPress={() => update(config.toggle!, draft[config.toggle!] === 'false' ? 'true' : 'false')} disabled={!canEdit || !ready || loading || !!busy}>{draft[config.toggle] === 'false' ? 'Show popup' : 'Hide popup'}</OutlineBtn>
      </View> : null}
      {config.fields.map(input)}
      {config.images.map((image) => imageControl(image.key, image.label))}
    </View>
  );

  const selectedConfig = selected ? targetConfig(selected) : null;
  // The phone only needs the images that exist; undefined means "use the built-in one".
  const phoneImages: Record<string, string> = {};
  Object.keys(previews).forEach((key) => { if (draft[key]) phoneImages[key] = previews[key]; });

  return (
    <View>
      <Txt size={11} mut style={{ marginBottom: 10 }}>Edit the Home screen text and images customers see after signing in.</Txt>
      {error ? <Card><Txt size={11} color={c.or}>{error}</Txt></Card> : null}
      {notice ? <Card><Txt size={11} color={c.ink}>{notice}</Txt></Card> : null}
      <Section title="Search activity">
        <OutlineBtn disabled={metricsStatus==='loading'} onPress={()=>{void loadMetrics();}}>
          {metricsStatus==='loading'?'Loading…':searchMetrics?'Refresh search activity':'View search activity'}
        </OutlineBtn>
        {metricsStatus==='error'?<Txt size={11} color={c.or}>Search activity is unavailable.</Txt>:null}
        {metricsStatus==='idle'&&searchMetrics?<View>
          <Txt size={11}>Searches in the last 7 days {searchMetrics.submitted??'· Low activity'}</Txt>
          <Txt size={11}>Searches with no matches {searchMetrics.emptyFirstPages??'· Insufficient aggregate data'}</Txt>
        </View>:null}
      </Section>

      <ShoppingGuideEditor canEdit={canEdit} canPublish={canPublish}/>
      <Section title="Home page" right={<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
        <OutlineBtn primary={manual} onPress={() => switchMode('Manual editor')}>Manual editor</OutlineBtn>
        <OutlineBtn primary={!manual} onPress={() => switchMode('Phone preview')}>Phone preview</OutlineBtn>
      </View>}>
        <Txt size={10} mut>{manual ? (canEdit ? 'Select an item on the phone or edit it below.' : 'View access only: editing is disabled.') : 'Preview of the Home screen with your draft.'}</Txt>
        {!manual ? <View style={{gap:5,marginTop:8}}><Txt size={10} mut>Preview shopping country (location is simulated; no customer preference write)</Txt><View style={{flexDirection:'row',flexWrap:'wrap',gap:5}}><OutlineBtn primary={!effectivePreview} onPress={()=>setPreviewMarket(undefined)}>No effective market</OutlineBtn>{markets.map(m=><OutlineBtn key={m.marketId} primary={effectivePreview===m.marketId} onPress={()=>setPreviewMarket(m.marketId)}>{m.displayName}</OutlineBtn>)}</View></View> : null}
        <View style={{gap:6,marginTop:8}}><Txt size={10} mut>Homepage states</Txt><View style={{flexDirection:'row',flexWrap:'wrap',gap:5}}><OutlineBtn primary={!previewState} onPress={()=>setPreviewState(undefined)}>Actual state</OutlineBtn>{HOME_VISUAL_STATES.map(state=><OutlineBtn key={state} primary={previewState===state} onPress={()=>setPreviewState(state)}>{state}</OutlineBtn>)}</View></View>
        <View style={{ alignItems: 'center', paddingVertical: 8 }}>
          <View style={{gap:5,marginBottom:8}}><Txt size={10} mut>Goodies shortcut simulation · select a state, then tap Goodies in interactive preview.</Txt><View style={{flexDirection:'row',flexWrap:'wrap',gap:5}}>{(['allowed','loading','unavailable','restricted','error'] as const).map(state=><OutlineBtn key={state} primary={goodiesShortcutPreview===state} onPress={()=>setGoodiesShortcutPreview(state)}>{state}</OutlineBtn>)}</View></View>
          <View style={{flexDirection:'row',gap:6,marginBottom:8,flexWrap:'wrap'}}><OutlineBtn primary={!darkCategoryPreview} onPress={()=>setDarkCategoryPreview(false)}>Light category preview</OutlineBtn><OutlineBtn primary={darkCategoryPreview} onPress={()=>setDarkCategoryPreview(true)}>Dark category preview</OutlineBtn></View>
          <PhoneFrame>
            <HomePagePreview darkCategoryPreview={darkCategoryPreview} goodiesShortcutPreview={goodiesShortcutPreview} previewState={previewState} onPreviewStateChange={setPreviewState} copy={draft} images={phoneImages} editMode={editOnPhone} previewMarketId={effectivePreview} onPreviewMarketChange={setPreviewMarket} selected={selected} onSelect={setSelected} />
          </PhoneFrame>
        </View>
      </Section>
      {editOnPhone && selectedConfig ? (
        <Section title={selectedConfig.title}>
          <View style={{ borderWidth: 2, borderStyle: 'dashed', borderColor: '#BF008E', borderRadius: 12, padding: 10 }}>
          {targetBody(selectedConfig)}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            <OutlineBtn onPress={() => setSelected(null)}>Done</OutlineBtn>
          </View>
          </View>
        </Section>
      ) : null}
      {manual ? SECTIONS.map((section) => (
        <Section key={section.title} title={section.title}>
          {section.ids.map((id) => {
            const config = targetConfig(id);
            if (!config) return null;
            return (
              <View key={id} style={{ marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: c.bd }}>
                <Txt size={11} weight={500}>{config.title}</Txt>
                {targetBody(config)}
              </View>
            );
          })}
        </Section>
      )) : null}
      <Section title="Homepage channel controls">
        <Txt size={10.5} mut>Global navigation presentation only. Changes affect the draft preview immediately; customers receive them only after publishing. Keep at least one channel enabled. When For you is hidden, the first enabled channel becomes the fallback. This does not grant access to any feature or commercial data.</Txt>
        <Txt size={10} mut>{loading?'Loading configuration…':!ready?'Configuration unavailable.':channelOrder?.length+' / 7 enabled'}</Txt>
        {[...(channelOrder??[]),...HOME_CHANNELS.map(item=>item.id).filter(id=>!channelOrder?.includes(id))].map(id=>{
          const item=HOME_CHANNELS.find(row=>row.id===id)!;
          const index=channelOrder?.indexOf(id)??-1,enabled=index>=0;
          const blocked=!canEdit||!ready||!!busy||loading||!channelsValid;
          return <View key={id} style={{paddingVertical:6,gap:5,borderTopWidth:0.5,borderTopColor:c.bd}}>
            <Txt size={11} weight={500}>{(enabled?String(index+1)+'. ':'')+draft[item.labelKey]+' · '+(enabled?'Enabled':'Disabled')}</Txt>
            <View style={{flexDirection:'row',flexWrap:'wrap',gap:5}}>
              <OutlineBtn disabled={blocked||(enabled&&channelOrder?.length===1)} onPress={()=>changeChannel(id,'toggle')}>{enabled?'Disable':'Enable'}</OutlineBtn>
              {enabled?<OutlineBtn disabled={blocked||index===0} onPress={()=>changeChannel(id,'up')}>Move up</OutlineBtn>:null}
              {enabled?<OutlineBtn disabled={blocked||index===(channelOrder?.length??0)-1} onPress={()=>changeChannel(id,'down')}>Move down</OutlineBtn>:null}
            </View>
          </View>;
        })}
        <OutlineBtn disabled={!canEdit||!ready||!!busy||loading} onPress={()=>update('channel_order',DEFAULT_CHANNEL_ORDER)}>Restore original channel order</OutlineBtn>
      </Section>
      <Section title="Shopping country · screen states">
        <Txt size={10.5} mut>Preview the actual selector with your draft copy. The live country list is available from the location pin in Phone preview. Persistence specimens use the actual selector and live catalogue without saving an account preference; Saving closes automatically after two seconds.</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <OutlineBtn onPress={() => setMarketState({status:'loading'})}>Loading</OutlineBtn>
          <OutlineBtn onPress={() => setMarketState({status:'ready',countries:[]})}>Empty list</OutlineBtn>
          <OutlineBtn onPress={() => setMarketState({status:'error'})}>Error</OutlineBtn>
          <OutlineBtn onPress={() => setMarketState({status:'unavailable'})}>Unavailable</OutlineBtn>
          <OutlineBtn onPress={() => setMarketPersistence('saving')}>Saving preference</OutlineBtn>
          <OutlineBtn onPress={() => setMarketPersistence('save-error')}>Save failure</OutlineBtn>
          <OutlineBtn onPress={() => setMarketPersistence('preference-error')}>Preference load failure</OutlineBtn>
          <OutlineBtn onPress={() => { setMarketState(null); switchMode('Phone preview'); }}>Live selection · tap pin</OutlineBtn>
        </View>
        {marketState ? <MarketCountrySelector visible copy={draft} data={marketState} onClose={() => setMarketState(null)} onConfirm={() => {}} /> : null}
        {marketPersistence ? <MarketPersistencePreview scenario={marketPersistence} copy={draft} onClose={() => setMarketPersistence(null)} /> : null}
      </Section>
      <Section title="Shopping-market content targeting">
        <Txt size={10.5} mut>Target public Home presentation only. Empty means hidden. Newly listed countries are not automatically eligible. This does not authorize listings, feature release, prices, discounts or fulfilment. The manual editor shows all draft slots; Phone preview shows only placements eligible for its selected market.</Txt>
        <OutlineBtn onPress={()=>reloadCatalogue(v=>v+1)} disabled={catalogue.status==='loading'||!!busy}>Reload listed countries</OutlineBtn>
        {catalogue.status!=='ready' ? <Txt size={10} color={c.or}>Catalogue unavailable or loading. Save and publish are disabled until targeting can be validated.</Txt> : null}
        {Object.keys(HOME_MARKET_GROUPS).map(group=>{
          const field=group+'_market_ids', ids=parseHomeMarketIds(draft[field]);
          return <View key={group} style={{marginTop:8,gap:5}}>
            <Txt size={11} weight={500}>{group==='teaser'?'Featured and flash cards':group==='banner'?'Voucher, banner and notices':'Promo popup'}</Txt>
            <View style={{flexDirection:'row',flexWrap:'wrap',gap:5}}>
              {markets.map(m=><OutlineBtn key={m.marketId} primary={ids.includes(m.marketId.toLowerCase())} disabled={!canEdit||!!busy} onPress={()=>{const id=m.marketId.toLowerCase();update(field,(ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]).join(','));}}>{m.displayName}</OutlineBtn>)}
              <OutlineBtn disabled={!canEdit||!!busy} onPress={()=>update(field,'')}>Clear targeting</OutlineBtn>
            </View>
            {ids.some(id=>!allowedMarketIds.has(id)) ? <Txt size={10} color={c.or}>A previously targeted market is not listed. Clear or update targeting before publication.</Txt> : null}
            <Txt size={10} mut>{ids.length} targeted · {effectivePreview && homeMarketEligibility(draft,effectivePreview)[group as keyof typeof HOME_MARKET_GROUPS]?'visible in selected preview':'not visible in selected preview'}</Txt>
          </View>;
        })}
      </Section>
      <FeatureEntryRegistryPanel />
      <ShoppingMarketManager canPublish={canPublish} onCatalogueChanged={()=>reloadCatalogue(v=>v+1)} />
      <Section title="Draft and publishing">
        <Txt size={10.5} mut>{loading ? 'Loading current CMS version…' : !ready ? 'Content unavailable. Reload.' : row ? 'Current version: ' + row.version + ' · ' + row.status : 'Nothing published yet: the app uses its built-in Home. Saving creates the first draft.'}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          <OutlineBtn onPress={() => { if(!gate.current.mutation)void load(); }} disabled={loading || !!busy}>Reload</OutlineBtn>
          <OutlineBtn primary onPress={() => { void save(); }} disabled={!canEdit || !ready || !!busy || loading || catalogue.status !== 'ready' || !scopesValid || !channelsValid || (!dirty && !!row)}>{busy === 'save' ? 'Saving…' : 'Save private draft'}</OutlineBtn>
          <OutlineBtn onPress={() => { void publish(); }} disabled={!row || row.status !== 'draft' || !canPublish || !ready || !!busy || loading || dirty || pendingFields.length > 0 || missing.length > 0 || catalogue.status !== 'ready' || !scopesValid || !channelsValid || !targetedCopyReady}>{busy === 'publish' ? 'Publishing…' : 'Publish page'}</OutlineBtn>
        </View>
        {!targetedCopyReady ? <Txt size={10} color={c.or}>Replace the sample promotional amounts, captions and messages before publishing targeted placements. Untargeted placements stay hidden.</Txt> : null}
        {dirty ? <Txt size={10} color={c.or} style={{ marginTop: 7 }}>You have unsaved edits. Save a draft before publishing.</Txt> : null}
        {missing.length ? <Txt size={10} color={c.or}>Replace unavailable artwork or restore the fallback before publishing the page.</Txt> : null}
        {pendingFields.length ? <Txt size={10} color={c.or} style={{ marginTop: 7 }}>Publish the uploaded image{pendingFields.length > 1 ? 's' : ''} before publishing the page.</Txt> : null}
      </Section>
    </View>
  );
}
