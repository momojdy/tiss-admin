import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Modal, TextInput, View} from 'react-native';
import {supabase} from '../../lib/supabase';
import {publishCmsVersion, saveCmsVersion} from '../../lib/adminBackend';
import {hasServerPermission, session} from '../../state/access';
import {useDb} from '../../state/db';
import {Section} from '../../ui/Card';
import {OutlineBtn, SelectMenu} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';
import {useTheme} from '../../theme/ThemeContext';
import {CollapsibleColorField} from './CollapsibleColorField';
import {PromoColorPicker} from './PromoColorPicker';
import {
  DEFAULT_PALETTE, FEATURE_PALETTE_KEY, FEATURE_PALETTE_LOCALE, additionalOriginColors, colorFields,
  compositeHex, contrastInk, contrastRatio, decodePublishedPalette, features, indicator, originColors,
  type ColorField, type Feature, type Mode, type Palette, type PaletteDocument, type PublishedPalette,
} from '../../featurePalette/featurePalette/contract';
import {defaultMenu} from '../../featurePalette/featurePalette/menuDefaults';
import {PaletteQuickMenu} from '../../featurePalette/featurePalette/PaletteQuickMenu';
import {GoodiesQuickMenuSurface} from '../../goodiesConsumer/components/GoodiesQuickMenuSurface';
import KonsolissQuickMenuView from './konsolissPreview/KonsolissQuickMenuView';
import {UnreadDot, useReducedMotion} from '../../featurePalette/featurePalette/UnreadDot';

const choices = Object.entries(features) as [Feature, string][];
const modeChoices = ['Light', 'Dark'] as const;
const versionFields = 'id,version,payload';
const pageSize = 10;
const labels: Record<ColorField, string> = {
  primary:'Primary', secondary:'Secondary', accent:'Accent', messageIndicator:'Message indicator',
  notificationIndicator:'Notification indicator', unreadMessageDot:'Unread message dot',
  unreadNotificationDot:'Unread notification dot', menuBackground:'Quick Menu background',
  menuIcon:'Quick Menu icons', menuText:'Quick Menu text', selectedIndicator:'Selected indicator',
  unselectedIndicator:'Unselected indicator',
};

type Version = PublishedPalette & {id: string};

function samePalette(a: PaletteDocument, b: PaletteDocument) {
  return a.baseVersion === b.baseVersion && choices.every(([feature]) => (['light', 'dark'] as const).every(mode => {
    const first = a.features[feature]?.[mode];
    const second = b.features[feature]?.[mode];
    return first?.menuOpacity === second?.menuOpacity && colorFields.every(field => first?.[field] === second?.[field]);
  }));
}

function parseVersion(row: {id: string; version: number; payload: unknown}): Version {
  const parsed = decodePublishedPalette(row);
  if (!parsed) throw new Error('A stored feature palette could not be validated.');
  return {...parsed, id: row.id};
}

function paletteQuery() {
  return supabase.from('wantiss_cms_content').select(versionFields)
    .eq('content_key', FEATURE_PALETTE_KEY).eq('locale', FEATURE_PALETTE_LOCALE);
}

async function loadHistory(before?: number) {
  let query = paletteQuery().eq('status', 'archived').not('published_at', 'is', null)
    .order('version', {ascending:false}).limit(pageSize);
  if (before !== undefined) query = query.lt('version', before);
  const {data, error} = await query;
  if (error) throw new Error(error.message);
  return data.map(parseVersion);
}

export function FeaturePaletteEditor() {
  useDb();
  const owner = session.userId;
  const canView = hasServerPermission('content.manage', 'view');
  if (!owner || !canView) return <Section title="Feature Color Palette"><Txt size={12}>Content viewing access is required.</Txt></Section>;
  return <PaletteWorkspace key={owner} owner={owner} canEdit={hasServerPermission('content.manage','edit')}
    canPublish={hasServerPermission('content.publish','manage')}/>;
}

export function PaletteWorkspace({owner, canEdit, canPublish}: {
  owner: string;
  canEdit: boolean;
  canPublish: boolean;
}) {
  const [published,setPublished] = useState<PublishedPalette>(DEFAULT_PALETTE);
  const [draft,setDraft] = useState<Version|null>(null);
  const [working,setWorking] = useState<PaletteDocument>(DEFAULT_PALETTE.payload);
  const [history,setHistory] = useState<Version[]>([]);
  const [hasMore,setHasMore] = useState(false);
  const [feature,setFeature] = useState<Feature>('goodies');
  const [mode,setMode] = useState<Mode>('light');
  const [showPublished,setShowPublished] = useState(false);
  const [loaded,setLoaded] = useState(false);
  const [busy,setBusy] = useState(false);
  const [dirty,setDirty] = useState(false);
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  const [needsReload,setNeedsReload] = useState(false);
  const [draftChanged,setDraftChanged] = useState(false);
  const [opacity,setOpacity] = useState<string|null>(null);
  const [invalidHex,setInvalidHex] = useState<Set<ColorField>>(() => new Set());
  const [menu,setMenu] = useState(false);
  const request = useRef(false);
  const active = useRef(false);
  const recoveryRequired = useRef(false);
  const {c} = useTheme();
  const reducedMotion = useReducedMotion();

  const isCurrent = useCallback(() => active.current && owner === session.userId
    && hasServerPermission('content.manage', 'view'), [owner]);

  const reload = useCallback(async ({publication, preserve}: {
    publication?:Version; preserve?:{payload:PaletteDocument; previousDraftId?:string};
  } = {}) => {
    const [live, saved, past] = await Promise.all([
      paletteQuery().eq('status','published').maybeSingle(),
      paletteQuery().eq('status','draft').eq('created_by',owner).order('version',{ascending:false}).limit(1).maybeSingle(),
      loadHistory(),
    ]);
    if (!isCurrent()) return;
    if (live.error || saved.error) throw new Error('Palette data is unavailable.');
    const nextPublished = live.data ? parseVersion(live.data) : DEFAULT_PALETTE;
    if (publication && nextPublished.version < publication.version) throw new Error('Publication is not confirmed.');
    const stored = saved.data ? parseVersion(saved.data) : null;
    const nextDraft = stored && stored.version > nextPublished.version && !publication ? stored : null;
    const unsaved = preserve && (!nextDraft || !samePalette(nextDraft.payload, preserve.payload)) ? preserve.payload : null;
    setPublished(nextPublished);
    setDraft(nextDraft);
    setWorking(unsaved ?? nextDraft?.payload ?? {...nextPublished.payload, baseVersion: nextPublished.version});
    setHistory(past);
    setHasMore(past.length === pageSize);
    setDirty(Boolean(unsaved));
    setDraftChanged(Boolean(unsaved && nextDraft && nextDraft.id !== preserve?.previousDraftId));
    setOpacity(null);
    setInvalidHex(new Set());
    recoveryRequired.current = false;
    setNeedsReload(false);
    setLoaded(true);
    return nextPublished.version;
  }, [isCurrent, owner]);

  const run = useCallback(async (operation: () => Promise<unknown>, failure = 'The palette could not be loaded.') => {
    if (!isCurrent() || request.current) return;
    request.current = true;
    setError('');
    setMessage('');
    setBusy(true);
    try { await operation(); }
    catch { if (isCurrent()) setError(failure); }
    finally { request.current = false; if (isCurrent()) setBusy(false); }
  }, [isCurrent]);

  useEffect(() => {
    active.current = true;
    void run(reload);
    return () => { active.current = false; };
  }, [run,reload]);

  const current = (showPublished ? published.payload : working).features[feature]?.[mode] ?? {};
  const defaults = defaultMenu(feature,mode);
  const origin = originColors[feature] ?? additionalOriginColors[feature] ?? '#BF008E';
  const indicatorDefaults: Record<ColorField, string> = {
    ...defaults, primary:origin, secondary:mode==='dark'?'#A9A0A9':'#827783',
    accent:defaults.accent, messageIndicator:origin, notificationIndicator:origin,
    unreadMessageDot:feature==='stayz'?'#D92D36':origin,
    unreadNotificationDot:feature==='stayz'?'#D92D36':feature==='glowz'?(mode==='dark'?'#D79A9B':'#C98283'):origin,
    selectedIndicator:feature==='stayz'?'#D92D36':defaults.menuIcon,
    unselectedIndicator:mode==='dark'?'#A9A0A9':'#827783',
  };
  const color = (field: ColorField) => current[field] ??
    (field.includes('Indicator') || field.startsWith('unread') ? indicator(current,field,indicatorDefaults[field]) : indicatorDefaults[field]);
  const disabled = busy || !loaded || !canEdit || showPublished || needsReload || draftChanged;
  const opacityValid = opacity === null || (/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(opacity) && Number(opacity) <= 1);
  const inputsValid = opacityValid && invalidHex.size === 0;
  const baseMatches = working.baseVersion === published.version;

  const edit = <K extends keyof Palette>(field: K, value: Palette[K]) => {
    setWorking(previous => {
      const selected = previous.features[feature] ?? {};
      const next = {...selected[mode], [field]: value};
      if (value === undefined) delete next[field];
      return {...previous, features: {...previous.features, [feature]: {...selected, [mode]:next}}};
    });
    setDirty(true);
  };
  const restore = (source?: PaletteDocument) => {
    const next = {...working.features};
    const historical = source?.features[feature];
    if (historical) next[feature] = historical;
    else delete next[feature];
    setWorking({...working, features:next});
    setOpacity(null);
    setInvalidHex(new Set());
    setDirty(true);
    setShowPublished(false);
    setMessage('Restored in the editor. Save a private draft, then publish to apply.');
  };
  const canSaveNow = () => isCurrent() && !disabled && !recoveryRequired.current && inputsValid && baseMatches
    && hasServerPermission('content.manage', 'edit');

  const write = (operation: () => Promise<void>, failure: string) => run(async () => {
    try { await operation(); }
    catch (cause) {
      if (isCurrent()) {
        recoveryRequired.current = true;
        setNeedsReload(true);
      }
      throw cause;
    }
  }, failure);

  const save = () => {
    if (!canSaveNow() || !dirty) return;
    return write(async () => {
      const id = await saveCmsVersion({key:FEATURE_PALETTE_KEY, locale:FEATURE_PALETTE_LOCALE, payload:working});
      if (!isCurrent()) return;
      const {data,error:lookupError} = await paletteQuery().eq('id',id).single();
      if (!isCurrent()) return;
      if (lookupError || !data || data.id !== id) throw new Error('Draft data is unavailable.');
      const saved = parseVersion(data);
      if (!samePalette(saved.payload, working)) throw new Error('The stored draft does not match this edit.');
      setDraft(saved);
      setDirty(false);
      setMessage('Private draft saved.');
    }, 'Draft save could not be confirmed. Reload palettes before saving again.');
  };

  const publish = () => {
    if (!draft || dirty || !canSaveNow() || !canPublish || !hasServerPermission('content.publish','manage')) return;
    return write(async () => {
      await publishCmsVersion(draft.id);
      if (!isCurrent()) return;
      const version = await reload({publication:draft});
      if (version === undefined || !isCurrent()) return;
      setMessage(version === draft.version ? 'Feature palette published.' : 'A newer palette is now published.');
    }, 'Publication could not be confirmed. Reload palettes before publishing again.');
  };

  const publishDisabled = disabled || !canPublish || !draft || dirty || !baseMatches || !inputsValid;
  const surface = mode === 'dark' ? '#18141B' : '#FFFFFF';
  const previewInk = mode === 'dark' ? '#FFFFFF' : '#302631';
  const badgeColor = color('messageIndicator');
  const notificationColor = color('notificationIndicator');
  const previewInbox = {messages:1,notifications:1,messageColor:badgeColor,notificationColor,status:'ready' as const,retry:()=>{}};
  const closeMenu = () => setMenu(false);
  const menuSurface = compositeHex(color('menuBackground'),compositeHex('#0C0819',surface,.45),current.menuOpacity??defaults.menuOpacity);
  const textContrast = contrastRatio(color('menuText'),menuSurface);
  const iconContrast = contrastRatio(color('menuIcon'),menuSurface);

  return (
    <View>
      <Section title="Feature Color Palette">
        <Txt size={12} mut accessibilityLiveRegion="polite">{loaded ? (published.version ? 'Published version '+published.version : 'The app uses the original palette defaults.') : 'Loading feature palette…'}</Txt>
        {error ? <Txt size={12} color={c.or} accessibilityRole="alert">{error}</Txt> : null}
        {message ? <Txt size={12} accessibilityLiveRegion="polite">{message}</Txt> : null}
        {!loaded || error || needsReload ? <OutlineBtn disabled={busy} onPress={()=>{void run(()=>reload({
          preserve:dirty?{payload:working,previousDraftId:draftChanged?undefined:draft?.id}:undefined,
        }));}}>Reload palettes</OutlineBtn> : null}
        {loaded && <>
          <SelectMenu label="Feature" options={choices.map(([, label])=>label)} value={features[feature]} onChange={label=>{
            const next=choices.find(([, name])=>name===label);
            if (next && !busy) {setFeature(next[0]);setOpacity(null);}
          }}/>
          <SelectMenu label="Appearance" options={modeChoices} value={mode==='light'?'Light':'Dark'} onChange={next=>{
            if (!busy) {setMode(next==='Light'?'light':'dark');setOpacity(null);}
          }}/>
          <OutlineBtn disabled={busy} onPress={()=>{setShowPublished(!showPublished);setOpacity(null);}}>
            {showPublished?'Return to editor':'View published palette'}
          </OutlineBtn>
        </>}
      </Section>
      {loaded && <>
        <Section title={showPublished?'Published colors':draft?'Private draft':'Palette editor'}>
          {colorFields.map(field=><CollapsibleColorField key={feature+mode+field+showPublished} label={labels[field]} value={color(field)} themeAware>
            <PromoColorPicker value={color(field)} disabled={disabled} onChange={value=>edit(field,value)} onHexValidityChange={valid=>setInvalidHex(previous=>{
              const next=new Set(previous);
              if(valid)next.delete(field);else next.add(field);
              return next.size===previous.size?previous:next;
            })}/>
            <OutlineBtn disabled={disabled || current[field]===undefined} onPress={()=>{edit(field,undefined);setInvalidHex(previous=>{const next=new Set(previous);next.delete(field);return next;});}}>Use original {labels[field].toLowerCase()}</OutlineBtn>
          </CollapsibleColorField>)}
          <Txt size={12}>Quick Menu opacity (0–1)</Txt>
          <TextInput accessibilityLabel="Quick Menu opacity" keyboardType="decimal-pad" editable={!disabled}
            value={opacity ?? String(current.menuOpacity ?? defaults.menuOpacity)}
            onChangeText={text=>{
              setOpacity(text);
              if (/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) && Number(text)<=1) edit('menuOpacity',Number(text));
            }} style={{backgroundColor:c.inset,color:c.ink,borderColor:c.bd,borderWidth:1,borderRadius:10,padding:10}}/>
          {!opacityValid ? <Txt size={11} color={c.or}>Enter a number from 0 to 1.</Txt> : null}
          <OutlineBtn disabled={disabled || current.menuOpacity===undefined} onPress={()=>{setOpacity(null);edit('menuOpacity',undefined);}}>Use original opacity</OutlineBtn>
        </Section>
        <Section title="Preview">
          {feature==='konsoliss'?<View style={{gap:5}}><Txt size={11} color={previewInk}>Warehouse page stripe · notification indicator</Txt><View style={{height:20,backgroundColor:notificationColor,borderRadius:2}}/></View>:null}
          <View style={{backgroundColor:surface,padding:16,gap:12,borderRadius:10}}>
            <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
              <View style={{width:25,height:20,borderRadius:10,backgroundColor:badgeColor,alignItems:'center',justifyContent:'center'}}>
                <Txt size={11} color={contrastInk(badgeColor)} weight={600}>1</Txt>
              </View>
              <UnreadDot label="Unread message" color={color('unreadMessageDot')} style={{width:8,height:8,borderRadius:4}} blink/>
              <Txt size={12} color={previewInk}>Message indicators</Txt>
            </View>
            <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
              <View style={{width:25,height:20,borderRadius:10,backgroundColor:notificationColor,alignItems:'center',justifyContent:'center'}}>
                <Txt size={11} color={contrastInk(notificationColor)} weight={600}>1</Txt>
              </View>
              <UnreadDot label="Unread notification" color={color('unreadNotificationDot')} style={{width:8,height:8,borderRadius:4}} blink/>
              <Txt size={12} color={previewInk}>Notification indicators</Txt>
            </View>
            <OutlineBtn onPress={()=>setMenu(true)}>Open Quick Menu preview</OutlineBtn>
          </View>
          {(textContrast < 4.5 || iconContrast < 3) && <Txt size={11} color={c.or} style={{marginTop:8}}>
            On the preview background, menu text measures {textContrast.toFixed(1)}:1 and icons measure {iconContrast.toFixed(1)}:1.
            Aim for at least 4.5:1 for text and 3:1 for icons.
          </Txt>}
          {feature==='goodies' || feature==='konsoliss' ? <Modal visible={menu} transparent animationType={reducedMotion?'none':'slide'} onRequestClose={closeMenu}>
            {feature==='goodies' ? <GoodiesQuickMenuSurface close={closeMenu} onAction={closeMenu} dark={mode==='dark'}
              palette={current} inbox={previewInbox} label={(_key,fallback)=>fallback}/> :
              <KonsolissQuickMenuView visible={menu} close={closeMenu} onAction={closeMenu} dark={mode==='dark'}
                palette={current} inbox={previewInbox}/>}
          </Modal> : <PaletteQuickMenu visible={menu} close={closeMenu} onAction={closeMenu} dark={mode==='dark'}
            reducedMotion={reducedMotion} testPrefix="palette-preview" palette={{...current,accent:current.accent??defaults.accent}}
            p={{paper:menuDefaultBackground(defaults),teal:defaults.menuIcon,ink:defaults.menuText,plaque:surface,
              muted:defaults.menuText,line:mode==='dark'?'#3C4A47':'#D2CCC1'}}
            inbox={previewInbox}/>}
        </Section>
        {!showPublished && canEdit && <Section title="Draft and publication">
          {!!invalidHex.size && <Txt size={12} color={c.or}>Correct the HEX value before saving.</Txt>}
          {!baseMatches && <Txt size={12} color={c.or}>This draft is based on an older publication. Start from the current published palette before saving.</Txt>}
          {draftChanged && draft ? <>
            <Txt size={12} color={c.or}>A different draft is saved. Load it or start from the published palette before saving.</Txt>
            <OutlineBtn disabled={busy || needsReload} onPress={()=>{
              setWorking(draft.payload);setDirty(false);setDraftChanged(false);setOpacity(null);setInvalidHex(new Set());
            }}>Load saved draft</OutlineBtn>
          </> : null}
          {canEdit && <OutlineBtn disabled={busy || needsReload} onPress={()=>{
            setWorking({...published.payload,baseVersion:published.version});setDraft(null);setDirty(false);setDraftChanged(false);setOpacity(null);setInvalidHex(new Set());
          }}>Start from published</OutlineBtn>}
          <OutlineBtn disabled={disabled || !baseMatches} onPress={()=>restore()}>Restore original defaults for {features[feature]}</OutlineBtn>
          <OutlineBtn primary disabled={disabled || !dirty || !inputsValid || !baseMatches} onPress={()=>{void save();}}>Save private draft</OutlineBtn>
          {canPublish && <OutlineBtn disabled={publishDisabled} onPress={()=>{void publish();}}>Publish saved draft</OutlineBtn>}
        </Section>}
        <Section title="Publication history">
          {!!published.version && <Txt size={12}>Version {published.version} · Published</Txt>}
          {history.map(version=><View key={version.id} style={{flexDirection:'row',gap:8,alignItems:'center',flexWrap:'wrap',marginTop:6}}>
            <Txt size={12}>Version {version.version}</Txt>
            {!showPublished && canEdit && <OutlineBtn disabled={disabled} onPress={()=>restore(version.payload)}>Restore {features[feature]} to v{version.version}</OutlineBtn>}
          </View>)}
          {history.length===0 && !published.version && <Txt size={12} mut>No administrative publications yet.</Txt>}
          {hasMore && <OutlineBtn disabled={busy} onPress={()=>{void run(async ()=>{
            const page=await loadHistory(history.at(-1)?.version);
            if (isCurrent()) {setHistory([...history,...page]);setHasMore(page.length===pageSize);}
          }, 'Earlier palette versions could not be loaded.');}}>Load earlier versions</OutlineBtn>}
        </Section>
      </>}
    </View>
  );
}

function menuDefaultBackground(defaults: ReturnType<typeof defaultMenu>) {
  const rgb=[1,3,5].map(i=>parseInt(defaults.menuBackground.slice(i,i+2),16)).join(',');
  return defaults.menuOpacity===1?defaults.menuBackground:'rgba('+rgb+','+defaults.menuOpacity+')';
}
