/** Phase 5.1: v1 consumer-safe listing projection, not a source adapter, entitlement or live feed. */
import { CHANNEL_FEATURES, CHANNEL_MAX_ENTRY_ID_LENGTH, type ChannelFeature } from './homeChannelContract';

export const LISTING_VERSION=1 as const;
export const LISTING_KINDS=['product','merchant','service','property','rental','flight','event','auction','preorder','shippingOffer','voucher','tournament','raffle','media','liveStream','topupOffer','rideOffer'] as const;
export type ListingKind=typeof LISTING_KINDS[number];
export type ListingRef=Readonly<{feature:ChannelFeature;kind:ListingKind;sourceId:string}>;
export type ListingMoney=Readonly<{minor:string;currency:string;exponent:number}>;
export const PRICE_KINDS=['exact','from','range','currentBid','quoteRequired','free','unavailable'] as const;
export const PRICE_UNITS=['item','night','hour','day','ticket','cbm','service'] as const;
export type ListingPrice=Readonly<{
  kind:typeof PRICE_KINDS[number];amount?:ListingMoney;max?:ListingMoney;unit?:typeof PRICE_UNITS[number];
  basis?:string;observedAt:string;validUntil?:string;indicative:boolean;
  conversion?:Readonly<{amount:ListingMoney;rateRef:string;asOf:string;expiresAt:string}>;
}>;
export type ListingMedia=Readonly<{id:string;type:'image'|'video';width:number;height:number;thumbnailUrl?:string;previewUrl?:string;posterUrl?:string;alt?:string;version:string;expiresAt?:string;access:'public'|'authorized'}>;
export const LISTING_AVAILABILITY=['available','limited','scheduleRequired','quoteRequired'] as const;
export type ListingTarget=Readonly<{type:'listing';ref:ListingRef}>;
export type DiscoveryListing=Readonly<{
  ref:ListingRef;sourceRevision:string;title:string;summary?:string;categoryIds:readonly string[];
  merchant?:Readonly<{publicId:string;displayName:string;verified?:boolean}>;
  media:readonly ListingMedia[];price?:ListingPrice;availability:typeof LISTING_AVAILABILITY[number];
  marketIds:readonly string[];localityLabel?:string;distanceMeters?:number;publishedAt?:string;
  sourceUpdatedAt:string;observedAt:string;validUntil:string;
  ratings?:Readonly<{subject:'listing'|'merchant';value:number;count:number}>;
  activity?:Readonly<{kind:'sold'|'booked';count:number;asOf:string}>;
  offerRef?:ListingRef;deadline?:string;target:ListingTarget;
}>;
export type ListingEntry=Readonly<{type:'listing';entryId:string;listing:DiscoveryListing}>;
/** Caller must supply the server-validated market and response serverTime. These values are NOT credentials. */
export type ListingDecodeContext=Readonly<{marketId:string;serverTime:string}>;
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj|undefined=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null)?v as Obj:undefined;
const fields=(o:Obj,keys:readonly string[])=>Object.keys(o).every(k=>keys.includes(k));
const token=(v:unknown,max=256):v is string=>typeof v==='string'&&v.length>0&&v.length<=max&&v.trim()===v&&!/[\u0000-\u001f\u007f-\u009f]/.test(v);
const text=(v:unknown,max:number):v is string=>typeof v==='string'&&Array.from(v).length<=max&&v.trim().length>0&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(v);
const one=<T extends string>(v:unknown,values:readonly T[]):v is T=>values.some(x=>x===v);
const optional=(v:unknown,check:(value:unknown)=>boolean)=>v===undefined||check(v);
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const utc=(v:unknown):v is string=>{
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(v))return false;
  const t=Date.parse(v);return Number.isFinite(t)&&new Date(t).toISOString().slice(0,19)===v.slice(0,19);
};
const time=(v:string)=>Date.parse(v);
const market=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const unique=<T>(v:unknown,max:number,check:(x:unknown)=>x is T):v is T[]=>Array.isArray(v)&&v.length<=max&&Array.from(v).every(check)&&new Set(v).size===v.length;
const https=(v:unknown):v is string=>{
  if(!token(v,4096)||!/^https:\/\/[^/\s?#]+(?:[/?#]|$)/i.test(v)||/\s|\\/.test(v))return false;
  try{const u=new URL(v);return u.protocol==='https:'&&!!u.hostname&&!u.username&&!u.password;}catch{return false;}
};
export function parseListingRef(input:unknown):ListingRef|null{
  const o=obj(input);
  return o&&fields(o,['feature','kind','sourceId'])&&one(o.feature,CHANNEL_FEATURES)&&one(o.kind,LISTING_KINDS)&&token(o.sourceId)?{feature:o.feature,kind:o.kind,sourceId:o.sourceId}:null;
}
/** JSON tuple encoding prevents separator collisions. Never concatenate feature/kind/source with an ambiguous delimiter. */
export function listingRefKey(ref:ListingRef):string{
  const value=parseListingRef(ref);if(!value)throw new Error('Invalid listing reference');
  return JSON.stringify([value.feature,value.kind,value.sourceId]);
}
export function parseListingMoney(input:unknown):ListingMoney|null{
  const o=obj(input);
  return o&&fields(o,['minor','currency','exponent'])&&typeof o.minor==='string'&&/^(0|[1-9]\d{0,29})$/.test(o.minor)&&typeof o.currency==='string'&&/^[A-Z]{3}$/.test(o.currency)&&integer(o.exponent,0,9)?{minor:o.minor,currency:o.currency,exponent:o.exponent}:null;
}
const compatible=(a:ListingMoney,b:ListingMoney)=>a.currency===b.currency&&a.exponent===b.exponent;
const atLeast=(max:string,min:string)=>max.length>min.length||(max.length===min.length&&max>=min);
export function parseListingPrice(input:unknown,serverTime:string):ListingPrice|null{
  const o=obj(input);
  if(!utc(serverTime)||!o||!fields(o,['kind','amount','max','unit','basis','observedAt','validUntil','indicative','conversion'])||!one(o.kind,PRICE_KINDS)||typeof o.indicative!=='boolean'||!utc(o.observedAt)||time(o.observedAt)>time(serverTime)||!optional(o.validUntil,v=>utc(v)&&time(v)>time(serverTime))||!optional(o.unit,v=>one(v,PRICE_UNITS))||!optional(o.basis,v=>text(v,256)))return null;
  const amount=o.amount===undefined?undefined:parseListingMoney(o.amount);
  const max=o.max===undefined?undefined:parseListingMoney(o.max);
  if(amount===null||max===null)return null;
  const numeric=['exact','from','range','currentBid','free'].includes(o.kind);
  if(numeric!==!!amount||(o.kind==='range')!==!!max||(o.kind==='free'&&amount?.minor!=='0')||(max&&amount&&(!compatible(amount,max)||!atLeast(max.minor,amount.minor))))return null;
  let conversion:ListingPrice['conversion'];
  if(o.conversion!==undefined){
    const x=obj(o.conversion);
    // No range conversion until both range endpoints have a verified conversion representation.
    if(!amount||o.kind==='range'||!x||!fields(x,['amount','rateRef','asOf','expiresAt'])||!token(x.rateRef)||!utc(x.asOf)||!utc(x.expiresAt)||time(x.asOf)>time(serverTime)||time(x.expiresAt)<=time(serverTime))return null;
    const converted=parseListingMoney(x.amount);
    if(!converted||converted.currency===amount.currency||(o.kind==='free'&&converted.minor!=='0'))return null;
    conversion={amount:converted,rateRef:x.rateRef,asOf:x.asOf,expiresAt:x.expiresAt};
  }
  return {kind:o.kind,indicative:o.indicative,observedAt:o.observedAt,...(amount?{amount}:{}),...(max?{max}:{}),...(one(o.unit,PRICE_UNITS)?{unit:o.unit}:{}),...(typeof o.basis==='string'?{basis:o.basis}:{}),...(typeof o.validUntil==='string'?{validUntil:o.validUntil}:{}),...(conversion?{conversion}:{})};
}
export function parseListingMedia(input:unknown,serverTime:string):ListingMedia|null{
  const o=obj(input);
  if(!utc(serverTime)||!o||!fields(o,['id','type','width','height','thumbnailUrl','previewUrl','posterUrl','alt','version','expiresAt','access'])||!token(o.id)||!one(o.type,['image','video'] as const)||!integer(o.width,1,100000)||!integer(o.height,1,100000)||!token(o.version)||!one(o.access,['public','authorized'] as const)||!optional(o.thumbnailUrl,https)||!optional(o.previewUrl,https)||!optional(o.posterUrl,https)||!optional(o.alt,v=>text(v,512))||!optional(o.expiresAt,v=>utc(v)&&time(v)>time(serverTime))||(o.access==='authorized'&&o.expiresAt===undefined)||(!o.thumbnailUrl&&!o.previewUrl&&!o.posterUrl))return null;
  return {id:o.id,type:o.type,width:o.width,height:o.height,version:o.version,access:o.access,...(typeof o.thumbnailUrl==='string'?{thumbnailUrl:o.thumbnailUrl}:{}),...(typeof o.previewUrl==='string'?{previewUrl:o.previewUrl}:{}),...(typeof o.posterUrl==='string'?{posterUrl:o.posterUrl}:{}),...(typeof o.alt==='string'?{alt:o.alt}:{}),...(typeof o.expiresAt==='string'?{expiresAt:o.expiresAt}:{})};
}
/** Structural validation and response-context consistency only. Source/kind admission, actual truth, release, membership, market eligibility and routing are enforced server-side in later packages. */
export function parseDiscoveryListing(input:unknown,context:ListingDecodeContext):DiscoveryListing|null{
  const o=obj(input);
  if(!context||!market(context.marketId)||!utc(context.serverTime)||!o||!fields(o,['ref','sourceRevision','title','summary','categoryIds','merchant','media','price','availability','marketIds','localityLabel','distanceMeters','publishedAt','sourceUpdatedAt','observedAt','validUntil','ratings','activity','offerRef','deadline','target']))return null;
  const ref=parseListingRef(o.ref),target=obj(o.target),targetRef=target&&parseListingRef(target.ref),now=time(context.serverTime);
  if(!ref||!target||!fields(target,['type','ref'])||target.type!=='listing'||!targetRef||listingRefKey(ref)!==listingRefKey(targetRef)||!token(o.sourceRevision)||!text(o.title,512)||!optional(o.summary,v=>text(v,4096))||!unique(o.categoryIds,40,(v):v is string=>token(v))||!unique(o.marketIds,250,market)||!o.marketIds.includes(context.marketId)||!one(o.availability,LISTING_AVAILABILITY)||!utc(o.sourceUpdatedAt)||!utc(o.observedAt)||!utc(o.validUntil)||time(o.sourceUpdatedAt)>time(o.observedAt)||time(o.observedAt)>now||time(o.validUntil)<=now||!optional(o.publishedAt,v=>utc(v)&&time(v)<=now)||!optional(o.deadline,v=>utc(v)&&time(v)>now)||!optional(o.localityLabel,v=>text(v,256))||!optional(o.distanceMeters,v=>integer(v,0,40000000))||!Array.isArray(o.media)||o.media.length>24)return null;
  const media:ListingMedia[]=[],mediaIds=new Set<string>();
  for(const raw of o.media){const item=parseListingMedia(raw,context.serverTime);if(!item||mediaIds.has(item.id))return null;mediaIds.add(item.id);media.push(item);}
  let merchant:DiscoveryListing['merchant'];
  if(o.merchant!==undefined){const m=obj(o.merchant);if(!m||!fields(m,['publicId','displayName','verified'])||!token(m.publicId)||!text(m.displayName,256)||!optional(m.verified,v=>typeof v==='boolean'))return null;merchant={publicId:m.publicId,displayName:m.displayName,...(typeof m.verified==='boolean'?{verified:m.verified}:{})};}
  const price=o.price===undefined?undefined:parseListingPrice(o.price,context.serverTime);if(price===null)return null;
  // A cached listing must expire with the earliest projected price, media or offer boundary.
  const until=time(o.validUntil);
  if(media.some(item=>item.expiresAt!==undefined&&until>time(item.expiresAt))||(price?.validUntil!==undefined&&until>time(price.validUntil))||(price?.conversion&&until>time(price.conversion.expiresAt))||(typeof o.deadline==='string'&&until>time(o.deadline)))return null;
  let ratings:DiscoveryListing['ratings'];
  if(o.ratings!==undefined){const r=obj(o.ratings);if(!r||!fields(r,['subject','value','count'])||!one(r.subject,['listing','merchant'] as const)||typeof r.value!=='number'||!Number.isFinite(r.value)||r.value<0||r.value>5||!integer(r.count,1,Number.MAX_SAFE_INTEGER)||(r.subject==='merchant'&&!merchant))return null;ratings={subject:r.subject,value:r.value,count:r.count};}
  let activity:DiscoveryListing['activity'];
  if(o.activity!==undefined){const x=obj(o.activity);if(!x||!fields(x,['kind','count','asOf'])||!one(x.kind,['sold','booked'] as const)||!integer(x.count,0,Number.MAX_SAFE_INTEGER)||!utc(x.asOf)||time(x.asOf)>now)return null;activity={kind:x.kind,count:x.count,asOf:x.asOf};}
  const offerRef=o.offerRef===undefined?undefined:parseListingRef(o.offerRef);if(offerRef===null)return null;
  return {ref,sourceRevision:o.sourceRevision,title:o.title,categoryIds:[...o.categoryIds],media,availability:o.availability,marketIds:[...o.marketIds],sourceUpdatedAt:o.sourceUpdatedAt,observedAt:o.observedAt,validUntil:o.validUntil,target:{type:'listing',ref:targetRef},...(typeof o.summary==='string'?{summary:o.summary}:{}),...(merchant?{merchant}:{}),...(price?{price}:{}),...(typeof o.localityLabel==='string'?{localityLabel:o.localityLabel}:{}),...(typeof o.distanceMeters==='number'?{distanceMeters:o.distanceMeters}:{}),...(typeof o.publishedAt==='string'?{publishedAt:o.publishedAt}:{}),...(ratings?{ratings}:{}),...(activity?{activity}:{}),...(offerRef?{offerRef}:{}),...(typeof o.deadline==='string'?{deadline:o.deadline}:{})};
}
/** Supply as a validated decoder to the existing Phase 2.2 channel envelope. Editorial, sponsored and category entries have separate owning contracts. */
export function parseListingEntry(input:unknown,context:ListingDecodeContext):ListingEntry|null{
  const o=obj(input);if(!o||!fields(o,['type','entryId','listing'])||o.type!=='listing'||!token(o.entryId,CHANNEL_MAX_ENTRY_ID_LENGTH))return null;
  const listing=parseDiscoveryListing(o.listing,context);return listing&&o.entryId===listingRefKey(listing.ref)?{type:'listing',entryId:o.entryId,listing}:null;
}
