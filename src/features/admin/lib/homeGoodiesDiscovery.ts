/** Goodies discovery transport. No source reads, payment or authorization bypass. */
import {parseChannelError,parseChannelPage,type ChannelError,type ChannelPage,type ChannelRequest} from './homeChannelContract';
import {listingRefKey,parseListingEntry,type ListingEntry} from './homeListingContract';
export type DiscoveryRpc=(name:string,args:Record<string,unknown>,signal:AbortSignal)=>Promise<{data:unknown;error:unknown}>;
export type GoodiesContext={marketId:string;contextRevision:string;serverTime:string;validUntil:string};
export type GoodiesDiscoveryIntent={marketId:string;contextRevision:string;kind:'product'|'merchant';sourceId:string;sourceRevision:string;surface?:'search'};
export type GoodiesDestination={kind:'product'|'merchant';sourceId:string;storeId:string;sourceRevision:string;contextRevision:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const revision=/^[0-9a-f]{64}$/;
const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
const token=(v:unknown,max=256):v is string=>typeof v==='string'&&v.length>0&&v.length<=max&&v.trim()===v&&!/[\u0000-\u001f\u007f-\u009f]/.test(v);
const utc=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,19)===v.slice(0,19);
const exact=(o:Record<string,unknown>,keys:string[])=>Object.keys(o).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(o,k));
export const discoveryFailure=(code:ChannelError['code']='TEMPORARY_FAILURE',retryable=code==='TEMPORARY_FAILURE'):ChannelError=>({code,retryable,requestId:'client-goodies-discovery'});
async function invoke(rpc:DiscoveryRpc,name:string,args:Record<string,unknown>,signal:AbortSignal):Promise<unknown>{
 const {data,error}=await rpc(name,args,signal);
 if(signal.aborted)throw discoveryFailure();
 if(error)throw discoveryFailure();
 const failure=parseChannelError(data);if(failure)throw failure;
 return data;
}
export function parseGoodiesContext(raw:unknown,marketId:string):GoodiesContext|null{
 const o=obj(raw);
 if(!o||!exact(o,['v','marketId','contextRevision','serverTime','validUntil'])||o.v!==1||o.marketId!==marketId||!uuid.test(marketId)||typeof o.contextRevision!=='string'||!revision.test(o.contextRevision)||!utc(o.serverTime)||!utc(o.validUntil)||Date.parse(o.validUntil)<=Date.parse(o.serverTime))return null;
 return {marketId,contextRevision:o.contextRevision,serverTime:o.serverTime,validUntil:o.validUntil};
}
export async function readGoodiesContext(rpc:DiscoveryRpc,marketId:string,signal:AbortSignal){
 const parsed=parseGoodiesContext(await invoke(rpc,'wantiss_discovery_context_v1',{p_market:marketId},signal),marketId);
 if(!parsed)throw discoveryFailure('INVALID_REQUEST',false);return parsed;
}
export function decodeGoodiesPage(raw:unknown,marketId:string,request:ChannelRequest,generation?:string):ChannelPage<ListingEntry>|null{
 const o=obj(raw);if(!o||!utc(o.serverTime)||!utc(o.validUntil))return null;
 const serverTime=o.serverTime,validUntil=o.validUntil;
 return parseChannelPage(raw,request,value=>{
  const entry=parseListingEntry(value,{marketId,serverTime});
  if(!entry)return null;
  const l=entry.listing,r=l.ref;
  if(Date.parse(validUntil)>Date.parse(l.validUntil))return null;
  if(r.feature!=='goodies'||(r.kind!=='product'&&r.kind!=='merchant')||!uuid.test(r.sourceId)||!revision.test(l.sourceRevision)||entry.entryId!==listingRefKey(r)||l.marketIds.length!==1||!l.merchant||!token(l.merchant.publicId)||!['available','scheduleRequired'].includes(l.availability))return null;
  if(r.kind==='product'&&(!l.price||!['exact','free'].includes(l.price.kind)||l.price.indicative||l.price.unit!=='item'||l.price.amount?.currency!=='USD'||l.price.amount.exponent!==2||l.price.conversion||l.price.max)||r.kind==='merchant'&&l.price)return null;
  if(l.media.some(m=>m.type!=='image'||m.access!=='public'||!m.thumbnailUrl?.startsWith('https://ycbirmgppwavorwudlrv.supabase.co/storage/v1/object/public/listing-photos/')||m.previewUrl||m.posterUrl))return null;
  return entry;
 },generation);
}
export async function readGoodiesPage(rpc:DiscoveryRpc,context:GoodiesContext,signal:AbortSignal,previous?:ChannelPage<ListingEntry>){
 if(previous&&!previous.nextCursor)throw discoveryFailure('CURSOR_EXPIRED',false);
 const request:ChannelRequest={v:1,channel:'forYou',contextRevision:context.contextRevision,limit:20,...(previous?.nextCursor?{cursor:previous.nextCursor}:{})};
 const page=decodeGoodiesPage(await invoke(rpc,'wantiss_discovery_feed_v1',{p_market:context.marketId,p_request:request},signal),context.marketId,request,previous?.generation);
 if(!page)throw discoveryFailure('INVALID_REQUEST',false);return page;
}
/** Staff projection has its own guarded RPC; never impersonates a buyer. */
export async function readGoodiesEditorPage(rpc:DiscoveryRpc,marketId:string,signal:AbortSignal){
 if(!uuid.test(marketId))throw discoveryFailure('INVALID_REQUEST',false);
 const raw=await invoke(rpc,'wantiss_goodies_discovery_editor_v1',{p_market:marketId},signal);
 const o=obj(raw);
 if(!o||typeof o.contextRevision!=='string'||!revision.test(o.contextRevision))throw discoveryFailure('INVALID_REQUEST',false);
 const request:ChannelRequest={v:1,channel:'forYou',contextRevision:o.contextRevision,limit:20};
 const page=decodeGoodiesPage(raw,marketId,request);
 if(!page||page.hasMore||page.nextCursor)throw discoveryFailure('INVALID_REQUEST',false);
 return page;
}
export function mergeGoodiesPage(previous:ChannelPage<ListingEntry>,next:ChannelPage<ListingEntry>):ChannelPage<ListingEntry>|null{
 if(previous.contextRevision!==next.contextRevision||previous.generation!==next.generation||!previous.hasMore||previous.nextCursor===next.nextCursor||Date.parse(previous.validUntil)<=Date.parse(next.serverTime))return null;
 const ids=new Set(previous.entries.map(e=>e.entryId));
 if(next.entries.some(e=>ids.has(e.entryId))||previous.entries.length+next.entries.length>80)return null;
 return {...next,entries:[...previous.entries,...next.entries],validUntil:Date.parse(previous.validUntil)<Date.parse(next.validUntil)?previous.validUntil:next.validUntil};
}
export function makeGoodiesIntent(entry:ListingEntry,marketId:string,contextRevision:string):GoodiesDiscoveryIntent|null{
 const {ref,sourceRevision}=entry.listing;
 if(ref.feature!=='goodies'||(ref.kind!=='product'&&ref.kind!=='merchant')||!uuid.test(ref.sourceId)||!uuid.test(marketId)||!revision.test(contextRevision)||!revision.test(sourceRevision)||!entry.listing.marketIds.includes(marketId))return null;
 return {marketId,contextRevision,kind:ref.kind,sourceId:ref.sourceId,sourceRevision};
}
export async function resolveGoodiesDestination(rpc:DiscoveryRpc,intent:GoodiesDiscoveryIntent,signal:AbortSignal):Promise<GoodiesDestination>{
 if(!uuid.test(intent.marketId)||!uuid.test(intent.sourceId)||!revision.test(intent.contextRevision)||!revision.test(intent.sourceRevision)||!['product','merchant'].includes(intent.kind))throw discoveryFailure('INVALID_REQUEST',false);
 const o=obj(await invoke(rpc,intent.surface==='search'?'wantiss_goodies_search_route_v1':'wantiss_goodies_discovery_route_v1',{p_market:intent.marketId,p_context:intent.contextRevision,p_kind:intent.kind,p_id:intent.sourceId,p_source_revision:intent.sourceRevision},signal));
 if(!o||!exact(o,['v','kind','sourceId','storeId','sourceRevision','contextRevision'])||o.v!==1||o.kind!==intent.kind||o.sourceId!==intent.sourceId||o.sourceRevision!==intent.sourceRevision||o.contextRevision!==intent.contextRevision||!token(o.storeId))throw discoveryFailure('UNAVAILABLE',false);
 return {kind:intent.kind,sourceId:intent.sourceId,storeId:o.storeId,sourceRevision:intent.sourceRevision,contextRevision:intent.contextRevision};
}
export function goodiesPrice(entry:ListingEntry):string|null{
 const a=entry.listing.price?.amount;if(!a||a.currency!=='USD'||a.exponent!==2||!/^(0|[1-9]\d{0,29})$/.test(a.minor))return null;
 const s=a.minor.padStart(3,'0');return 'USD '+s.slice(0,-2)+'.'+s.slice(-2);
}
export type GoodiesAdminStatus={enabledAdapters:number;queuedRefs:number;candidates:number;verifiedMedia:number;markets:{countryCode:string;marketId:string;allowed:boolean;reason:string}[]};
export function parseGoodiesAdminStatus(raw:unknown):GoodiesAdminStatus|null{
 const o=obj(raw);if(!o||!exact(o,['v','enabledAdapters','queuedRefs','candidates','verifiedMedia','markets'])||o.v!==1||!Array.isArray(o.markets)||o.markets.length>250)return null;
 const count=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
 if(!count(o.enabledAdapters)||o.enabledAdapters>2||!count(o.queuedRefs)||!count(o.candidates)||!count(o.verifiedMedia))return null;
 const markets:GoodiesAdminStatus['markets']=[],ids=new Set<string>(),codes=new Set<string>();
 for(const row of o.markets){const m=obj(row);if(!m||!exact(m,['countryCode','marketId','allowed','reason'])||typeof m.countryCode!=='string'||!/^[A-Z]{2}$/.test(m.countryCode)||typeof m.marketId!=='string'||!uuid.test(m.marketId)||ids.has(m.marketId)||codes.has(m.countryCode)||typeof m.allowed!=='boolean'||!token(m.reason,64))return null;ids.add(m.marketId);codes.add(m.countryCode);markets.push({countryCode:m.countryCode,marketId:m.marketId,allowed:m.allowed,reason:m.reason});}
 return {enabledAdapters:o.enabledAdapters,queuedRefs:o.queuedRefs,candidates:o.candidates,verifiedMedia:o.verifiedMedia,markets};
}
export type GoodiesPreviewOperations={state:'closed'|'healthy'|'paused'|'attention';failedRuns:number;dirtyRefs:number;dirtyScopes:number;staleCandidates:number;scopeViolations:number;lastSuccessAt:string|null;serverTime:string;validUntil:string};
export function parseGoodiesPreviewOperations(raw:unknown):GoodiesPreviewOperations|null{
 const o=obj(raw),counts=['failedRuns','dirtyRefs','dirtyScopes','staleCandidates','scopeViolations'] as const;
 if(!o||!exact(o,['v','state',...counts,'lastSuccessAt','serverTime','validUntil'])||o.v!==1||!['closed','healthy','paused','attention'].includes(String(o.state))||counts.some(k=>typeof o[k]!=='number'||!Number.isSafeInteger(o[k])||(o[k] as number)<0)||!utc(o.serverTime)||!utc(o.validUntil)||Date.parse(o.validUntil)<=Date.parse(o.serverTime)||o.lastSuccessAt!==null&&(!utc(o.lastSuccessAt)||Date.parse(o.lastSuccessAt)>Date.parse(o.serverTime)))return null;
 return {state:o.state as GoodiesPreviewOperations['state'],failedRuns:o.failedRuns as number,dirtyRefs:o.dirtyRefs as number,dirtyScopes:o.dirtyScopes as number,staleCandidates:o.staleCandidates as number,scopeViolations:o.scopeViolations as number,lastSuccessAt:o.lastSuccessAt as string|null,serverTime:o.serverTime,validUntil:o.validUntil};
}
