// Pure shared contract. Sample records never carry real UUIDs or leave the visual preview.
export type KonsoStatus='filling'|'filled'|'departed'|'arrived';
export type KonsoRoute={country:string|null;region:string|null;shipping_mode:string|null;delivery:string|null};
export type KonsoContainer=KonsoRoute&{id:string;number:string;status:KonsoStatus;capacity_cbm:number|null;loaded_cbm:number|null;allocated_cbm:number|null;my_loaded_cbm:number|null;my_allocated_cbm:number|null;package_count:number;order_ids:string[];fill_deadline_at?:string|null;cutoff_at:string|null;departure_at:string|null};
export type KonsoBooking=KonsoRoute&{id:string;purchased_cbm:number;unassigned_cbm:number;tracking_due_at:string|null;ready_count:number;package_count:number;payment_count:number};
export type KonsoOffer=KonsoRoute&{id:string;number:string;fill_deadline_at?:string|null;cutoff_at:string;departure_at:string;allocated_percent:number|null;capacity_cbm:number;allocated_cbm:number;loaded_cbm:number;my_allocated_cbm:number;my_loaded_cbm:number;bookable_cbm:0;booking_status:'closed'};
export type KonsoPackage={id:string;reference:string;description:string|null;cbm:number;state:'staged'|'loaded'};
export type KonsoSummary={purchased_cbm:number;allocated_cbm:number;loaded_cbm:number;unassigned_cbm:number};
export type KonsoSnapshot={summary:KonsoSummary|null;containers:KonsoContainer[];unassigned:KonsoBooking[];offers:KonsoOffer[];allocation_reconciled:boolean};
export type KonsoApi={snapshot:(owner:string)=>Promise<KonsoSnapshot>;packages:(owner:string,container:string,offset:number)=>Promise<KonsoPackage[]>};
export type KonsoAction={kind:'book'|'load'|'warehouse'|'shipments'|'support';orderId?:string;pieceId?:string;route?:KonsoRoute;reference?:string;subject?:string;preview?:boolean;container?:KonsoContainer};
export const PAGE_SIZE=30;
export function summaryFromHome(progress:{reservedCbm:number;allocatedCbm:number;loadedCbm:number}|null):KonsoSummary|null {
 if(!progress)return null;
 const {reservedCbm:purchased_cbm,allocatedCbm:allocated_cbm,loadedCbm:loaded_cbm}=progress;
 if(![purchased_cbm,allocated_cbm,loaded_cbm].every(n=>Number.isFinite(n)&&n>=0)||loaded_cbm>allocated_cbm||allocated_cbm>purchased_cbm+0.0000005)return null;
 return {purchased_cbm,allocated_cbm,loaded_cbm,unassigned_cbm:Math.max(0,purchased_cbm-allocated_cbm)};
}
export function summariesAgree(a:KonsoSummary|null,b:KonsoSummary|null){return !!a&&!!b&&(['purchased_cbm','allocated_cbm','loaded_cbm','unassigned_cbm'] as const).every(k=>Math.abs(a[k]-b[k])<=0.0000005);}

export const emptyKonso:KonsoSnapshot={summary:null,containers:[],unassigned:[],offers:[],allocation_reconciled:true};
export const isUuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const vol=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const str=(v:unknown):v is string=>typeof v==='string'&&v.length>0;
const optionalDate=(v:unknown)=>v===null||str(v)&&Number.isFinite(Date.parse(v));
const routeValid=(r:any)=>r&&[r.country,r.region,r.shipping_mode,r.delivery].every(x=>x===null||str(x));
export function parseSnapshot(value:unknown):KonsoSnapshot {
 const x=value as KonsoSnapshot;if(!x||!Array.isArray(x.containers)||!Array.isArray(x.unassigned)||!Array.isArray(x.offers)||typeof x.allocation_reconciled!=='boolean')throw Error('Invalid consolidation snapshot');
 if(x.summary&&(![x.summary.purchased_cbm,x.summary.allocated_cbm,x.summary.loaded_cbm,x.summary.unassigned_cbm].every(vol)||x.summary.loaded_cbm>x.summary.allocated_cbm||x.summary.allocated_cbm>x.summary.purchased_cbm+.0000005||Math.abs(x.summary.purchased_cbm-x.summary.allocated_cbm-x.summary.unassigned_cbm)>.0000005))throw Error('Invalid space summary');
 if(x.containers.some(c=>!isUuid(c.id)||!str(c.number)||!['filling','filled','departed','arrived'].includes(c.status)||!routeValid(c)||!Number.isSafeInteger(c.package_count)||c.package_count<0||!Array.isArray(c.order_ids)||!c.order_ids.every(isUuid)||!optionalDate(c.cutoff_at)||!optionalDate(c.departure_at)||![c.capacity_cbm,c.loaded_cbm,c.allocated_cbm,c.my_loaded_cbm,c.my_allocated_cbm].every(v=>v===null||vol(v))|| (c.loaded_cbm!==null&&(c.capacity_cbm!==68||c.my_loaded_cbm===null||c.my_allocated_cbm===null||c.my_loaded_cbm>c.loaded_cbm||c.my_loaded_cbm>c.my_allocated_cbm||c.loaded_cbm>68))|| (c.allocated_cbm!==null&&(c.capacity_cbm!==68||c.loaded_cbm===null||c.loaded_cbm>c.allocated_cbm||c.allocated_cbm>68))))throw Error('Invalid container data');
 if(x.unassigned.some(b=>!isUuid(b.id)||!routeValid(b)||!vol(b.purchased_cbm)||!vol(b.unassigned_cbm)||b.unassigned_cbm>b.purchased_cbm||!optionalDate(b.tracking_due_at)||![b.ready_count,b.package_count,b.payment_count].every(v=>Number.isSafeInteger(v)&&v>=0)))throw Error('Invalid booking data');
 if(x.offers.some(o=>o.capacity_cbm!==68||o.booking_status!=='closed'||o.bookable_cbm!==0||
  ![o.allocated_cbm,o.loaded_cbm,o.my_allocated_cbm,o.my_loaded_cbm].every(vol)||
  o.allocated_cbm>o.capacity_cbm||o.loaded_cbm>o.allocated_cbm||o.my_allocated_cbm>o.allocated_cbm||
  o.my_loaded_cbm>o.my_allocated_cbm||o.my_loaded_cbm>o.loaded_cbm||!isUuid(o.id)||!str(o.number)||!routeValid(o)||!str(o.cutoff_at)||!str(o.departure_at)||!optionalDate(o.cutoff_at)||!optionalDate(o.departure_at)||Date.parse(o.cutoff_at)>Date.parse(o.departure_at)||!(o.allocated_percent===null||vol(o.allocated_percent)&&o.allocated_percent<=100)))throw Error('Invalid availability data');
 return x;
}
export function parsePackages(value:unknown):KonsoPackage[]{if(!Array.isArray(value)||value.length>PAGE_SIZE||value.some(p=>!isUuid(p.id)||!str(p.reference)||!vol(p.cbm)||!['staged','loaded'].includes(p.state)||!(p.description===null||typeof p.description==='string')))throw Error('Invalid package list');return value;}
export function filterContainers(s:KonsoSnapshot,tab:'active'|'unassigned'|'completed'|'available'){return s.containers.filter(c=>tab==='active'?c.status!=='arrived':tab==='completed'?c.status==='arrived':false);}
export function occupancy(c:KonsoContainer){if(c.capacity_cbm!==68||c.loaded_cbm===null||c.my_loaded_cbm===null||c.my_allocated_cbm===null)return null;return {cap:68,loaded:c.loaded_cbm,own:c.my_loaded_cbm,other:c.loaded_cbm-c.my_loaded_cbm,free:68-c.loaded_cbm,percent:c.loaded_cbm/68*100};}
export function routeFor(c:KonsoRoute):KonsoRoute{return {country:c.country,region:c.region,shipping_mode:c.shipping_mode,delivery:c.delivery};}
const demoRoute={country:'HT',region:'PAP',shipping_mode:'LCL',delivery:'pickup'};
export const fixtureKonso:KonsoSnapshot={
 summary:{purchased_cbm:3,allocated_cbm:2.5,loaded_cbm:2.15,unassigned_cbm:.5},allocation_reconciled:true,
 containers:[
  {...demoRoute,id:'sample-kon-so-28',number:'KNS-40HQ-0028',status:'filling',capacity_cbm:68,loaded_cbm:54.4,allocated_cbm:57.8,my_loaded_cbm:1.8,my_allocated_cbm:2.1,package_count:12,order_ids:['sample-booking-28'],cutoff_at:'2027-01-10T12:00:00Z',departure_at:'2027-01-15T12:00:00Z'},
  {...demoRoute,country:'DO',region:'OTHER',id:'sample-kon-so-31',number:'KNS-40HQ-0031',status:'filling',capacity_cbm:68,loaded_cbm:27.2,allocated_cbm:32.4,my_loaded_cbm:.35,my_allocated_cbm:.4,package_count:3,order_ids:['sample-booking-31'],cutoff_at:'2027-01-20T12:00:00Z',departure_at:'2027-01-26T12:00:00Z'},
  {...demoRoute,id:'sample-kon-so-19',number:'KNS-40HQ-0019',status:'arrived',capacity_cbm:68,loaded_cbm:68,allocated_cbm:68,my_loaded_cbm:1.2,my_allocated_cbm:1.2,package_count:8,order_ids:['sample-booking-19'],cutoff_at:'2026-10-10T12:00:00Z',departure_at:'2026-10-16T12:00:00Z'}
 ],
 unassigned:[{...demoRoute,id:'sample-booking-42',purchased_cbm:.5,unassigned_cbm:.5,tracking_due_at:'2027-01-08T12:00:00Z',ready_count:0,package_count:0,payment_count:0}],
 offers:[{...demoRoute,id:'sample-offer-58',number:'KNS-40HQ-0058',cutoff_at:'2027-01-25T12:00:00Z',departure_at:'2027-01-31T12:00:00Z',allocated_percent:82,capacity_cbm:68,allocated_cbm:55.76,loaded_cbm:52,my_allocated_cbm:0,my_loaded_cbm:0,bookable_cbm:0,booking_status:'closed'}]
};
export const fixtureSpaceBreakdown={sent:2.7,warehouseOrTransit:.2,notSent:.3} as const;
export function fixturePackages(c:KonsoContainer):KonsoPackage[]{
 const count=c.package_count,total=Math.round((c.my_allocated_cbm??0)*1000),loaded=Math.round((c.my_loaded_cbm??0)*1000);
 if(!count)return [];
 const loadedCount=loaded===total?count:loaded===0?0:Math.max(1,Math.min(count-1,Math.round(count*loaded/total)));
 const stagedCount=count-loadedCount,split=(n:number,k:number,i:number)=>k?Math.floor(n/k)+(i<n%k?1:0):0;
 const suffix=c.number.slice(-4);
 return Array.from({length:count},(_,i)=>({id:'sample-piece-'+suffix+'-'+(i+1),reference:'WTX-'+suffix+'-'+String(i+1).padStart(3,'0'),description:['Home goods','Clothing','Accessories'][i%3],cbm:(i<loadedCount?split(loaded,loadedCount,i):split(total-loaded,stagedCount,i-loadedCount))/1000,state:i<loadedCount?'loaded':'staged'}));
}
