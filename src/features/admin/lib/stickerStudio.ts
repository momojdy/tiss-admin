import {File} from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import {supabase} from './supabase';
import {saveCmsVersion} from './adminBackend';
import {extractStickerFiles,validateStickerPng,stickerLabel,MAX_BATCH_BYTES} from './stickerImport';
import {STICKER_CONTENT_KEY,STICKER_CONTENT_LOCALE,initialStickerCatalogue,parseStickerCatalogue,stickerAssetUrl,type StickerCatalogue,type StickerItem} from './stickerCatalogue';

export type StickerVersion={id:string;version:number;status:'draft'|'published'|'archived';payload:unknown;updated_at:string;published_at:string|null};
export type StickerAsset={id:string;asset_key:string;storage_path:string;status:'draft'|'published'|'archived';width:number;height:number};
const projectUrl=process.env.EXPO_PUBLIC_SUPABASE_URL||'';
function requireOk<T>(response:{data:T;error:{message:string}|null}):T{if(response.error)throw new Error(response.error.message);return response.data;}
export async function loadStickerStudio(){
 const versions=requireOk(await supabase.from('wantiss_cms_content').select('id,version,status,payload,updated_at,published_at').eq('content_key',STICKER_CONTENT_KEY).eq('locale',STICKER_CONTENT_LOCALE).order('version',{ascending:false}).limit(100)) as StickerVersion[];
 const assets:StickerAsset[]=[];
 let cursor='';
 for(;;){
  let q=supabase.from('wantiss_cms_assets').select('id,asset_key,storage_path,status,width,height').like('asset_key','stickers.%').order('id',{ascending:true}).limit(200);
  if(cursor)q=q.gt('id',cursor);
  const page=requireOk(await q) as StickerAsset[];
  assets.push(...page);if(page.length<200)break;cursor=page[page.length-1].id;
 }
 const published=versions.find(v=>v.status==='published');
 const lastPublished=versions.find(v=>!!v.published_at);
 const latestPublication=lastPublished?.version||0;
 const draft=versions.find(v=>v.status==='draft'&&v.version>latestPublication);
 const current=draft||published;
 const savedBase=draft&&typeof draft.payload==='object'&&draft.payload!==null?Number((draft.payload as Record<string,unknown>).baseVersion):NaN;
 return {versions,assets,publishedVersion:latestPublication,baseVersion:Number.isInteger(savedBase)&&savedBase>=0?savedBase:latestPublication,draftId:draft?.id||null,catalogue:current?parseStickerCatalogue(current.payload):initialStickerCatalogue()};
}
export async function pickStickerFiles(
 packId: string, existing: StickerItem[], onProgress: (message: string) => void,
 scope: {owner: string; isCurrent: () => boolean},
){
 const pick=await DocumentPicker.getDocumentAsync({type:['image/png','application/zip','application/x-zip-compressed','application/octet-stream'],multiple:true,copyToCacheDirectory:true,base64:false});
 if(pick.canceled)return null;
 for(const entry of pick.assets){
  if(entry.file && entry.uri.startsWith('blob:'))URL.revokeObjectURL(entry.uri);
 }
 if(!scope.isCurrent())return null;
 const {data:{user},error}=await supabase.auth.getUser();
 if(!scope.isCurrent())return null;
 if(error || !user || user.id !== scope.owner)throw new Error('Sign in as authorized staff.');
 const items:StickerItem[]=[],issues:string[]=[];let total=0;
 const keys=new Set(existing.map(i=>i.assetKey));
 for(const entry of pick.assets){
  if (!scope.isCurrent()) return null;
  try{
   if(entry.size&&entry.size>MAX_BATCH_BYTES)throw new Error('Split large imports into smaller batches.');
   const file=entry.file??new File(entry.uri);if(file.size>MAX_BATCH_BYTES)throw new Error('File exceeds 64 MB.');
   const bytes=new Uint8Array(await file.arrayBuffer());total+=bytes.length;if(total>MAX_BATCH_BYTES)throw new Error('Selected batch exceeds 64 MB.');
   for(const imported of extractStickerFiles(entry.name,bytes)){
    if (!scope.isCurrent()) return null;
    try{
     onProgress('Validating '+stickerLabel(imported.name));
     const hash=validateStickerPng(imported.bytes),key='stickers.'+packId+'.'+hash;
     if(keys.has(key)){issues.push(imported.name+': already in this collection.');continue;}
     const old=requireOk(await supabase.from('wantiss_cms_assets').select('id,status').eq('asset_key',key).maybeSingle());
     if(old?.status==='archived')throw new Error('This artwork was archived before publication; use a new image.');
     if(!old){
      if (!scope.isCurrent()) return null;
      const path=user.id+'/stickers/'+packId+'/'+hash+'.png';
      const storage=supabase.storage.from('wantiss-cms-assets');
      const body=new Uint8Array(imported.bytes).buffer;
      const uploaded=await storage.upload(path,body,{contentType:'image/png',upsert:false});
      if(uploaded.error){
       // An interrupted previous registration may leave this immutable file.
       // Check the exact bytes before registering; never overwrite an object.
       const found=await storage.download(path);
       if(found.error||!found.data||validateStickerPng(new Uint8Array(await found.data.arrayBuffer()))!==hash)throw uploaded.error;
      }
      if (!scope.isCurrent()) return null;
      const registered=await supabase.rpc('wantiss_admin_register_cms_asset',{p_asset_key:key,p_storage_path:path,p_content_type:'image/png',p_byte_size:body.byteLength,p_width:512,p_height:512,p_alt_text:{en:stickerLabel(imported.name)}});
      if(registered.error){
       const race=requireOk(await supabase.from('wantiss_cms_assets').select('id,status').eq('asset_key',key).maybeSingle());
       if(!race||race.status==='archived')throw registered.error;
      }
     }
     keys.add(key);items.push({id:hash,assetKey:key,label:stickerLabel(imported.name)});
    }catch(e){issues.push(imported.name+': '+(e instanceof Error?e.message:typeof e==='object'&&e&&'message' in e?String(e.message):'Upload could not be confirmed.'));}
   }
  }catch(e){issues.push(entry.name+': '+(e instanceof Error?e.message:'Import could not be read.'));}
 }
 return scope.isCurrent() ? {items,issues} : null;
}
export async function saveStickerDraft(catalogue:StickerCatalogue,baseVersion:number){
 const parsed=parseStickerCatalogue(catalogue);
 const id = await saveCmsVersion({key:STICKER_CONTENT_KEY,locale:STICKER_CONTENT_LOCALE,payload:{...parsed,baseVersion},status:'draft'});
 const row = requireOk(await supabase.from('wantiss_cms_content').select('id,status,payload').eq('id',id)
  .eq('content_key',STICKER_CONTENT_KEY).eq('locale',STICKER_CONTENT_LOCALE).single());
 if (row?.id !== id || row.status !== 'draft' || row.payload?.baseVersion !== baseVersion
   || JSON.stringify(parseStickerCatalogue(row.payload)) !== JSON.stringify(parsed)) {
  throw new Error('The saved sticker draft could not be confirmed.');
 }
 return id;
}
export async function publishStickerDraft(id:string,baseVersion:number){
 requireOk(await supabase.rpc('wantiss_admin_publish_sticker_catalogue',{p_draft_id:id,p_expected_version:baseVersion}));
}
export async function stickerPreviewUri(asset:StickerAsset){
 if(asset.status==='published')return stickerAssetUrl(projectUrl,asset.asset_key);
 const signed=requireOk(await supabase.storage.from('wantiss-cms-assets').createSignedUrl(asset.storage_path,3600));
 if(!signed?.signedUrl)throw new Error('Sticker preview is unavailable.');
 return signed.signedUrl;
}
