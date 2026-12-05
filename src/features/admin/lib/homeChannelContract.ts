/** Phase 2.2: portable versioned channel transport envelope, not authorization or retrieval. */
import { HOME_CHANNELS, type HomeChannelId } from './homeChannelSelection';

export const CHANNEL_VERSION = 1 as const;
export const CHANNEL_MAX_PAGE_SIZE = 40;
/** Canonical JSON tuple identities include escaped source IDs; other tokens remain bounded to 256. */
export const CHANNEL_MAX_ENTRY_ID_LENGTH = 2048;
export const CHANNEL_FEATURES = ['goodies','woulib','services','globiz','konsoliss','stayz','flyz','habita','rideza','frenzies','artsLits','streamz','gatherz','glowz','prezo','topup','dealz','bidz','lutz','sourcingPlus'] as const;
export type ChannelFeature = typeof CHANNEL_FEATURES[number];
export type ChannelFilters = Readonly<{categoryIds?:readonly string[];features?:readonly ChannelFeature[]}>;
export type ChannelRequest = Readonly<{v:1;channel:HomeChannelId;contextRevision:string;limit:number;cursor?:string;filters?:ChannelFilters}>;
/** Entry bodies are owned by the discovery contract/adapters (Phases 5–7). A caller must supply a validating decoder, never a cast. */
export type ChannelEntryIdentity = Readonly<{type:'listing'|'editorial'|'sponsored'|'category';entryId:string}>;
export type ChannelPage<E extends ChannelEntryIdentity> = Readonly<{v:1;channel:HomeChannelId;requestId:string;contextRevision:string;generation:string;serverTime:string;entries:readonly E[];nextCursor:string|null;hasMore:boolean;coverage:'complete'|'partial';unavailableFeatures?:readonly ChannelFeature[];validUntil:string}>;
export const CHANNEL_ERROR_CODES = ['AUTH_REQUIRED','FORBIDDEN','MARKET_UNAVAILABLE','CONTEXT_CHANGED','CURSOR_EXPIRED','INVALID_REQUEST','UNAVAILABLE','NOT_FOUND','RATE_LIMITED','TEMPORARY_FAILURE','UPGRADE_REQUIRED'] as const;
export type ChannelErrorCode = typeof CHANNEL_ERROR_CODES[number];
export type ChannelError = Readonly<{code:ChannelErrorCode;retryable:boolean;requestId:string;retryAfterSeconds?:number}>;
export type ChannelIdentity = Readonly<{channel:HomeChannelId;contextRevision:string}>;
export type ChannelResource<E extends ChannelEntryIdentity> =
  | Readonly<{channel:HomeChannelId;status:'pending';copyKey:'channel_content_pending'}>
  | Readonly<ChannelIdentity & {status:'idle'|'initialLoading'}>
  | Readonly<ChannelIdentity & {status:'ready'|'empty'|'partial'|'refreshing'|'loadingMore';page:ChannelPage<E>}>
  | Readonly<ChannelIdentity & {status:'errorWithData';page:ChannelPage<E>;error:ChannelError}>
  | Readonly<ChannelIdentity & {status:'errorEmpty'|'unavailable';error:ChannelError}>;
export type ChannelTransport<E extends ChannelEntryIdentity> = (request:ChannelRequest,signal:AbortSignal)=>Promise<ChannelPage<E>>;
export function pendingChannel(channel:HomeChannelId):Extract<ChannelResource<ChannelEntryIdentity>,{status:'pending'}>{
  if(!isChannel(channel))throw new Error('Invalid channel');
  return {channel,status:'pending',copyKey:'channel_content_pending'};
}

type Obj=Record<string,unknown>;
const object=(v:unknown):Obj|undefined=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null)?v as Obj:undefined;
const fields=(o:Obj,allowed:readonly string[])=>Object.keys(o).every(k=>allowed.includes(k));
const token=(v:unknown,max=256):v is string=>typeof v==='string'&&v.length>0&&v.length<=max&&v.trim()===v&&!/[\u0000-\u001f\u007f-\u009f]/.test(v);
const isChannel=(v:unknown):v is HomeChannelId=>HOME_CHANNELS.some(c=>c.id===v);
const isFeature=(v:unknown):v is ChannelFeature=>CHANNEL_FEATURES.some(f=>f===v);
const unique=<T>(v:unknown,max:number,check:(x:unknown)=>x is T):v is T[]=>Array.isArray(v)&&v.length<=max&&v.every(check)&&new Set(v).size===v.length;
const utc=(v:unknown):v is string=>{
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(v))return false;
  const t=Date.parse(v);
  return Number.isFinite(t)&&new Date(t).toISOString().slice(0,19)===v.slice(0,19);
};
export function parseChannelRequest(input:unknown):ChannelRequest|null{
  const o=object(input);
  if(!o||!fields(o,['v','channel','contextRevision','limit','cursor','filters'])||o.v!==1||!isChannel(o.channel)||!token(o.contextRevision)||typeof o.limit!=='number'||!Number.isInteger(o.limit)||o.limit<1||o.limit>CHANNEL_MAX_PAGE_SIZE||(o.cursor!==undefined&&!token(o.cursor,4096)))return null;
  let filters:ChannelFilters|undefined;
  if(o.filters!==undefined){
    const f=object(o.filters);
    if(!f||!fields(f,['categoryIds','features'])||(f.categoryIds!==undefined&&!unique(f.categoryIds,40,(v):v is string=>token(v)))||(f.features!==undefined&&!unique(f.features,CHANNEL_FEATURES.length,isFeature)))return null;
    filters={...(f.categoryIds!==undefined?{categoryIds:[...f.categoryIds as string[]]}:{}),...(f.features!==undefined?{features:[...f.features as ChannelFeature[]]}:{})};
  }
  return {v:1,channel:o.channel,contextRevision:o.contextRevision,limit:o.limit,...(typeof o.cursor==='string'?{cursor:o.cursor}:{}),...(filters?{filters}:{})};
}

/** Bind the response to the exact requested channel/context and, on append, its generation. */
export function parseChannelPage<E extends ChannelEntryIdentity>(input:unknown,request:ChannelRequest,decodeEntry:(value:unknown)=>E|null,expectedGeneration?:string):ChannelPage<E>|null{
  const req=parseChannelRequest(request),o=object(input);
  if(!req||!o||!fields(o,['v','channel','requestId','contextRevision','generation','serverTime','entries','nextCursor','hasMore','coverage','unavailableFeatures','validUntil'])||o.v!==1||o.channel!==req.channel||o.contextRevision!==req.contextRevision||!token(o.requestId)||!token(o.generation)||!utc(o.serverTime)||!utc(o.validUntil)||Date.parse(o.validUntil)<=Date.parse(o.serverTime)||!Array.isArray(o.entries)||o.entries.length>req.limit||typeof o.hasMore!=='boolean'||(o.nextCursor!==null&&!token(o.nextCursor,4096))||o.hasMore!==(o.nextCursor!==null)||(req.cursor!==undefined&&(!token(expectedGeneration)||expectedGeneration!==o.generation||req.cursor===o.nextCursor))||(expectedGeneration!==undefined&&expectedGeneration!==o.generation)||(o.coverage!=='complete'&&o.coverage!=='partial')||(o.unavailableFeatures!==undefined&&!unique(o.unavailableFeatures,CHANNEL_FEATURES.length,isFeature))||(o.coverage==='complete'&&Array.isArray(o.unavailableFeatures)&&o.unavailableFeatures.length>0))return null;
  const entries:E[]=[],ids=new Set<string>();
  for(const raw of o.entries){
    const item=object(raw);
    if(!item||!token(item.entryId,CHANNEL_MAX_ENTRY_ID_LENGTH)||!(item.type==='listing'||item.type==='editorial'||item.type==='sponsored'||item.type==='category')||(req.channel==='categories')!==(item.type==='category')||ids.has(item.entryId))return null;
    let decoded:E|null;
    try{decoded=decodeEntry(raw);}catch{return null;}
    if(!decoded||decoded.entryId!==item.entryId||decoded.type!==item.type)return null;
    ids.add(item.entryId);entries.push(decoded);
  }
  return {v:1,channel:req.channel,requestId:o.requestId,contextRevision:req.contextRevision,generation:o.generation,serverTime:o.serverTime,entries,nextCursor:o.nextCursor as string|null,hasMore:o.hasMore,coverage:o.coverage,validUntil:o.validUntil,...(Array.isArray(o.unavailableFeatures)?{unavailableFeatures:[...o.unavailableFeatures] as ChannelFeature[]}:{})};
}
export function parseChannelError(input:unknown):ChannelError|null{
  const o=object(input);
  if(!o||!fields(o,['code','retryable','requestId','retryAfterSeconds'])||!CHANNEL_ERROR_CODES.some(c=>c===o.code)||typeof o.retryable!=='boolean'||!token(o.requestId)||(o.retryable&&!['RATE_LIMITED','TEMPORARY_FAILURE','UNAVAILABLE'].includes(o.code as string))||(o.retryAfterSeconds!==undefined&&(!o.retryable||typeof o.retryAfterSeconds!=='number'||!Number.isSafeInteger(o.retryAfterSeconds)||o.retryAfterSeconds<0||o.retryAfterSeconds>86400)))return null;
  return {code:o.code as ChannelErrorCode,retryable:o.retryable,requestId:o.requestId,...(typeof o.retryAfterSeconds==='number'?{retryAfterSeconds:o.retryAfterSeconds}:{})};
}
