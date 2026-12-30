export type Kind='smart'|'buy';
export const SERVICE_CODES=['find_product','find_supplier','negotiate','check_supplier','manufacturer','sample','private_label'] as const;
export type ServiceCode=typeof SERVICE_CODES[number];
export type Status='submitted'|'in_review'|'needs_information'|'quoted'|'quote_selected'|'declined'|'cancelled';
export type Photo={uri:string;base64:string;key:string};
export type Item={title:string;source:string;quantity:number|null;service_code?:ServiceCode;specifications:string;budget:string;platform:string;photo?:Photo;photo_path?:string|null};
export type ExternalDestination={name:string;phone:string;province:string;city:string;address:string;customer_code:string};
export type DeliveryMode='konsoliss'|'external_china';
export const emptyExternal:ExternalDestination={name:'',phone:'',province:'',city:'',address:'',customer_code:''};
export const validExternal=(d:ExternalDestination)=>d.name.trim().length>=2&&d.phone.trim().length>=6&&d.province.trim().length>=2&&d.city.trim().length>=2&&d.address.trim().length>=10;
export type WorkState='not_started'|'researching'|'sample_ordered'|'research_completed'|'purchasing'|'supplier_change'|'supplier_ordered'|'inbound'|'warehouse_received'|'external_dispatched'|'external_delivered'|'refund_review'|'closed';
export type Request={id:string;customer_id:string;kind:Kind;items:Item[];destination:string;notes:string;delivery_mode?:DeliveryMode;external_destination?:ExternalDestination|null;work_state?:WorkState;research_started_at?:string|null;external_verified_at?:string|null;fulfillment_route?:string|null;fulfillment_warehouse_id?:string|null;supplier_order_reference?:string|null;expected_pieces?:number|null;external_tracking?:string|null;status:Status;revision:number;selected_offer_id:string|null;created_at:string;updated_at:string};
export type QuoteLine={index:number;title:string;supplier_url:string;sku:string;quantity:number;source_price:string;usd_cents:number};
export type Offer={id:string;request_id:string;title:string;offer_kind?:'merchandise'|'service'|'sample';withdrawn_at?:string|null;lines:QuoteLine[];items_usd_cents:number;domestic_usd_cents:number;service_usd_cents:number;total_usd_cents:number;fx_note:string;verification_note:string;expires_at:string;created_at:string};
export type Message={read_at?:string|null;recalled_at?:string|null;reply_to_id?:string|null;id:string;sender_kind:'customer'|'staff';body:string;created_at:string};
export type Pricing={revision:number;commission_bps:number;minimum_cents:number;wallet_enabled:boolean;extraction_enabled:boolean};
export type Payment={request_id:string;offer_id:string;amount_cents:number;status:'awaiting_payment'|'paid'|'cancelled'|'refunded'|'partially_refunded';effective_offer_id?:string|null;effective_amount_cents?:number|null;refunded_cents?:number;wallet_transaction_id:string|null;refund_transaction_id:string|null};
export function commissionCents(items:number,pricing:Pricing){
 if(!Number.isSafeInteger(items)||items<1||items>1000000000||
    !Number.isInteger(pricing.commission_bps)||pricing.commission_bps<0||pricing.commission_bps>10000||
    !Number.isInteger(pricing.minimum_cents)||pricing.minimum_cents<0||pricing.minimum_cents>100000)return NaN;
 return Math.max(pricing.minimum_cents,Math.floor((items*pricing.commission_bps+5000)/10000));
}
export function sourcingCents(raw:string){
 const match=/^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(raw.trim());
 return match?Number(match[1])*100+Number((match[2]??'').padEnd(2,'0')):NaN;
}
export type Finding={id:string;request_id:string;kind:'report'|'video';remarks:string;object_path:string|null;status:'draft'|'published'|'withdrawn';created_at:string;published_at:string|null};
export type SupplierChange={id:string;request_id:string;prior_offer_id:string;revised_offer_id:string|null;reason:string;status:'awaiting_quote'|'awaiting_approval'|'approved_pending_payment'|'approved'|'rejected'|'superseded';old_total_cents:number;new_total_cents:number|null;delta_cents:number|null;created_at:string};
export type RefundReview={no_match_fee_cents?:number|null;id:string;request_id:string;reason:string;status:'pending'|'approved'|'declined';decision_reason:string|null;refund_cents:number|null;created_at:string};
export type ParcelLink={piece_id:string;request_id:string;created_at:string};
export type LookupResult={status:'manual'|'pending'|'found';reason?:string;product?:{title:string;source_id:string;platform:string;currency?:string;price?:string}};
export type Detail={older?:boolean;request:Request;offers:Offer[];messages:Message[];photos:Record<string,string>;payment?:Payment|null;pricing?:Pricing|null;findings?:Finding[];changes?:SupplierChange[];refunds?:RefundReview[];parcels?:ParcelLink[]};
// The recommendation surface is reference-only, never a supplier quote or availability promise.
export type RecommendationMarket={id:string;name:string};
export type ReferenceTier={minimum_quantity:number;unit_price_minor:number};
type ReferenceSku={name:string;available:boolean;stock?:number;price_minor:number;option_values?:Record<string,string>|null;display_option_values?:Record<string,string>|null;display_name?:string};
export type PublishedReference={id:string;title:string;merchant_name:string;currency:string;price_minor:number;category?:string;display_category?:string;description?:string;quantity_minimum_order?:number;quantity_price_scope?:'product'|'sku';quantity_price_tiers?:ReferenceTier[];weight_grams?:number|null;skus?:ReferenceSku[]};
export type Recommendation={id:string;title:string;merchant:string;currency:string;priceMinor:number;minimumOrder:number;imageUrl:string;category?:string;description?:string;weightGrams?:number;quantityScope?:'product'|'sku';tiers?:ReferenceTier[];available?:boolean;variantPrice?:[number,number];optionAxes?:Record<string,string[]>;legacyOptions?:string[]};
const positiveInteger=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0;
export const referenceAvailable=(s:ReferenceSku)=>s.available&&(s.stock==null||s.stock>0);
export function publishedRecommendation(p:PublishedReference,imageUrl:string):Recommendation{
 const variants=(p.skus??[]).filter(referenceAvailable);
 const prices=variants.map(s=>s.price_minor).filter(positiveInteger);
 const tiers=(p.quantity_price_tiers??[]).filter(t=>positiveInteger(t.minimum_quantity)&&positiveInteger(t.unit_price_minor)).slice().sort((a,b)=>a.minimum_quantity-b.minimum_quantity);
 const axes=new Map<string,Set<string>>(),legacy=new Set<string>();
 for(const s of variants){
  const values=s.display_option_values&&Object.keys(s.display_option_values).length?s.display_option_values:s.option_values;
  let described=false;
  for(const [key,value] of Object.entries(values??{})){if(typeof value!=='string'||!key.trim()||!value.trim())continue;described=true;const existing=axes.get(key)??new Set<string>();existing.add(value);axes.set(key,existing);}
  const name=s.display_name||s.name;
  if(!described&&name&&name.toLowerCase()!=='standard')legacy.add(name);
 }
 return {id:p.id,title:p.title,merchant:p.merchant_name,currency:p.currency,priceMinor:p.price_minor,minimumOrder:positiveInteger(p.quantity_minimum_order)?p.quantity_minimum_order:tiers[0]?.minimum_quantity??1,imageUrl,category:p.display_category||p.category||undefined,description:p.description?.trim()||undefined,weightGrams:positiveInteger(p.weight_grams)?p.weight_grams:undefined,quantityScope:p.quantity_price_scope,tiers,available:variants.length>0,variantPrice:prices.length?[Math.min(...prices),Math.max(...prices)]:undefined,optionAxes:Object.fromEntries([...axes].map(([k,v])=>[k,[...v]])),legacyOptions:[...legacy]};
}
export const REFERENCE_TOP_THRESHOLD=500;
export const shouldShowReferenceTop=(offset:number)=>offset>REFERENCE_TOP_THRESHOLD;
export function referenceComparisonRows(products:readonly Recommendation[],label:(key:string)=>string){
 const price=(r:Recommendation,n:number)=>r.currency+' '+(n/100).toFixed(2);
 const missing=label('compareNotListed'),none=label('compareNoTiers');
 const row=(key:string,read:(r:Recommendation)=>string|undefined)=>({key,title:label(key),values:products.map(p=>read(p)||missing)});
 const rows=[
  row('compareUnitPrice',r=>r.variantPrice?(r.variantPrice[0]===r.variantPrice[1]?price(r,r.variantPrice[0]):price(r,r.variantPrice[0])+' – '+price(r,r.variantPrice[1])):price(r,r.priceMinor)),
  row('minimumOrder',r=>String(r.minimumOrder)),
  row('compareAvailability',r=>r.available==null?undefined:label(r.available?'compareAvailable':'compareUnavailable')),
  row('compareSeller',r=>r.merchant),
  row('compareCategory',r=>r.category),
  row('compareQuantityScope',r=>r.quantityScope?label(r.quantityScope==='product'?'compareMixed':'compareSameSku'):undefined),
  row('compareWholesale',r=>r.tiers?.length?r.tiers.map((tier,i)=>{const next=r.tiers?.[i+1]?.minimum_quantity;return (next?String(tier.minimum_quantity)+'–'+String(next-1):String(tier.minimum_quantity)+'+')+' · '+price(r,tier.unit_price_minor);}).join('\n'):r.tiers?none:undefined),
 ];
 const axes=[...new Set(products.flatMap(r=>Object.keys(r.optionAxes??{})))];
 for(const axis of axes)rows.push({key:'axis:'+axis,title:axis,values:products.map(r=>r.optionAxes?.[axis]?.join(', ')||missing)});
 if(products.some(r=>r.legacyOptions?.length))rows.push(row('spec',r=>r.legacyOptions?.join(', ')));
 if(!axes.length&&!products.some(r=>r.legacyOptions?.length))rows.push(row('spec',()=>undefined));
 rows.push(row('compareWeight',r=>r.weightGrams!=null?String(r.weightGrams)+' g':undefined),row('compareDescription',r=>r.description));
 return rows;
}
export const activeComparableOffers=(offers:readonly Offer[],now=Date.now())=>offers.filter(o=>!o.withdrawn_at&&Date.parse(o.expires_at)>now);
export const REQUEST_PAGE_SIZE=50;
export function requestPage(rows:Request[],offset:number,prev:Request[]=[]){
 if(!Array.isArray(rows)||rows.some(row=>!row?.id||!Array.isArray(row.items)))throw Error('Request list unavailable');
 const page=rows.slice(0,REQUEST_PAGE_SIZE);
 const merged=new Map(prev.map(row=>[row.id,row]));
 for(const row of page)merged.set(row.id,row);
 return {rows:[...merged.values()],next:rows.length>REQUEST_PAGE_SIZE?offset+page.length:null};
}
export type SourcingApi={watch?:(id:string,refresh:()=>void)=>()=>void;
 markets?:(account?:string|null)=>Promise<RecommendationMarket[]>;
 recommendations?:(marketId:string,query:string,account?:string|null)=>Promise<Recommendation[]>;
 list:(account?:string|null,offset?:number,kind?:Kind|'all')=>Promise<Request[]>; detail:(id:string,account?:string|null,pages?:number)=>Promise<Detail>;
 submit:(key:string,kind:Kind,items:Item[],destination:string,notes:string,account?:string|null,delivery?:{mode:DeliveryMode;address:ExternalDestination|null})=>Promise<Request>;
 chatAction?:(id:string,action:'read'|'recall',ids:string[],account?:string|null)=>Promise<void>;
 message:(id:string,key:string,body:string,account?:string|null,replyTo?:string)=>Promise<void>;
 transition:(id:string,revision:number,action:'select_offer'|'cancel',offer:string|null,account?:string|null)=>Promise<void>;
 requestRefund:(id:string,revision:number,reason:string,account?:string|null)=>Promise<void>;
 decideChange:(id:string,revision:number,change:string,action:'approve'|'reject',account?:string|null)=>Promise<void>;
 videoUrl:(request:string,finding:string,account?:string|null)=>Promise<string>;
 lookup:(link:string,account?:string|null)=>Promise<LookupResult>;
 pickPhoto:()=>Promise<Photo|null>;
};
export const freshKey=()=> 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,key=>{const n=Math.floor(Math.random()*16);return (key==='x'?n:(n&3)|8).toString(16);});
export const money=(cents:number,locale='en')=>!Number.isSafeInteger(cents)?'—':'USD $'+(cents/100).toLocaleString(locale,{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:false});
export const offerForNotice=(requestId:string,offerId:string,offers:readonly Offer[])=>offers.find(o=>o.request_id===requestId&&o.id===offerId)??null;
export const validQuantity=(q:string)=>/^\d{1,5}$/.test(q)&&Number(q)>=1&&Number(q)<=10000;
export const validSmartBrief=(title:string,requirements:string,quantity:string)=>title.trim().length>0&&title.trim().length<=160&&requirements.trim().length>=10&&requirements.trim().length<=2000&&(!quantity.trim()||validQuantity(quantity.trim()));
export const terminal=(s:Status)=>s==='cancelled'||s==='declined';
export const canSelect=(request:Request,offer:Offer,now=Date.now())=>request.status==='quoted'&&validOfferAmounts(request,offer)&&!offer.withdrawn_at&&Date.parse(offer.expires_at)>now;
export const isReferenceLink=(s:string)=>/^https?:\/\/|^www\.|(?:m\.tb\.cn|qr\.1688\.com|taobao\.com|tmall\.com|1688\.com)\//i.test(s);
export const previewSourcingApi:SourcingApi={list:async()=>[],detail:async()=>{throw Error('Preview only')},submit:async()=>{throw Error('Preview only')},message:async()=>{throw Error('Preview only')},transition:async()=>{throw Error('Preview only')},requestRefund:async()=>{throw Error('Preview only')},decideChange:async()=>{throw Error('Preview only')},videoUrl:async()=>{throw Error('Preview only')},lookup:async()=>({status:'manual'}),pickPhoto:async()=>null};

// Prices here are frozen offer amounts. Never reprice an existing offer at today's commission.
export function validOfferAmounts(request:Request,offer:Offer):boolean {
 if(!request?.id||!offer?.id||offer.request_id!==request.id||!Array.isArray(offer.lines)||
    !Array.isArray(request.items)||!request.items.length||!Number.isFinite(Date.parse(offer.expires_at)))return false;
 const {items_usd_cents:items,domestic_usd_cents:delivery,service_usd_cents:fee,total_usd_cents:total}=offer;
 if(![items,delivery,fee,total].every(n=>Number.isSafeInteger(n)&&n>=0)||total<=0||total!==items+delivery+fee)return false;
 if(offer.offer_kind==='service')return request.kind==='smart'&&offer.lines.length===0&&items===0&&delivery===0;
 if(!offer.lines.length||offer.lines.length!==request.items.length)return false;
 const seen=new Set<number>();let subtotal=0;
 for(const line of offer.lines){
  if(!line||!Number.isInteger(line.index)||seen.has(line.index)||!Number.isSafeInteger(line.usd_cents)||line.usd_cents<=0||
     !Number.isInteger(line.quantity)||line.quantity<1||line.quantity>10000)return false;
  const item=request.items[line.index];
  if(!item||(item.quantity!==line.quantity&&!(offer.offer_kind==='sample'&&item.service_code==='sample'&&item.quantity==null)))return false;
  seen.add(line.index);subtotal+=line.usd_cents;
 }
 return subtotal===items;
}

export function currentRevision(request:Request|undefined,offer:Offer|undefined,payment:Payment|null|undefined,change:SupplierChange|undefined,now=Date.now()){
 if(!request||request.status!=='quote_selected'||request.work_state!=='supplier_change'||!offer||!payment||!change||
    !validOfferAmounts(request,offer)||offer.withdrawn_at||!(Date.parse(offer.expires_at)>now)||
    payment.request_id!==request.id||change.request_id!==request.id||
    !change.prior_offer_id||change.prior_offer_id!==request.selected_offer_id||change.prior_offer_id===offer.id||
    change.revised_offer_id!==offer.id||change.new_total_cents!==offer.total_usd_cents||
    !Number.isSafeInteger(change.old_total_cents)||change.old_total_cents<=0||
    change.delta_cents!==offer.total_usd_cents-change.old_total_cents)return false;
 if(payment.status!=='paid'&&payment.status!=='awaiting_payment')return false;
 if((payment.effective_offer_id??payment.offer_id)!==change.prior_offer_id||
    (payment.effective_amount_cents??payment.amount_cents)!==change.old_total_cents)return false;
 return change.status==='awaiting_approval'||(change.status==='approved_pending_payment'&&payment.status==='paid'&&change.delta_cents!==0);
}

export function checkoutQuoteValid(request?:Request,offer?:Offer,payment?:Payment|null,now=Date.now(),adjustment?:SupplierChange){
 if(adjustment)return adjustment.status==='approved_pending_payment'&&currentRevision(request,offer,payment,adjustment,now);
 return !!(request&&offer&&payment&&request.status==='quote_selected'&&request.work_state!=='supplier_change'&&
   payment.status==='awaiting_payment'&&request.selected_offer_id===offer.id&&validOfferAmounts(request,offer)&&
   payment.request_id===request.id&&payment.offer_id===offer.id&&payment.amount_cents===offer.total_usd_cents&&
   !offer.withdrawn_at&&Date.parse(offer.expires_at)>now);
}
