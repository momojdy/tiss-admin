import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Alert,Image,PanResponder,Platform,Pressable,ScrollView,TextInput,View} from 'react-native';
import {useTheme} from '../../theme/ThemeContext';
import {Card,Section} from '../../ui/Card';
import {Txt} from '../../ui/Txt';
import {OutlineBtn} from '../../ui/Controls';
import {useForm} from '../../ui/FormSheet';
import {AppIcon} from '../../ui/AppIcon';
import {hasServerPermission,session} from '../../state/access';
import {useDb} from '../../state/db';
import {initialStickerCatalogue,moveStickerItem,parseStickerCatalogue,visibleStickerPacks,type StickerCatalogue,type StickerPack,type StickerItem} from '../../lib/stickerCatalogue';
import {loadStickerStudio,pickStickerFiles,publishStickerDraft,saveStickerDraft,stickerPreviewUri,type StickerAsset,type StickerVersion} from '../../lib/stickerStudio';

function Artwork({asset,label,size}:{asset?:StickerAsset;label:string;size:number}){
 const {c}=useTheme();const [uri,setUri]=useState(''),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true;setUri('');setFailed(false);if(asset)void stickerPreviewUri(asset).then(u=>{if(active)setUri(u);}).catch(()=>{if(active)setFailed(true);});return()=>{active=false;};},[asset?.id,asset?.status,retry]);
 return failed||!asset?<Pressable accessibilityLabel={'Retry '+label} onPress={()=>setRetry(r=>r+1)} style={{width:size,height:size,justifyContent:'center',alignItems:'center'}}><Txt size={10} mut>Unavailable</Txt></Pressable>:uri?<Image source={{uri}} accessibilityLabel={label} resizeMode="contain" style={{width:size,height:size}} onError={()=>setFailed(true)}/>:<View style={{width:size,height:size,justifyContent:'center'}}><ActivityIndicator size="small" color={c.gr}/></View>;
}
function DragHandle({disabled,step,columns,index,count,onMove}:{disabled:boolean;step:number;columns:number;index:number;count:number;onMove:(to:number)=>void}){
 const {c}=useTheme();const latest=useRef({disabled,step,columns,index,count,onMove});latest.current={disabled,step,columns,index,count,onMove};
 const pan=useRef(PanResponder.create({
  onStartShouldSetPanResponder:()=>!latest.current.disabled,
  onMoveShouldSetPanResponder:()=>!latest.current.disabled,
  onPanResponderTerminationRequest:()=>true,
  onPanResponderRelease:(_,g)=>{const p=latest.current;if(p.disabled||!p.step)return;const delta=Math.round(g.dx/p.step)+Math.round(g.dy/(p.step+22))*p.columns;if(delta)p.onMove(Math.max(0,Math.min(p.count-1,p.index+delta)));},
 })).current;
 return <View {...pan.panHandlers} accessibilityLabel="Drag to rearrange sticker" style={{height:22,alignItems:'center',justifyContent:'center',opacity:disabled?.4:1}}><Txt color={c.mut} size={13}>⠿</Txt></View>;
}
export function StickerStudio() {
 useDb();
 const owner = session.userId;
 if (!owner || !hasServerPermission('content.manage', 'view')) {
  return <Section title="Stickers & Emojis"><Txt size={12}>Content viewing access is required.</Txt></Section>;
 }
 return <StickerWorkspace key={owner} owner={owner} />;
}

function StickerWorkspace({owner}: {owner: string}){
 const {c}=useTheme();
 const form=useForm();
 const [catalogue,setCatalogue]=useState<StickerCatalogue>(initialStickerCatalogue),[assets,setAssets]=useState<StickerAsset[]>([]),[versions,setVersions]=useState<StickerVersion[]>([]);
 const [packId,setPackId]=useState('ti-wi'),[selectedId,setSelectedId]=useState(''),[newPack,setNewPack]=useState(''),[baseVersion,setBaseVersion]=useState(0),[publishedVersion,setPublishedVersion]=useState(0),[draftId,setDraftId]=useState<string|null>(null);
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[dirty,setDirty]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[issues,setIssues]=useState<string[]>([]),[gridWidth,setGridWidth]=useState(300),[preview,setPreview]=useState(false);
 const [requiresReload, setRequiresReload] = useState(false);
 const lock = useRef(false);
 const loadSeq = useRef(0);
 const mounted = useRef(false);
 const unconfirmed = useRef(false);

 const isCurrent = useCallback(() => mounted.current && session.userId === owner
   && hasServerPermission('content.manage', 'view'), [owner]);
 const canEditNow = () => isCurrent() && hasServerPermission('content.manage', 'edit');
 const canUploadNow = () => canEditNow() && hasServerPermission('content.assets', 'edit');
 const canPublishNow = () => canEditNow() && hasServerPermission('content.publish', 'manage')
   && hasServerPermission('content.assets', 'manage');
 const canEdit = hasServerPermission('content.manage', 'edit');
 const canUpload = hasServerPermission('content.assets', 'edit');
 const canPublish = hasServerPermission('content.publish', 'manage') && hasServerPermission('content.assets', 'manage');

 const reload = useCallback(async (publicationId?: string) => {
  if (!isCurrent()) return false;
  const seq = ++loadSeq.current;
  const current = () => isCurrent() && seq === loadSeq.current;
  setLoading(true);
  setError('');
  try {
   const data = await loadStickerStudio();
   if (!current()) return false;
   if (publicationId && !data.versions.some(v => v.id === publicationId && v.status === 'published'
     && v.version === data.publishedVersion)) {
    throw new Error('Publication not confirmed.');
   }
   setCatalogue(data.catalogue);
   setAssets(data.assets);
   setVersions(data.versions);
   setBaseVersion(data.baseVersion);
   setPublishedVersion(data.publishedVersion);
   setDraftId(data.draftId);
   setPackId(id => data.catalogue.packs.some(p => p.id === id) ? id : data.catalogue.packs[0]?.id || '');
   setSelectedId('');
   setDirty(false);
   unconfirmed.current = false;
   setRequiresReload(false);
   return true;
  } finally {
   if (current()) setLoading(false);
  }
 }, [isCurrent]);
 const refresh = useCallback(() => {
  if (lock.current || !isCurrent()) return;
  setNotice('');
  setIssues([]);
  void reload().catch(() => { if (isCurrent()) setError('Could not load stickers. Try reloading.'); });
 }, [isCurrent, reload]);
 useEffect(() => {
  mounted.current = true;
  refresh();
  return () => { mounted.current = false; loadSeq.current++; };
 }, [refresh]);

 const pack=catalogue.packs.find(p=>p.id===packId),index=catalogue.packs.findIndex(p=>p.id===packId),item=pack?.items.find(i=>i.id===selectedId),itemIndex=pack?.items.findIndex(i=>i.id===selectedId)??-1;
 const editable = canEdit && !busy && !loading && !error && !preview && !requiresReload;
 const readyToWrite = () => editable && !unconfirmed.current && baseVersion === publishedVersion && canEditNow();
 const change=(next:StickerCatalogue)=>{if(!editable||!canEditNow())return;setCatalogue(next);setDirty(true);setNotice('');};
 const patch=(p:StickerPack)=>change({...catalogue,packs:catalogue.packs.map(x=>x.id===p.id?p:x)});
 const updateItems=(items:StickerItem[])=>{if(!pack)return;const iconKey=items.some(i=>i.assetKey===pack.iconKey&&!i.hidden)?pack.iconKey:undefined;patch({...pack,items,iconKey});};
 const move=(from:number,to:number)=>{if(pack)updateItems(moveStickerItem(pack.items,from,to));};

 const run = async (task: () => Promise<void>, failure: string) => {
  if (lock.current || !readyToWrite()) return;
  lock.current = true;
  setBusy(true);
  setNotice('');
  setIssues([]);
  try {
   await task();
  } catch {
   if (isCurrent()) {
    unconfirmed.current = true;
    setRequiresReload(true);
    setNotice('');
    setIssues([failure]);
   }
  } finally {
   lock.current = false;
   if (isCurrent()) setBusy(false);
  }
 };

 const save = async (value: StickerCatalogue) => {
  if (!canEditNow()) return;
  try {
   parseStickerCatalogue(value);
  } catch {
   setIssues(['Complete the collection and sticker labels before saving.']);
   return;
  }
  const id = await saveStickerDraft(value, baseVersion);
  if (!isCurrent()) return;
  setDraftId(id);
  setDirty(false);
  return id;
 };
 const saveDraft = () => void run(async () => {
  if (await save(catalogue)) setNotice('Private draft saved.');
 }, 'The sticker draft could not be confirmed. Reload before saving again.');

 const upload = () => void run(async () => {
  if (!pack || !canUploadNow()) return;
  const result = await pickStickerFiles(pack.id, pack.items, message => {
   if (canUploadNow()) setNotice(message);
  }, {owner, isCurrent: canUploadNow});
  if (!result || !canUploadNow()) return;
  setIssues(result.issues);
  if (!result.items.length) {
   setNotice('No new stickers imported.');
   return;
  }
  const next = {...catalogue, packs: catalogue.packs.map(p => p.id === pack.id
   ? {...p, items: [...p.items, ...result.items]} : p)};
  setCatalogue(next);
  setDirty(true);
  if (!await save(next)) return;
  const data = await loadStickerStudio();
  if (!isCurrent()) return;
  setAssets(data.assets);
  setVersions(data.versions);
  setNotice(result.items.length + ' stickers added to ' + pack.label + ' as a private draft.');
 }, 'The sticker import could not be confirmed. Reload before uploading again.');

 const confirm = (title: string, message: string, label: string, action: () => void | Promise<void>, destructive = false) => {
  if (Platform.OS === 'web') {
   form({title, sub: message, fields: [], buttons: [{label, key: 'confirm', primary: true}], onSubmit: action});
   return;
  }
  Alert.alert(title, message, [
   {text: 'Cancel', style: 'cancel'},
   {text: label, style: destructive ? 'destructive' : 'default', onPress: () => void action()},
  ]);
 };
 const publish = () => {
  if (!readyToWrite() || !canPublishNow()) return;
  const revision = loadSeq.current;
  confirm('Publish sticker collections?', 'Your draft will replace the current picker. Removed artwork stays available in previous messages.', 'Publish',
   () => run(async () => {
    if (revision !== loadSeq.current || !canPublishNow()) return;
    const id = dirty || !draftId ? await save(catalogue) : draftId;
    if (!id || !canPublishNow()) return;
    await publishStickerDraft(id, baseVersion);
    if (await reload(id)) setNotice('Sticker collections published.');
   }, 'Sticker publication could not be confirmed. Reload before publishing again.'));
 };
 const addPack=()=>{const label=newPack.trim(),id=label.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,64);if(!id||catalogue.packs.some(p=>p.id===id)){setIssues(['Choose a unique collection name.']);return;}change({...catalogue,packs:[...catalogue.packs,{id,label:label.slice(0,120),columns:5,items:[]}]});setPackId(id);setSelectedId('');setNewPack('');};
 const removePack = () => {
  if (!pack || !editable) return;
  const revision = loadSeq.current;
  confirm('Remove '+pack.label+'?', 'This removes the collection from the next published picker. Previously sent stickers remain available.', 'Remove', () => {
   if (revision !== loadSeq.current || lock.current || !canEditNow()) return;
   const packs = catalogue.packs.filter(p => p.id !== pack.id);
   change({...catalogue, packs});
   setPackId(packs[0]?.id || '');
   setSelectedId('');
  }, true);
 };
 const restore = (version: StickerVersion) => {
  if (!editable) return;
  const revision = loadSeq.current;
  confirm('Restore version '+version.version+'?', 'This prepares a new draft. Publish it when ready.', 'Restore', () => {
   if (revision !== loadSeq.current || lock.current || !canEditNow()) return;
   try {
    const next = parseStickerCatalogue(version.payload);
    change(next);
    setBaseVersion(publishedVersion);
    setDraftId(null);
    setPackId(next.packs[0]?.id || '');
    setSelectedId('');
   } catch {
    setIssues(['Version cannot be restored.']);
   }
  });
 };
 const rendered=preview?visibleStickerPacks(catalogue).find(p=>p.id===packId):pack;
 const cell=Math.max(36,Math.floor((gridWidth-8)/(pack?.columns||5)));
 const map=new Map(assets.map(a=>[a.asset_key,a]));
 const inputStyle={borderWidth:.5,borderColor:c.bd,borderRadius:8,paddingHorizontal:10,paddingVertical:8,color:c.ink,fontSize:13};
 const rowStyle={flexDirection:'row' as const,flexWrap:'wrap' as const,gap:6,alignItems:'center' as const};
 const visiblePacks=preview?visibleStickerPacks(catalogue):catalogue.packs;
 return <Section title="Stickers & Emojis">
  <Card>
   <Txt size={12}>Manage official Wantiss stickers. Native phone emojis remain independent.</Txt>
   <Txt size={11} mut>Published version {publishedVersion||'none'} · {dirty?'Unsaved changes':draftId?'Private draft':'No unpublished draft'}</Txt>
   {loading?<ActivityIndicator color={c.gr}/>:null}
   {error?<Txt color={c.or} size={12}>{error}</Txt>:null}
   {issues.length?<View style={{gap:3}}>{issues.map((s,i)=><Txt key={i} color={c.or} size={11}>{s}</Txt>)}</View>:null}
   {notice?<Txt size={12} color={c.gr} accessibilityLiveRegion="polite">{notice}</Txt>:null}
   {busy?<ActivityIndicator color={c.gr}/>:null}
   <View style={rowStyle}>
    <OutlineBtn disabled={busy||loading} onPress={()=>dirty?confirm('Discard unsaved changes?', 'Reload the last saved draft or publication.', 'Reload', refresh):refresh()}>Reload</OutlineBtn>
    <OutlineBtn disabled={busy||loading||!!error} onPress={()=>{setPreview(v=>!v);setSelectedId('');}}>{preview?'Edit collection':'Consumer preview'}</OutlineBtn>
    <OutlineBtn disabled={!editable||baseVersion!==publishedVersion} onPress={saveDraft}>Save draft</OutlineBtn>
    <OutlineBtn primary disabled={!editable||!canPublish||baseVersion!==publishedVersion} onPress={publish}>Publish</OutlineBtn>
   </View>
   {baseVersion!==publishedVersion?<Txt color={c.or} size={11}>Another publication changed the catalogue. Restore a version against the latest publication or reload.</Txt>:null}
  </Card>
  {!loading&&!error?<Card>
   <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:5}}>
    {visiblePacks.map(p=><Pressable key={p.id} accessibilityRole="tab" accessibilityState={{selected:p.id===packId}} onPress={()=>{setPackId(p.id);setSelectedId('');}} style={{padding:8,alignItems:'center',backgroundColor:p.id===packId?c.inset:'transparent',borderRadius:6}}>
     {p.items.find(i=>!i.hidden)?<Artwork asset={map.get(p.iconKey||p.items.find(i=>!i.hidden)!.assetKey)} label={p.label} size={34}/>:null}<Txt size={11}>{p.label}</Txt>
    </Pressable>)}
   </ScrollView>
   {!preview?<View style={rowStyle}><TextInput value={newPack} onChangeText={setNewPack} editable={editable} placeholder="New collection name" placeholderTextColor={c.mut} style={[inputStyle,{flex:1,minWidth:120}]}/><OutlineBtn disabled={!editable||!newPack.trim()} onPress={addPack}>Add collection</OutlineBtn></View>:null}
   {pack&&!preview?<View style={{gap:7}}>
    <TextInput value={pack.label} onChangeText={label=>patch({...pack,label})} editable={editable} maxLength={120} style={inputStyle} accessibilityLabel="Collection name"/>
    <View style={rowStyle}>{[3,4,5,6].map(n=><OutlineBtn key={n} primary={n===pack.columns} disabled={!editable} onPress={()=>patch({...pack,columns:n})}>{n} per row</OutlineBtn>)}</View>
    <Txt size={11} mut>{pack.items.length} stickers · {Math.ceil(pack.items.filter(i=>!i.hidden).length/pack.columns)} visible rows · no fixed row limit</Txt>
    <View style={rowStyle}><OutlineBtn disabled={!editable||!canUpload||baseVersion!==publishedVersion} onPress={upload}>Upload PNG / ZIP</OutlineBtn><OutlineBtn disabled={!editable||index<=0} onPress={()=>change({...catalogue,packs:moveStickerItem(catalogue.packs,index,index-1)})}>Pack left</OutlineBtn><OutlineBtn disabled={!editable||index>=catalogue.packs.length-1} onPress={()=>change({...catalogue,packs:moveStickerItem(catalogue.packs,index,index+1)})}>Pack right</OutlineBtn><OutlineBtn disabled={!editable} onPress={removePack}>Remove pack</OutlineBtn></View>
   </View>:null}
   {rendered?<View onLayout={e=>setGridWidth(e.nativeEvent.layout.width)} style={{flexDirection:'row',flexWrap:'wrap',paddingHorizontal:4}}>
    {rendered.items.map((i,n)=><View key={i.id} style={{width:cell,alignItems:'center',opacity:i.hidden?.45:1,backgroundColor:!preview&&i.id===selectedId?c.inset:'transparent',borderRadius:5}}>
     <Pressable disabled={preview||busy} accessibilityRole="button" accessibilityLabel={i.label+(i.hidden?' hidden':'')} accessibilityState={{selected:i.id===selectedId}} onPress={()=>setSelectedId(i.id)}><Artwork asset={map.get(i.assetKey)} label={i.label} size={cell-6}/></Pressable>
     {!preview?<DragHandle disabled={!editable} step={cell} columns={rendered.columns} index={n} count={rendered.items.length} onMove={to=>move(n,to)}/>:null}
    </View>)}
   </View>:null}
   {!rendered?.items.length?<Txt size={12} mut>{preview?'No visible stickers in this collection.':'Upload your first stickers to this collection.'}</Txt>:null}
   {item&&pack&&!preview?<View style={{gap:6}}>
    <TextInput value={item.label} onChangeText={label=>updateItems(pack.items.map(i=>i.id===item.id?{...i,label}:i))} editable={editable} style={inputStyle} maxLength={120} accessibilityLabel="Sticker label"/>
    <View style={rowStyle}>
     <OutlineBtn disabled={!editable||itemIndex<=0} onPress={()=>move(itemIndex,itemIndex-1)}>←</OutlineBtn>
     <OutlineBtn disabled={!editable||itemIndex>=pack.items.length-1} onPress={()=>move(itemIndex,itemIndex+1)}>→</OutlineBtn>
     <OutlineBtn disabled={!editable||itemIndex<pack.columns} onPress={()=>move(itemIndex,itemIndex-pack.columns)}>↑</OutlineBtn>
     <OutlineBtn disabled={!editable||itemIndex+pack.columns>=pack.items.length} onPress={()=>move(itemIndex,itemIndex+pack.columns)}>↓</OutlineBtn>
     <OutlineBtn disabled={!editable||!!item.hidden} onPress={()=>patch({...pack,iconKey:item.assetKey})}>Use as icon</OutlineBtn>
     <OutlineBtn disabled={!editable} onPress={()=>updateItems(pack.items.map(i=>i.id===item.id?{...i,hidden:!i.hidden}:i))}>{item.hidden?'Show':'Hide'}</OutlineBtn>
     <OutlineBtn disabled={!editable} onPress={()=>{updateItems(pack.items.filter(i=>i.id!==item.id));setSelectedId('');}}>Remove</OutlineBtn>
    </View>
    <Txt size={11} mut>Drag using the handle or select a sticker and move it. Upload replacement artwork and remove the old sticker; old messages stay unchanged.</Txt>
    <View style={rowStyle}>{[-1,1].map(dir=><OutlineBtn key={dir} disabled={!editable||Math.floor(itemIndex/pack.columns)+dir<0||Math.floor(itemIndex/pack.columns)+dir>=Math.ceil(pack.items.length/pack.columns)} onPress={()=>{const rows:StickerItem[][]=[];for(let n=0;n<pack.items.length;n+=pack.columns)rows.push(pack.items.slice(n,n+pack.columns));const r=Math.floor(itemIndex/pack.columns);updateItems(moveStickerItem(rows,r,r+dir).flat());}}>Move row {dir<0?'up':'down'}</OutlineBtn>)}</View>
   </View>:null}
   {!preview&&pack?(()=>{const used=new Set(pack.items.map(i=>i.assetKey));const available=assets.filter(a=>a.asset_key.startsWith('stickers.'+pack.id+'.')&&a.status!=='archived'&&!used.has(a.asset_key));return available.length?<View style={{gap:5}}><Txt size={11} mut>Retained artwork · tap to restore to this pack</Txt><ScrollView horizontal contentContainerStyle={{gap:5}}>{available.map(a=><Pressable key={a.id} disabled={!editable} onPress={()=>updateItems([...pack.items,{id:a.asset_key.split('.')[2],assetKey:a.asset_key,label:'Restored sticker'}])}><Artwork asset={a} label="Restore sticker" size={45}/></Pressable>)}</ScrollView></View>:null;})():null}
  </Card>:null}
  {!loading&&!error&&!preview?<Card><Txt size={12}>Version history</Txt>{versions.length?versions.map(v=><View key={v.id} style={[rowStyle,{justifyContent:'space-between'}]}><Txt size={11}>v{v.version} · {v.status}</Txt><OutlineBtn disabled={!editable} onPress={()=>restore(v)}>Restore as draft</OutlineBtn></View>):<Txt size={11} mut>No saved versions yet.</Txt>}</Card>:null}
 </Section>;
}
