export type HubPage='home'|'messages'|'notifications'|'requests'|'payments'|'documents'|'addresses'|'claims'|'support'|'activity'|'search';
export type HubTarget={kind:'bookings'|'sourcing'|'sourcingMessage'|'shipment'|'warehouse'|'support'|'ticket'|'notice'|'document'|'none';id?:string;offerId?:string;bookingKind?:'order'|'quote'|'draft';subject?:string};
export type HubRecord={physicalCbm?:number;deadline?:number;id:string;title:string;detail?:string;status?:string;date?:string;amount?:string;target:HubTarget;unread?:boolean;reference?:string;titleKey?:string;noticeId?:string;due?:string;direction?:string;originalAmount?:string;refundedAmount?:string};
export type HubMessage={older?:boolean;read_at?:string|null;recalled_at?:string|null;reply_to_id?:string|null;original?:boolean;id:string;body:string;mine:boolean;date:string};
export type PaymentScope='wallet'|'records';
export type PaymentSource='wallet'|'bookings'|'sourcing';
export type PaymentCursor={date:string;id:string};
export type PaymentCursors=Partial<Record<PaymentSource,PaymentCursor|null>>;
export type HubPaymentPage={rows:HubRecord[];next:PaymentCursors;partial:boolean};
export const firstPaymentPage=(scope:PaymentScope):PaymentCursors=>scope==='wallet'?{wallet:null}:{bookings:null,sourcing:null};
export const paymentPageSize=100;
export type HubData={olderSections?:HubPage[];unreadMessages?:number;counts:{active:number;pending:number;completed:number}|null;unread:number|null;actions:HubRecord[];messages:HubRecord[];notifications:HubRecord[];requests:HubRecord[];payments:HubRecord[];paymentRecords:HubRecord[];paymentNext:{wallet:PaymentCursors;records:PaymentCursors};documents:HubRecord[];addresses:HubRecord[];claims:HubRecord[];support:HubRecord[];activity:HubRecord[];bookings:HubRecord[];errors:string[]};
export type HubApi={watch?:(id:string,refresh:()=>void)=>()=>void;notice?:(owner:string|null,id:string,locale?:string)=>Promise<HubRecord>;load:(owner:string|null,locale?:string,windows?:Record<string,number>)=>Promise<HubData>;loadPayments:(owner:string|null,scope:PaymentScope,cursors:PaymentCursors)=>Promise<HubPaymentPage>;readNotice:(owner:string|null,id:string)=>Promise<void>;thread:(owner:string|null,id:string,pages?:number,locale?:string)=>Promise<HubMessage[]>;chatAction?:(owner:string|null,id:string,action:'read'|'recall',ids:string[])=>Promise<void>;reply:(owner:string|null,id:string,body:string,key:string,replyTo?:string)=>Promise<void>;createTicket:(owner:string|null,subject:string,body:string,key:string)=>Promise<void>;documentUrl?:(owner:string|null,id:string)=>Promise<string>};
export const emptyHub=():HubData=>({counts:null,unread:null,actions:[],messages:[],notifications:[],requests:[],payments:[],paymentRecords:[],paymentNext:{wallet:{},records:{}},documents:[],addresses:[],claims:[],support:[],activity:[],bookings:[],errors:[]});
export const hubKey=()=> 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const n=Math.floor(Math.random()*16);return(c==='x'?n:(n&3)|8).toString(16)});
export const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
export const orderActive=['reserved','held','fulfilling','ready'];
export const quotePending=['submitted','in_review','more_info','approved','accepted_awaiting_checkout'];
export const short=(id:string)=>id.slice(0,8).toUpperCase();
export const amount=(cents:unknown)=>typeof cents==='number'&&Number.isFinite(cents)?'USD '+(cents/100).toFixed(2):undefined;
export const ordered=(rows:HubRecord[])=>[...rows].sort((a,b)=>(b.date??'').localeCompare(a.date??'')||b.id.localeCompare(a.id));
export function searchHub(data:HubData,query:string):HubRecord[]{const q=query.trim().toLowerCase();if(!q)return[];const rows=[...data.bookings,...data.requests,...data.messages,...data.notifications,...data.documents,...data.payments,...data.paymentRecords,...data.claims,...data.support,...data.addresses];return [...new Map(rows.filter(r=>[r.title,r.detail,r.reference,r.status,r.amount,r.originalAmount,r.refundedAmount,r.id].join(' ').toLowerCase().includes(q)).map(r=>[r.id,r])).values()];}
// Merge by stable source-qualified record ID, never add ledger amounts together.
export function mergePaymentRows(existing:HubRecord[],incoming:HubRecord[]):HubRecord[]{return ordered([...new Map([...existing,...incoming].map(r=>[r.id,r])).values()]);}
export function cursorFilter(cursor:PaymentCursor,dateColumn:'created_at'|'paid_at',idColumn:'id'|'request_id'):string{
 if(!uuid(cursor.id)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(cursor.date)||!Number.isFinite(Date.parse(cursor.date)))throw Error('Invalid payment cursor');
 return dateColumn+'.lt.'+cursor.date+',and('+dateColumn+'.eq.'+cursor.date+','+idColumn+'.lt.'+cursor.id+')';
}
export const paymentMonth=(r:HubRecord)=>r.date?.slice(0,7)??'';
export function readNoticeInData(data:HubData,id:string):HubData{
 const wasUnread=data.notifications.some(r=>r.noticeId===id&&r.unread);
 const read=(rows:HubRecord[])=>rows.map(r=>r.noticeId===id?{...r,unread:false}:r);
 return {...data,unread:data.unread===null?null:Math.max(0,data.unread-(wasUnread?1:0)),notifications:read(data.notifications),activity:read(data.activity)};
}
export function noticeTarget(n:{notification_type?:string|null;metadata?:Record<string,unknown>|null}):HubTarget{
 const m=n.metadata??{};
 if(n.notification_type==='konsoliss_shipment_status')return uuid(m.container_id)?{kind:'shipment',id:m.container_id}:{kind:'none'};
 if(n.notification_type==='konsoliss_sourcing_updated'){
  if(!uuid(m.request_id))return {kind:'none'};
  if(!Object.hasOwn(m,'offer_id'))return {kind:'sourcing',id:m.request_id};
  return uuid(m.offer_id)?{kind:'sourcing',id:m.request_id,offerId:m.offer_id}:{kind:'none'};
 }
 if(uuid(m.piece_id))return {kind:'warehouse',id:m.piece_id};
 if(uuid(m.request_id)&&n.notification_type==='konsoliss_sourcing_message')return {kind:'sourcingMessage',id:m.request_id};
 if(uuid(m.request_id)&&String(n.notification_type??'').toLowerCase().includes('sourcing'))return {kind:'sourcing',id:m.request_id};
 if(uuid(m.konsoliss_ticket_id))return {kind:'ticket',id:m.konsoliss_ticket_id};
 if(uuid(m.konsoliss_document_id))return {kind:'document',id:m.konsoliss_document_id};
 if(uuid(m.order_id))return {kind:'bookings',id:m.order_id,bookingKind:'order'};
 if(uuid(m.quote_id))return {kind:'bookings',id:m.quote_id,bookingKind:'quote'};
 return {kind:'none'};
}
export const fixtureHub:HubData={...emptyHub(),counts:{active:3,pending:1,completed:8},unread:2,actions:[{id:'a1',titleKey:'actionTracking',title:'Submit carrier tracking',detail:'Booking KS-1024',status:'Tracking required',target:{kind:'warehouse',id:'fixture-piece'}},{id:'a2',titleKey:'actionSourcing',title:'Review sourcing quotation',detail:'Smart Sourcing SS-1028',status:'Awaiting approval',target:{kind:'sourcing',id:'fixture-sourcing'}},{id:'a3',titleKey:'actionFee',title:'Outstanding warehouse fee',detail:'Package PK-1042',amount:'USD 12.00',target:{kind:'warehouse',id:'fixture-piece'}}],messages:[{id:'fixture-sourcing',title:'Sourcing agent',detail:'Quotation for your request',date:'2026-12-28T09:00:00Z',target:{kind:'sourcingMessage',id:'fixture-sourcing'}},{id:'ticket-example',title:'Konsoliss support',detail:'Warehouse delivery question',target:{kind:'ticket',id:'ticket-example'}}],notifications:[{id:'n1',title:'Package received at warehouse',detail:'Guangzhou',date:'2026-12-28T08:00:00Z',unread:true,target:{kind:'warehouse',id:'fixture-piece'}},{id:'n2',title:'Quotation available',detail:'Smart Sourcing',unread:true,target:{kind:'sourcing',id:'fixture-sourcing'}}],requests:[{id:'r1',title:'Smart sourcing',detail:'Sample inspection',status:'quoted',target:{kind:'sourcing',id:'fixture-sourcing'}}],payments:[{id:'p1',title:'Shared space booking',amount:'USD 130.00',direction:'debit',date:'2026-12-28T08:00:00Z',status:'completed',target:{kind:'none'}}],paymentRecords:[{id:'booking-fixture',title:'Booking KS-1024',titleKey:'bookingPayment',reference:'KS-1024',amount:'USD 130.00',date:'2026-12-28T08:00:00Z',status:'reserved',target:{kind:'bookings'}}],documents:[{id:'d1',title:'Booking record KS-1024',detail:'Shared space · 0.2 CBM',target:{kind:'bookings'}}],addresses:[{id:'ad1',title:'Guangzhou warehouse',detail:'Illustrative receiving address',target:{kind:'none'}}],claims:[{id:'cl1',title:'Refund request',status:'submitted',target:{kind:'bookings'}}],support:[{id:'ticket-example',title:'Warehouse delivery question',status:'open',target:{kind:'ticket',id:'ticket-example'}}],activity:[{id:'ac1',title:'Package received at warehouse',detail:'Guangzhou',date:'2026-12-28T08:00:00Z',target:{kind:'warehouse',id:'fixture-piece'}}],bookings:[{id:'bk1',title:'Shared space · Haiti',reference:'KS-1024',status:'reserved',target:{kind:'bookings'}}]};
// Only the isolated editor examples pass through this vocabulary. Never
// translate customer, merchant or support text with fixture substitutions.
const previewPhrases:Record<string,string[]>={
 'Booking KS-1024':['Réservation KS-1024','Rezèvasyon KS-1024','Reserva KS-1024','预订 KS-1024'],
 'Package PK-1042':['Colis PK-1042','Pakè PK-1042','Paquete PK-1042','包裹 PK-1042'],
 'Tracking required':['Suivi requis','Suivi obligatwa','Seguimiento obligatorio','需填写物流单号'],
 'Package received at warehouse':['Colis reçu à l’entrepôt','Depo a resevwa pakè a','Paquete recibido en el almacén','包裹已入库'],
 'Guangzhou':['Canton','Guangzhou','Cantón','广州'],
 'Sourcing agent':['Agent de recherche','Ajan rechèch','Agente de compras','采购专员'],
 'Quotation for your request':['Devis pour votre demande','Devi pou demann ou an','Presupuesto de tu solicitud','您的询价单'],
 'Konsoliss support':['Assistance Konsoliss','Sipò Konsoliss','Soporte de Konsoliss','Konsoliss 客服'],
 'Warehouse delivery question':['Question sur la livraison à l’entrepôt','Kesyon sou livrezon nan depo a','Consulta sobre entrega en almacén','仓库收货咨询'],
 'Quotation available':['Devis disponible','Devi a disponib','Presupuesto disponible','报价已出'],
 'Smart sourcing':['Recherche assistée','Rechèch entèlijan','Búsqueda inteligente','智能采购'],
 'Sample inspection':['Inspection de l’échantillon','Enspeksyon echantiyon an','Inspección de la muestra','样品检验'],
 'Shared space booking':['Réservation d’espace partagé','Rezèvasyon espas pataje','Reserva de espacio compartido','拼箱预订'],
 'Booking record KS-1024':['Dossier KS-1024','Dosye KS-1024','Registro KS-1024','预订记录 KS-1024'],
 'Shared space · 0.2 CBM':['Espace partagé · 0,2 CBM','Espas pataje · 0.2 CBM','Espacio compartido · 0,2 CBM','拼箱 · 0.2 CBM'],
 'Guangzhou warehouse':['Entrepôt de Canton','Depo Guangzhou','Almacén de Cantón','广州仓库'],
 'Illustrative receiving address':['Exemple d’adresse de réception','Egzanp adrès pou resevwa pakè','Ejemplo de dirección de recepción','收货地址示例'],
 'Refund request':['Demande de remboursement','Demann ranbousman','Solicitud de reembolso','退款申请'],
 'Shared space · Haiti':['Espace partagé · Haïti','Espas pataje · Ayiti','Espacio compartido · Haití','拼箱 · 海地'],
 'We have received your request.':['Nous avons reçu votre demande.','Nou resevwa demann ou an.','Hemos recibido tu solicitud.','我们已收到您的申请。']
};
function previewText(value:string,locale:string){
 const index=['fr','ht','es','zh-Hans'].indexOf(locale);
 const key=value.replace(/^Smart Sourcing/,'Smart sourcing');
 if(key.startsWith('Smart sourcing '))return (previewPhrases['Smart sourcing'][index]??'Smart Sourcing')+key.slice(14);
 return previewPhrases[key]?.[index]??value;
}
function localizedFixture(locale='en'):HubData{
 if(locale==='en')return fixtureHub;
 const result={...fixtureHub};
 for(const section of ['actions','messages','notifications','requests','payments','paymentRecords','documents','addresses','claims','support','activity','bookings'] as const){
  result[section]=fixtureHub[section].map(row=>({...row,title:previewText(row.title,locale),
   detail:row.detail&&previewText(row.detail,locale),
   status:row.status==='Tracking required'?previewText(row.status,locale):row.status}));
 }
 return result;
}
export const previewHubApi:HubApi={load:async(_owner,locale)=>localizedFixture(locale),loadPayments:async(_owner,scope)=>({rows:scope==='wallet'?fixtureHub.payments:fixtureHub.paymentRecords,next:{},partial:false}),readNotice:async()=>{},thread:async(_owner,_id,_pages,locale='en')=>[{id:'preview',body:previewText('We have received your request.',locale),mine:false,date:'2026-12-28T08:00:00Z'}],reply:async()=>{},createTicket:async()=>{}};

export function chatReferences(data:HubData){
 const choices=new Map<string,HubRecord>();
 for(const r of [...data.bookings,...data.requests,...data.actions]){
  const {kind,id,bookingKind}=r.target;
  if(!id||!uuid(id)||!['bookings','warehouse','sourcing'].includes(kind)||bookingKind==='draft')continue;
  const key=kind+':'+id;
  if(!choices.has(key))choices.set(key,r);
 }
 return [...choices.values()];
}
// Plain text travels through the existing ticket channel, including older staff clients.
// Only share the chosen record reference. Never copy address, notes or financial fields.
export function supportReference(r:HubRecord){
 const {kind,bookingKind,id}=r.target;
 const label=kind==='warehouse'?'Package':kind==='sourcing'?'Sourcing':bookingKind==='quote'?'Quotation':'Booking';
 return label+' · '+id;
}

export const pendingLabels=(locale:string)=>({
 en:pendingEnglish,
 fr:['Revoir le devis','Annuler la réservation','Confirmer l’annulation','Garder la réservation','Délai expiré','Paiement indisponible. Aucun espace réservé.'],
 es:['Revisar importe','Cancelar reserva','Confirmar cancelación','Mantener reserva','Plazo vencido','Pago no disponible. No hay espacio reservado.'],
 ht:['Revize estimasyon an','Anile rezèvasyon an','Konfime anilasyon an','Kenbe rezèvasyon an','Tan an fini','Peman pa disponib. Pa gen espas ki rezève.'],
 zh:['查看预估费用','取消预订','确认取消','保留预订','付款已超时','暂时无法付款，尚未预留舱位。']
}[locale.split('-')[0]]??pendingEnglish);
const pendingEnglish=['Review estimate','Cancel booking','Confirm cancellation','Keep booking','Checkout expired','Payment is unavailable. No space reserved.'];
export function pendingTime(deadline:number,now:number){
 const seconds=Math.min(1800,Math.max(0,Math.ceil((deadline-now)/1000)));
 return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
}
export function pendingDeadline(expires:string,now:string){
 const ttl=Date.parse(expires)-Date.parse(now);
 return ttl>0&&ttl<=1800000?Date.now()+ttl:0;
}
// Change only the separator of a canonical display amount. Never parse a ledger
// value through a floating point number or infer a different currency.
export function displayAmount(raw:string|undefined,locale:string){
 if(!raw||!/^([A-Z]{3}) -?\d+\.\d+$/.test(raw))return raw;
 const decimal=(1.1).toLocaleString(locale,{useGrouping:false}).slice(1,-1);
 return raw.replace('.',decimal);
}
export function pendingAmount(r:HubRecord,locale:string){
 const value=displayAmount(r.amount,locale);
 if(!r.deadline||!r.physicalCbm)return value;
 return [r.physicalCbm.toLocaleString(locale,{maximumFractionDigits:6})+' CBM',value].filter(Boolean).join(' · ');
}
export function pendingRows(data:any):HubRecord[]{
 if(!Array.isArray(data?.rows))return [];
 return data.rows.flatMap((r:any)=>{
  const deadline=pendingDeadline(r?.expires,data.now);
  if(!deadline||!uuid(r?.id)||typeof r.route!=='string'||!Number.isSafeInteger(r.cents))return [];
  const physicalCbm=typeof r.physical_cbm==='number'&&r.physical_cbm>=.02&&r.physical_cbm<=68?r.physical_cbm:undefined;
  return [{physicalCbm,id:r.id,title:'Review estimate',date:r.created,detail:r.route==='HT-PAP-LCL-PICKUP'?'Port-au-Prince':undefined,amount:amount(r.cents),deadline,target:{kind:'bookings',bookingKind:'draft',id:r.id}}];
 });
}

export function applyChatCounts(data:HubData,counts:Record<string,unknown>){
 const total=Object.values(counts).reduce<number>((sum,n)=>sum+(typeof n==='number'&&Number.isSafeInteger(n)&&n>0?n:0),0);
 data.unreadMessages=total;
 for(const row of data.messages){
  const key=(row.target.kind==='ticket'?'support:':'sourcing:')+row.id;
  const n=counts[key];
  row.unread=typeof n==='number'&&Number.isSafeInteger(n)&&n>0;
 }
}

// The existing warehouse RPC accepts at most 100 packages. Request a single
// lookahead only when the visible page is full. Never infer missing tracking
// from a failed or incomplete response.
type WarehouseRow=Record<string,any>;
type WarehouseSlice={packages:WarehouseRow[];warehouses:WarehouseRow[]};
export async function warehouseWindow(read:(offset:number,limit:number)=>PromiseLike<{data:any;error:unknown}>,pages:number){
 const packages=new Map<string,WarehouseRow>();
 const failed={data:null,error:Error('Warehouse history unavailable'),more:false};
 let warehouses:WarehouseRow[]=[];
 for(let page=0;page<=pages;page++){
  const probe=page===pages;
  const {data,error}=await read(page*100,probe?1:100);
  if(error||!Array.isArray(data?.packages)||!Array.isArray(data?.warehouses))return failed;
  const slice=data as WarehouseSlice;
  if(probe)return {data:{warehouses,packages:[...packages.values()]},error:null,more:slice.packages.length>0};
  warehouses=slice.warehouses;
  for(const item of slice.packages){
   if(!item?.id||packages.has(item.id))return failed;
   packages.set(item.id,item);
  }
  if(slice.packages.length<100)return {data:{warehouses,packages:[...packages.values()]},error:null,more:false};
 }
 return failed;
}

// Default addresses and rights have nullable business sort keys. Read bounded
// ranges with an ID tiebreaker and verify the overlap before joining pages.
export async function rangeWindow(read:(from:number,to:number)=>PromiseLike<{data:any;error:unknown}>,pages:number,key:'id'|'right_id'){
 const rows:WarehouseRow[]=[];
 const seen=new Set<string>();
 const failed={data:null,error:Error('History unavailable'),more:false};
 let expected:string|undefined;
 for(let page=0;page<pages;page++){
  const {data,error}=await read(page*100,page*100+100);
  if(error||!Array.isArray(data)||(expected&&expected!==data[0]?.[key]))return failed;
  for(const row of data.slice(0,100)){
   if(!row?.[key]||seen.has(row[key]))return failed;
   seen.add(row[key]);rows.push(row);
  }
  if(data.length<=100)return {data:rows,error:null,more:false};
  expected=data[100]?.[key];
  if(!expected)return failed;
 }
 return {data:rows,error:null,more:true};
}
