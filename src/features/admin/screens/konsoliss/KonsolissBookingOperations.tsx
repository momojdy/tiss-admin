import {recordWindow} from './chatHistory';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ScrollView,TextInput,View} from 'react-native';
import {supabase} from '../../lib/supabase';
import {session} from '../../state/access';
import {useDb} from '../../state/db';
import {Card,Section} from '../../ui/Card';
import {OutlineBtn,Pill} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';

type Quote={id:string;status:string;created_at:string;route_code:string;country:string;region:string;shipping_mode:string;delivery:string;physical_cbm:number|null;container_count:number|null;goods_category:string;goods_description:string|null;battery_subtype:string|null;packages:unknown;declared_value_usd:number|null;estimated_weight_kg:number|null;base_freight_cents:number|null;weight_surcharge_cents:number|null;requested_total_cents:number|null;approved_total_cents:number|null;approved_scope:any;quote_version:number;address:string|null;review_note:string|null;customer_id:string};
type CargoPiece={carrier:PieceCarrier|null;commitment:DeliveryCommitment|null;id:string;order_id:string;customer_id:string;piece_reference:string;description:string|null;declared_category:string|null;declared_value_usd:number|null;declared_cbm:number;measured_cbm:number|null;measured_kg:number|null;received_at:string|null;receipt_identity:string|null};
type PieceCarrier={piece_id:string;order_id:string;tracking_number:string;status:string;first_carrier_scan_at:string|null;carrier_evidence:string|null};
type DeliveryCommitment={piece_id:string;basis:string;original_due_at:string|null};
type ServiceRequest={id:string;order_id:string;customer_id:string;request_kind:string;description:string;status:string;decision_note:string|null;created_at:string};
type Route={updated_at:string;code:string;country:string;region:string;shipping_mode:string;delivery:string;requests_enabled:boolean;service_verified:boolean;checkout_enabled:boolean;price_published:boolean;rate_version:number;rate_points:{cbm:number;usd:number}[]|null;density_kg_per_cbm:number;max_purchase_cbm:number};
const field={borderWidth:1,borderColor:'#D5C8A5',backgroundColor:'#FFF9DF',borderRadius:6,padding:9,fontSize:12,color:'#2B1210',marginVertical:5} as const;
const fmt=(n:number|null)=>(n==null?'Pending':('$'+(n/100).toFixed(2)));
type QuoteAction='review'|'info'|'reject'|'approve'|'expire';
const quoteStatus:Record<QuoteAction,string>={review:'in_review',info:'more_info',reject:'declined',approve:'approved',expire:'expired'};
const canOperate=(staff:string)=>session.userId===staff&&session.status==='active'&&session.role==='super_admin';

export function KonsolissBookingOperations({onWarehouse}:{onWarehouse?:()=>void}={}){
 useDb();
 const staff=session.userId;
 if(!staff||!canOperate(staff))return null;
 return <ScopedBookingOperations key={staff} staff={staff} onWarehouse={onWarehouse}/>;
}

function ScopedBookingOperations({staff,onWarehouse}:{staff:string;onWarehouse?:()=>void}){
 const [loadState,setLoadState]=useState<'loading'|'ready'|'unavailable'>('loading');
 const reader=useRef<AbortController|null>(null),quoteWrite=useRef(false);
 const active=useRef(true);
 const current=()=>active.current&&canOperate(staff);
 const [quotes,setQuotes]=useState<Quote[]>([]),[routes,setRoutes]=useState<Route[]>([]),[selected,setSelected]=useState<string|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [amount,setAmount]=useState(''),[note,setNote]=useState(''),[reason,setReason]=useState(''),[routeCode,setRouteCode]=useState('');
 const [included,setIncluded]=useState(''),[excluded,setExcluded]=useState(''),[customs,setCustoms]=useState(''),[cargo,setCargo]=useState(''),[delivery,setDelivery]=useState(''),[profit,setProfit]=useState('');
 const [newCountry,setNewCountry]=useState(''),[newRegion,setNewRegion]=useState('OTHER'),[newMode,setNewMode]=useState<'LCL'|'FCL'>('LCL'),[newDelivery,setNewDelivery]=useState<'pickup'|'door'>('pickup');
 const [scopeConfirmed,setScopeConfirmed]=useState(false);
 const [tariffDraft,setTariffDraft]=useState<{code:string;version:number;points:string;slope:string;density:string;max:string;reason:string;confirmed:boolean}|null>(null);
 const tariffWrite=useRef(false);
 const [cargoPieces,setCargoPieces]=useState<CargoPiece[]>([]);
 const [requests,setRequests]=useState<ServiceRequest[]>([]),[chosenRequest,setChosenRequest]=useState<string|null>(null),[requestNote,setRequestNote]=useState('');
 const [showPrevious,setShowPrevious]=useState(false);
 const isException=(q:Quote)=>q.shipping_mode==='FCL'||['battery','special'].includes(q.goods_category);
 const exceptions=quotes.filter(isException),previous=quotes.filter(q=>!isException(q));
 const visibleQuotes=showPrevious?previous:exceptions;
 const chosen=visibleQuotes.find(q=>q.id===selected);
 const depth=useRef({quotes:1,requests:1,pieces:1});
 const [more,setMore]=useState({quotes:false,requests:false,pieces:false});
 const refresh=useCallback(async()=>{
  if(!active.current||!canOperate(staff))return;
  reader.current?.abort();
  const controller=new AbortController();
  reader.current=controller;
  const isCurrent=()=>!controller.signal.aborted&&active.current&&canOperate(staff);
  setLoadState('loading');
  const clearSelections=()=>{setTariffDraft(null);setSelected(null);setChosenRequest(null);setRouteCode('');};
  try{
   const [q,r,s,p]=await Promise.all([
    recordWindow(()=>supabase.from('konsoliss_booking_quotes').select('id,status,created_at,route_code,country,region,shipping_mode,delivery,physical_cbm,container_count,goods_category,goods_description,battery_subtype,packages,declared_value_usd,estimated_weight_kg,base_freight_cents,weight_surcharge_cents,requested_total_cents,approved_total_cents,approved_scope,quote_version,address,review_note,customer_id').abortSignal(controller.signal),depth.current.quotes),
    supabase.from('konsoliss_booking_routes').select('*').order('code').abortSignal(controller.signal),
    recordWindow(()=>supabase.from('konsoliss_customer_service_requests').select('id,order_id,customer_id,request_kind,description,status,decision_note,created_at').abortSignal(controller.signal),depth.current.requests),
    recordWindow(()=>supabase.from('konsoliss_consignment_pieces').select('id,order_id,customer_id,piece_reference,description,declared_category,declared_value_usd,declared_cbm,measured_cbm,measured_kg,received_at,receipt_identity,created_at,carrier:konsoliss_piece_carrier_records(piece_id,order_id,tracking_number,status,first_carrier_scan_at,carrier_evidence),commitment:konsoliss_lot_delivery_commitments(piece_id,basis,original_due_at)').abortSignal(controller.signal),depth.current.pieces),
   ]);
   if(!isCurrent())return;
   if([q,r,s,p].some(result=>result.error||!Array.isArray(result.data)))throw new Error('Konsoliss booking read unavailable');
   const pieces=p.data as CargoPiece[];
   setMore({quotes:q.more,requests:s.more,pieces:p.more});
   setQuotes(q.data as Quote[]);setRoutes(r.data as Route[]);setRequests(s.data as ServiceRequest[]);
   setCargoPieces(pieces);
   setLoadState('ready');
  }catch{
   if(!isCurrent())return;
   clearSelections();
   setQuotes([]);setRoutes([]);setRequests([]);setCargoPieces([]);
   setLoadState('unavailable');
  }
 },[staff]);
 useEffect(()=>{
  active.current=true;
  void refresh();
  return()=>{active.current=false;reader.current?.abort();};
 },[refresh]);
 const act=async(kind:QuoteAction)=>{
  if(!chosen||busy||quoteWrite.current||!current()||loadState!=='ready'||!['submitted','in_review','more_info','approved'].includes(chosen.status))return;
  if(note.trim().length<5){setError('Provide an audit note of at least five characters.');return}
  const dollars=Number(amount),cents=Math.round(dollars*100);
  if(kind==='approve'&&(!scopeConfirmed||!/^\d+(?:\.\d{1,2})?$/.test(amount.trim())||!Number.isSafeInteger(cents)||cents<=0||cents>2147483647||![included,excluded,customs,cargo,delivery,profit].every(v=>v.trim().length>=8))){
   setError('Approval requires a positive USD amount with at most two decimals, complete commercial scope, customs, cargo, exclusions, delivery commitment and margin review.');return;
  }
  const scope=kind==='approve'?{
   services_included:included.trim().split('\n').filter(Boolean),services_excluded:excluded.trim().split('\n').filter(Boolean),
   route_code:chosen.route_code,country:chosen.country,region:chosen.region,
   shipping_mode:chosen.shipping_mode,equipment:chosen.shipping_mode==='FCL'?chosen.container_count+' × 40HQ':'Shared LCL',
   delivery_method:chosen.delivery,destination_address:chosen.delivery==='door'?chosen.address:null,
   pickup_region:chosen.delivery==='pickup'?chosen.region:null,
   goods_category:chosen.goods_category,goods_description:chosen.goods_description,
   declared_value_usd:chosen.declared_value_usd,estimated_weight_kg:chosen.estimated_weight_kg,
   physical_cbm:chosen.physical_cbm,container_count:chosen.container_count,
   quote_version:chosen.quote_version+1,validity_days:7,
   customs_treatment:customs.trim(),cargo_review:cargo.trim(),delivery_commitment:delivery.trim(),
   commercial_approval:profit.trim(),currency:'USD',pricing_basis:'Admin-reviewed quotation',checkout_ready:false
  }:null;
  quoteWrite.current=true;
  setBusy(true);setError('');setNotice('');
  try{
   const {data,error:e}=await supabase.rpc('konsoliss_admin_quote_action',{
    p_id:chosen.id,p_action:kind,p_amount_cents:kind==='approve'?cents:null,p_scope:{...scope,expected_version:chosen.quote_version,expected_status:chosen.status},p_note:note.trim(),
   });
   if(!current())return;
   const expectedVersion=chosen.quote_version+1;
   if(e||data?.id!==chosen.id||data.status!==quoteStatus[kind]||data.quote_version!==expectedVersion||data.checkout_enabled!==false)
    throw new Error('Konsoliss quote receipt did not match');
   setNotice('Request '+kind+' recorded and audited. Live payment remains disabled.');
  }catch{
   if(current())setError('Could not confirm the quote update. Check the refreshed request before trying again.');
  }finally{
   quoteWrite.current=false;
   if(current()){
    setSelected(null);setNote('');setAmount('');setIncluded('');setExcluded('');setCustoms('');setCargo('');setDelivery('');setProfit('');setScopeConfirmed(false);setBusy(false);
    await refresh();
   }
  }
 };

 const reviewServiceRequest=async(action:'review'|'need_info'|'reject'|'approve_manual')=>{
  if(!current()||loadState!=='ready'||quoteWrite.current)return;
  if(!chosenRequest||busy||requestNote.trim().length<10){setError('Choose a request and enter at least ten characters of review evidence.');return}
  setBusy(true);setError('');setNotice('');
  const {error:e}=await supabase.rpc('konsoliss_admin_review_service_request',{
   p_request_id:chosenRequest,p_action:action,p_note:requestNote.trim()
  });
  if(!current())return;
  if(e)setError(e.message);else{setNotice('Service request review recorded. No refund or carrier return has been executed.');setChosenRequest(null);setRequestNote('');await refresh()}
  setBusy(false);
 };

 const createRoute=async()=>{
  if(!current()||loadState!=='ready'||quoteWrite.current)return;
  const country=newCountry.trim().toUpperCase(),region=newRegion.trim().toUpperCase();
  if(busy||!/^[A-Z]{2}$/.test(country)||!/^[A-Z0-9_-]{2,40}$/.test(region)||reason.trim().length<5){setError('Enter ISO two-letter country, region code and audit reason.');return}
  setBusy(true);setError('');setNotice('');
  const {error:e}=await supabase.rpc('konsoliss_admin_add_booking_route',{p_country:country,p_region:region,p_mode:newMode,p_delivery:newDelivery,p_reason:reason.trim()});
  if(!current())return;
  if(e)setError(e.message);else{setNotice('New destination is saved as quotation-only and paused. Activate request intake only after reviewing the route.');setNewCountry('');setReason('');await refresh()}
  setBusy(false);
 };
 const publishTariff=async()=>{
  const d=tariffDraft;if(!d||!d.confirmed||busy||tariffWrite.current||quoteWrite.current||!current()||loadState!=='ready')return;
  const lines=d.points.trim().split('\n').map(line=>line.trim().split(/\s*,\s*/));
  const decimal=/^\d+(?:\.\d+)?$/;
  if(lines.some(p=>p.length!==2||p.some(v=>!decimal.test(v)))||![d.slope,d.density,d.max].every(v=>decimal.test(v.trim()))||d.reason.trim().length<5){setError('Enter numeric CBM,USD pairs, marginal USD/CBM, density, maximum and an audit reason.');return;}
  tariffWrite.current=true;setBusy(true);setError('');setNotice('');
  try{
   const {data,error:e}=await supabase.rpc('konsoliss_admin_publish_lcl_rate',{p_route:d.code,p_expected_version:d.version,p_points:lines.map(([cbm,usd])=>({cbm:Number(cbm),usd:Number(usd)})),p_above_one_usd:Number(d.slope),p_density:Number(d.density),p_max_cbm:Number(d.max),p_reason:d.reason.trim()});
   if(!current())return;
   if(e||data?.route!==d.code||data?.version!==d.version+1)throw new Error(e?.message||'Unexpected tariff publication receipt');
   setTariffDraft(null);setNotice('New indicative tariff revision published. Checkout and carrier verification were not changed.');await refresh();
  }catch(e){if(current())setError(e instanceof Error?e.message:'Could not publish tariff');}
  finally{tariffWrite.current=false;if(current())setBusy(false);}
 };
 const reviewRoute=async(r:Route)=>{
  if(!current()||busy||quoteWrite.current||loadState!=='ready'||r.code!==routeCode)return;
  if(reason.trim().length<5||reason.trim().length>500){setError('Enter 5–500 characters of route evidence.');return}
  quoteWrite.current=true;setBusy(true);
  try{
   const {error:failure}=await supabase.rpc('konsoliss_review_route',{p_code:r.code,p_verified:!r.service_verified,p_expected:r.updated_at,p_evidence:reason.trim()});
   if(!current())return;
   if(failure){setError('Could not update verification. Reload and check your permissions and route status.');return}
   setNotice('Route verification updated. Intake and checkout remain unchanged.');setReason('');await refresh();
  }catch{if(current())setError('Reload the route to check whether verification was saved.')}
  finally{quoteWrite.current=false;if(current())setBusy(false)}
 };
 const toggleRoute=async()=>{
  if(!current()||loadState!=='ready'||quoteWrite.current)return;
  const r=routes.find(r=>r.code===routeCode);
  if(!r||busy||reason.trim().length<5){setError('Choose a route and enter an audit reason.');return}
  setBusy(true);const {error:e}=await supabase.rpc('konsoliss_admin_set_booking_route',{p_code:r.code,p_requests_enabled:!r.requests_enabled,p_note:reason.trim()});
  if(!current())return;
  if(e)setError(e.message);else{setNotice('Route quotation intake updated. This does not enable checkout or verify a carrier.');setReason('');await refresh()}
  setBusy(false);
 };
 const older=(section:keyof typeof more)=>more[section]?<OutlineBtn disabled={busy||loadState!=='ready'} onPress={()=>{
  depth.current[section]++;void refresh();
 }}>Load older records</OutlineBtn>:null;
 if(loadState!=='ready')return <Section title="Booking exceptions">
  {loadState==='loading'?<Txt mut>Loading booking operations…</Txt>:<View accessibilityRole="alert">
   <Txt>Could not load booking operations. Check your Super Admin access and connection.</Txt>
   <OutlineBtn onPress={()=>void refresh()}>Retry booking operations</OutlineBtn>
  </View>}
 </Section>;
 return <View>
  <Section title="Booking exceptions">
   <Txt size={11} mut>Only full-container or specialist cargo cases enter this queue. Standard shared-space bookings do not require staff approval. Existing requests are preserved separately.</Txt>
   <OutlineBtn onPress={()=>{void refresh()}} disabled={busy}>Refresh</OutlineBtn>
   {error?<Txt size={11} color="#A90E02">{error}</Txt>:null}
   {notice?<Txt size={11} color="#14773F">{notice}</Txt>:null}
   {previous.length>0?<OutlineBtn disabled={busy} onPress={()=>{setShowPrevious(x=>!x);setSelected(null);setScopeConfirmed(false)}}>{showPrevious?'Back to exceptions':'Previous requests ('+previous.length+')'}</OutlineBtn>:null}
   {visibleQuotes.length===0&&!more.quotes?<Txt size={11} mut>{showPrevious?'No previous requests.':'No booking exceptions.'}</Txt>:null}
   {visibleQuotes.map(q=><View key={q.id} style={{borderBottomWidth:.5,borderColor:'#D5C8A5',paddingVertical:8}}>
     <Txt size={12} weight={600}>{q.shipping_mode} · {q.country} · {q.region} · {q.delivery}</Txt>
     <Txt size={10} mut>{q.status} · {q.goods_category} · {q.physical_cbm??q.container_count+' containers'} · {q.id.slice(0,8)}</Txt>
     <Txt size={10} mut>Customer {q.customer_id} · Estimate {fmt(q.requested_total_cents)} · Approved {fmt(q.approved_total_cents)}</Txt>
     <OutlineBtn disabled={busy} onPress={()=>{setSelected(q.id);setAmount(q.approved_total_cents!=null?String(q.approved_total_cents/100):'');setNote('');setIncluded('');setExcluded('');setCustoms('');setCargo('');setDelivery('');setProfit('');setError('');setScopeConfirmed(false)}}>{selected===q.id?'Selected':'Open review'}</OutlineBtn>
   </View>)}
   {older('quotes')}
  </Section>
  {chosen?<Section title={'Quotation review · '+chosen.id.slice(0,8)}>
   <Card>
    <Txt size={11} weight={600}>Requested service</Txt>
    <Txt size={11}>Customer: {chosen.customer_id}</Txt>
    <Txt size={11}>Goods: {chosen.goods_category} · {chosen.goods_description||'Not yet described'}</Txt>
    {chosen.goods_category==='battery'?<Txt size={11} mut>Battery subtype: {chosen.battery_subtype||'Not supplied — legacy request'}</Txt>:null}
    {Array.isArray(chosen.packages)?chosen.packages.map((p,i)=><View key={i} style={{marginTop:5}}><Txt size={11}>Package line {i+1} · {String(p.q??'—')} units</Txt><Txt size={10} mut>{p.kind==='dims'?`${p.l??'—'} × ${p.w??'—'} × ${p.h??'—'} ${p.dimension_unit??'(legacy unit unknown)'}`:`${p.v??'—'} CBM per box`} · {p.weight==null?'Weight unknown':`${p.weight} ${p.weight_unit??'(legacy unit unknown)'} per box`}</Txt><Txt size={10} mut>Normalized: {p.normalized_cbm??'Not verified'} CBM · {p.normalized_kg??'Unknown'} kg</Txt></View>):null}
    <Txt size={11}>Weight: {chosen.estimated_weight_kg==null?'Unknown':chosen.estimated_weight_kg+' kg'}</Txt>
    <Txt size={11}>Value: {chosen.declared_value_usd==null?'Unknown':'$'+chosen.declared_value_usd}</Txt>
    <Txt size={11}>Volume: {chosen.physical_cbm??'Dedicated equipment'} CBM · Containers: {chosen.container_count??'N/A'}</Txt>
    <Txt size={11}>Delivery address: {chosen.address||'Warehouse pickup / not supplied'}</Txt>
    <Txt size={11} mut>Version {chosen.quote_version}. Manual approval is not evidence of customs or carrier coverage unless separately verified and recorded.</Txt>
   </Card>
   <Txt size={11} weight={600}>Approved total USD (commercially verified only)</Txt>
   <TextInput style={field} keyboardType="decimal-pad" value={amount} onChangeText={setAmount} placeholder="Final amount in USD"/>
   {([
    ['Included services (one per line)',included,setIncluded],
    ['Excluded services (one per line)',excluded,setExcluded],
    ['Customs clearance, duties and taxes',customs,setCustoms],
    ['Cargo eligibility and evidence',cargo,setCargo],
    ['Delivery commitment and actual route',delivery,setDelivery],
    ['Private wholesale costs, margin and risk review',profit,setProfit],
   ] as const).map(([title,value,change])=><View key={title}><Txt size={10} weight={600}>{title}</Txt><TextInput multiline style={[field,{minHeight:55}]} value={value} onChangeText={change} placeholder={title}/></View>)}
   <Txt size={10} weight={600}>Internal audit note / reason (not customer-visible)</Txt>
   <TextInput multiline style={[field,{minHeight:45}]} value={note} onChangeText={setNote} placeholder="Why this action is justified"/>
   <Pill on={scopeConfirmed} onPress={()=>setScopeConfirmed(x=>!x)}>{scopeConfirmed?'✓ Documentation reviewed':'Confirm commercial scope reviewed'}</Pill>
   <View style={{flexDirection:'row',flexWrap:'wrap',gap:7,marginTop:10}}>
    <OutlineBtn disabled={busy} onPress={()=>{void act('review')}}>In review</OutlineBtn>
    <OutlineBtn disabled={busy} onPress={()=>{void act('info')}}>Needs details</OutlineBtn>
    <OutlineBtn disabled={busy} onPress={()=>{void act('reject')}}>Not available</OutlineBtn>
    <OutlineBtn primary disabled={busy||!scopeConfirmed} onPress={()=>{void act('approve')}}>Approve scoped quote</OutlineBtn>
    <OutlineBtn disabled={busy} onPress={()=>{void act('expire')}}>Expire</OutlineBtn>
    <OutlineBtn onPress={()=>setSelected(null)}>Close</OutlineBtn>
   </View>
  </Section>:null}
  <Section title="China warehouse · declared pieces and carrier evidence">
   <Txt size={11} mut>Read-only until a staff member verifies the evidence. A customer tracking label is not carrier acceptance. Receipt requires a real, unique physical scan and measured dimensions; it does not approve customs or create loaded cargo.</Txt>
   {cargoPieces.length===0?<Txt size={11} mut>No verified paid-booking piece declarations yet.</Txt>:null}
   {cargoPieces.map(p=><View key={p.id} style={{paddingVertical:7,borderBottomWidth:.5,borderColor:'#D5C8A5'}}>
     <Txt size={12} weight={600}>{p.piece_reference} · {p.declared_category||'unknown'} · {p.declared_cbm} CBM</Txt>
     <Txt size={10} mut>Booking {p.order_id.slice(0,8)} · Customer {p.customer_id.slice(0,8)} · {p.description||'No description'}</Txt>
     <Txt size={11}>{p.received_at?'Received '+p.received_at:'Not physically received'} · {p.received_at?(p.measured_cbm+' CBM / '+p.measured_kg+' kg'):'Awaiting measured receipt'}</Txt>
     {p.carrier?<Txt size={11} mut>Carrier: {p.carrier?.tracking_number} · {p.carrier?.status}</Txt>:null}
     {p.commitment?<Txt size={11} mut>Delivery: {p.commitment?.basis} · {p.commitment?.original_due_at||'Service-specific terms only'}</Txt>:null}
   </View>)}
   {onWarehouse?<OutlineBtn onPress={onWarehouse}>Open dedicated Warehouse operations</OutlineBtn>:null}
   {older('pieces')}
  </Section>
  <Section title="Customer refund, return and alternative-service requests">
   <Txt size={11} mut>Requests are submitted from authenticated customer bookings. Approval authorizes manual operational review only; it does not move money, return cargo or override safety and customs checks.</Txt>
   {requests.length===0?<Txt size={11} mut>No service requests recorded.</Txt>:null}
   {requests.map(req=><View key={req.id} style={{paddingVertical:8,borderBottomWidth:.5,borderColor:'#D5C8A5'}}>
     <Txt size={12} weight={600}>{req.request_kind.replace(/_/g,' ')} · {req.status.replace(/_/g,' ')}</Txt>
     <Txt size={10} mut>Booking {req.order_id.slice(0,8)} · Customer {req.customer_id.slice(0,8)}</Txt>
     <Txt size={11}>{req.description}</Txt>
     {req.decision_note?<Txt size={10} mut>Decision: {req.decision_note}</Txt>:null}
     <OutlineBtn disabled={busy} onPress={()=>{setChosenRequest(req.id);setRequestNote(req.decision_note||'')}}>{chosenRequest===req.id?'Selected':'Review request'}</OutlineBtn>
   </View>)}
   {chosenRequest?<Card>
     <Txt size={11} weight={600}>Review note · recorded with the decision</Txt>
     <TextInput multiline style={[field,{minHeight:55}]} value={requestNote} onChangeText={setRequestNote} placeholder="Reason, evidence and what the customer should know"/>
     <View style={{flexDirection:'row',flexWrap:'wrap',gap:7}}>
      <OutlineBtn disabled={busy} onPress={()=>{void reviewServiceRequest('review')}}>In review</OutlineBtn>
      <OutlineBtn disabled={busy} onPress={()=>{void reviewServiceRequest('need_info')}}>Need information</OutlineBtn>
      <OutlineBtn disabled={busy} onPress={()=>{void reviewServiceRequest('reject')}}>Reject</OutlineBtn>
      <OutlineBtn disabled={busy} onPress={()=>{void reviewServiceRequest('approve_manual')}}>Approve for manual processing</OutlineBtn>
      <OutlineBtn onPress={()=>setChosenRequest(null)}>Close</OutlineBtn>
     </View>
   </Card>:null}
   {older('requests')}
  </Section>
  <Section title="LCL pricing and tariffs">
   <Txt size={11} mut>Publish a new immutable indicative tariff revision. Confirm the approved business prices before publishing; this does not enable checkout. The above-one rate is a marginal USD per additional CBM.</Txt>
   {routes.filter(r=>r.shipping_mode==='LCL').map(r=><View key={r.code} style={{paddingVertical:5,borderBottomWidth:.5,borderColor:'#E4DDCD'}}><Txt size={11}>{r.code} · {r.price_published?'Published v'+r.rate_version:'Unpriced'}</Txt><OutlineBtn disabled={busy} onPress={()=>setTariffDraft({code:r.code,version:r.rate_version,points:(r.rate_points||[]).map(p=>p.cbm+','+p.usd).join('\n'),slope:'',density:String(r.density_kg_per_cbm),max:String(r.max_purchase_cbm),reason:'',confirmed:false})}>Prepare revision</OutlineBtn></View>)}
   {tariffDraft?<Card>
    <Txt size={12} weight={500}>{tariffDraft.code} · next revision {tariffDraft.version+1}</Txt>
    {([['points','Tariff points: one CBM,USD pair per line'],['slope','Additional USD per CBM above 1.000'],['density','Included billing kg per CBM'],['max','Maximum purchase CBM'],['reason','Approval and audit reason']] as const).map(([k,label])=><View key={k}><Txt size={11}>{label}</Txt><TextInput style={[field,k==='points'?{minHeight:100}:{}]} multiline={k==='points'||k==='reason'} value={tariffDraft[k]} onChangeText={v=>setTariffDraft(d=>d?{...d,[k]:v,confirmed:false}:null)} placeholder={label}/></View>)}
    <Pill on={tariffDraft.confirmed} onPress={()=>setTariffDraft(d=>d?{...d,confirmed:!d.confirmed}:null)}>Confirm approved indicative tariff</Pill>
    <OutlineBtn primary disabled={busy||!tariffDraft.confirmed} onPress={()=>void publishTariff()}>Publish new revision</OutlineBtn>
    <OutlineBtn disabled={busy} onPress={()=>setTariffDraft(null)}>Discard draft</OutlineBtn>
   </Card>:null}
  </Section>
  <Section title="Destination service intake">
   <Txt size={11} mut>Disable quotation intake for an unsupported route. This is NOT an activation switch for paid bookings. Routes require independent carrier, customs and margin approval.</Txt>
   {routes.map(r=><View key={r.code} style={{paddingVertical:5,borderBottomWidth:.5,borderColor:'#E4DDCD'}}>
     <Txt size={11}>{r.code} · {r.service_verified?'Verified':'Unverified'} · {r.requests_enabled?'Requests open':'Requests paused'} · {r.price_published?'Tariff available':'Manual quote'} · {r.checkout_enabled?'Checkout enabled':'Checkout disabled'}</Txt>
     <OutlineBtn disabled={busy} onPress={()=>setRouteCode(r.code)}>{routeCode===r.code?'Selected':'Select route'}</OutlineBtn>
   </View>)}
   <Txt size={10} weight={600}>Audit reason</Txt>
   <TextInput style={field} value={reason} onChangeText={setReason} placeholder="Route intake decision and evidence"/>
   <OutlineBtn disabled={!routeCode||busy} onPress={()=>{void toggleRoute()}}>Update selected route intake</OutlineBtn>
   {routes.filter(r=>r.code===routeCode).map(r=><OutlineBtn key={r.code} disabled={busy||r.checkout_enabled||reason.trim().length<5} onPress={()=>void reviewRoute(r)}>{r.service_verified?'Withdraw service verification':'Confirm carrier, customs and margin approval'}</OutlineBtn>)}
   <View style={{marginTop:15,borderTopWidth:.5,borderColor:'#D5C8A5',paddingTop:11}}>
    <Txt size={12} weight={600}>Add future destination / region</Txt>
    <Txt size={10} mut>New routes begin paused, unpriced, unverified and without checkout. Additional countries appear in the customer dropdown once authorized quotation intake is opened.</Txt>
    <Txt size={10}>Country · ISO 2 letters</Txt>
    <TextInput style={field} autoCapitalize="characters" value={newCountry} onChangeText={setNewCountry} maxLength={2} placeholder="e.g. CA"/>
    <Txt size={10}>Destination service region code</Txt>
    <TextInput style={field} autoCapitalize="characters" value={newRegion} onChangeText={setNewRegion} maxLength={40} placeholder="e.g. TORONTO"/>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:6,marginVertical:8}}>
      {(['LCL','FCL'] as const).map(x=><Pill key={x} on={newMode===x} onPress={()=>setNewMode(x)}>{x}</Pill>)}
      {(['pickup','door'] as const).map(x=><Pill key={x} on={newDelivery===x} onPress={()=>setNewDelivery(x)}>{x==='pickup'?'Warehouse pickup':'Door delivery'}</Pill>)}
    </View>
    <OutlineBtn disabled={busy} onPress={()=>{void createRoute()}}>Create inactive quotation route</OutlineBtn>
   </View>
  </Section>
 </View>
}
