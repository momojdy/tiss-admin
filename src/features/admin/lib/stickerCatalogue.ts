/** Shared versioned sticker catalogue. Keep byte-identical in consumer and admin. */
export const STICKER_CONTENT_KEY = 'wantiss.stickers';
export const STICKER_CONTENT_LOCALE = 'en';
export const STICKER_BODY_PREFIX = '[wantiss-sticker-v1]';
export const DEFAULT_STICKER_COLUMNS = 5;
export type StickerItem = { id: string; assetKey: string; label: string; hidden?: boolean };
export type StickerPack = { id: string; label: string; columns: number; iconKey?: string; items: StickerItem[] };
export type StickerCatalogue = { schema: 1; packs: StickerPack[] };
const token = /^[a-z0-9][a-z0-9-]{0,63}$/;
const keyPattern = /^stickers\.([a-z0-9][a-z0-9-]{0,63})\.([a-z0-9][a-z0-9-]{0,63})$/;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isLabel = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 120;
export function isStickerAssetKey(value: unknown): value is string {
  return typeof value === 'string' && keyPattern.test(value);
}
export function initialStickerCatalogue(): StickerCatalogue {
  return {schema:1,packs:[
    {id:'ti-wi',label:'Ti Wi',columns:5,items:[]},
    {id:'mango',label:'Mango',columns:5,items:[]},
  ]};
}
export function parseStickerCatalogue(raw: unknown): StickerCatalogue {
  if (!isObject(raw) || raw.schema !== 1 || !Array.isArray(raw.packs)) throw new Error('Invalid sticker catalogue.');
  const packIds=new Set<string>(), assets=new Set<string>();
  const packs: StickerPack[]=raw.packs.map((p:unknown)=>{
    if(!isObject(p)||typeof p.id!=='string'||!token.test(p.id)||packIds.has(p.id)||!isLabel(p.label)||typeof p.columns!=='number'||!Number.isInteger(p.columns)||p.columns<3||p.columns>6||!Array.isArray(p.items))throw new Error('Invalid or duplicate sticker collection.');
    const id=p.id; packIds.add(id); const ids=new Set<string>();
    const items:StickerItem[]=p.items.map((i:unknown)=>{
      if(!isObject(i)||typeof i.id!=='string'||!token.test(i.id)||ids.has(i.id)||!isStickerAssetKey(i.assetKey)||!i.assetKey.startsWith('stickers.'+id+'.')||assets.has(i.assetKey)||!isLabel(i.label)||(i.hidden!==undefined&&typeof i.hidden!=='boolean'))throw new Error('Invalid, duplicate or cross-collection sticker.');
      ids.add(i.id);assets.add(i.assetKey);
      return {id:i.id,assetKey:i.assetKey,label:i.label,...(i.hidden===true?{hidden:true}:{})};
    });
    if(p.iconKey!==undefined&&(!isStickerAssetKey(p.iconKey)||!items.some(i=>i.assetKey===p.iconKey&&!i.hidden)))throw new Error('Collection icon must reference a visible sticker in its own pack.');
    return {id,label:p.label,columns:p.columns,items,...(typeof p.iconKey==='string'?{iconKey:p.iconKey}:{})};
  });
  return {schema:1,packs};
}
export function visibleStickerPacks(catalogue: StickerCatalogue): StickerPack[] {
  return catalogue.packs.map(p=>({...p,items:p.items.filter(i=>!i.hidden)})).filter(p=>p.items.length>0);
}
export function moveStickerItem<T>(items: readonly T[], from: number, to: number): T[] {
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from>=items.length||to>=items.length)return [...items];
  const copy=[...items];const [item]=copy.splice(from,1);copy.splice(to,0,item);return copy;
}
export function encodeStickerMessage(assetKey: string): string {
  if(!isStickerAssetKey(assetKey))throw new Error('Invalid sticker reference.');
  return STICKER_BODY_PREFIX+assetKey;
}
export function decodeStickerMessage(body: string): string | null {
  if(!body.startsWith(STICKER_BODY_PREFIX))return null;
  const key=body.slice(STICKER_BODY_PREFIX.length);return isStickerAssetKey(key)?key:null;
}
export function stickerAssetUrl(projectUrl: string, assetKey: string): string {
  if(!isStickerAssetKey(assetKey))throw new Error('Invalid sticker reference.');
  return projectUrl.replace(/\/$/,'')+'/functions/v1/wantiss-public-content?asset_file='+encodeURIComponent(assetKey);
}
