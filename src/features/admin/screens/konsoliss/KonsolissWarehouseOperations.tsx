import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Alert,Platform,TextInput,View} from 'react-native';
import {parseCbmInput,quoteCents,storageRateCents,warehouseUsd} from '../content/konsolissPreview/konsolissNumbers';
import {makeWarehousePreview,applyWarehousePreview} from '../content/konsolissPreview/warehousePreview';
import type {Data as PreviewData,PickupInfo,ReturnPolicy} from '../content/konsolissPreview/KonsolissWarehouse';
import {supabase} from '../../lib/supabase';
import {session} from '../../state/access';
import {Card,Section} from '../../ui/Card';
import {OutlineBtn,Pill} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';

type ServiceOrder={id:string;kind:'verify'|'repack';status:string;quote_version:number;quoted_cents:number|null;quote_scope:string|null};
type StorageBalance={accrued_cents:number;paid_cents:number;waived_cents:number;due_cents:number;chargeable:boolean;daily_cents:number|null};
type StoragePolicy={revision?:string;enabled:boolean;rate_cents_cbm_day:number;minimum_cents_day:number;free_days:number};
type Piece={return_pickup?:PickupInfo|null;verified_at?:string|null;repacked_at?:string|null;photo_path?:string|null;photo_count?:number;services?:ServiceOrder[];storage?:StorageBalance;id:string;customer_id:string;order_id:string;piece_reference:string;description:string|null;courier:string|null;tracking_number:string|null;carrier_status:string|null;verification_address:string|null;declared_cbm:number;cbm_reserved_only?:boolean;measured_cbm:number|null;measured_kg:number|null;received_at:string|null;warehouse_returned_at:string|null;verification_status:string|null;repack_status:string|null;return_id:string|null;return_status:string|null;return_mode:string|null;return_destination:string|null;service_cents:number|null;shipping_cents:number|null;allocation_status:string|null;container_id:string|null;unallocated:boolean};
type Warehouse={id:string;label:string;address:string};
type Data={return_policy?:ReturnPolicy & {revision?:string};packages:Piece[];warehouses:Warehouse[];storage_policy?:StoragePolicy};
function confirmWarehouseAction(title:string,body:string,buttons:[{text:string;style:'cancel'},{text:string;style?:'destructive';onPress:()=>void}]){
 if(Platform.OS!=='web'){Alert.alert(title,body,buttons);return;}
 // React Native Web does not display Alert.alert. Never run a write without consent.
 const browser=globalThis as typeof globalThis & {confirm?:(question:string)=>boolean};
 if(browser.confirm?.(title+'\n\n'+body))buttons[1].onPress();
}
const field={borderWidth:.5,borderColor:'#D6C8A5',backgroundColor:'#FFFDF8',borderRadius:7,padding:10,fontSize:12,color:'#2B1210',marginVertical:4} as const;
const usd=(n:number|null)=>warehouseUsd(n,'en');
const base={label:'',address:'',reason:'',scan:'',evidence:'',receipt:'',length:'',width:'',height:'',kg:'',shipping:'',container:'',route:'',servicePrice:'',serviceScope:'',serviceReason:'',holdReason:'',storageRate:'',storageMin:'',storageReason:'',pickupHours:'',pickupContact:'',codeHours:'',returnReason:'',pickupCode:'',pickupScan:'',pickupCourier:'',pickupWaybill:''};
export function KonsolissWarehouseOperations({initialPieceId}:{initialPieceId?:string}={}){
 const allowed=session.role==='super_admin'&&session.status==='active';
 const [data,setData]=useState<Data>({packages:[],warehouses:[]}),[query,setQuery]=useState(''),[selected,setSelected]=useState(initialPieceId||''),[tab,setTab]=useState('All'),[page,setPage]=useState(0),[form,setForm]=useState(base),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[readFailed,setReadFailed]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const [focused,setFocused]=useState<Piece|null>(null),[serviceKind,setServiceKind]=useState<'verify'|'repack'>('verify'),[rateEnabled,setRateEnabled]=useState<boolean|null>(null),[arrangedEnabled,setArrangedEnabled]=useState<boolean|null>(null);
 const [testing,setTesting]=useState(false),[owner,setOwner]=useState(''),[sessions,setSessions]=useState<{owner_id:string;updated_at:string;package_count:number}[]>([]);
 const snapshot=useRef<{revision:number;data:PreviewData}|null>(null);
 const request=useRef(0),lock=useRef(false),alive=useRef(true);
 const lastPolicy=useRef<{storage?:string;returns?:string}>({});
 const clearWorkspace=()=>{setForm(base);setSelected('');setFocused(null);setRateEnabled(null);setArrangedEnabled(null);setNotice('');setError('');lastPolicy.current={};};
 const refresh=useCallback(async(silent=false)=>{
  if(!allowed||lock.current)return;const r=++request.current;if(!silent){setLoading(true);setError('');setNotice('');}
  try{
   if(testing){
    const {data:list,error:le}=await supabase.rpc('konsoliss_warehouse_preview_list');if(le)throw le;
    if(!alive.current||r!==request.current)return;setSessions(list||[]);setReadFailed(false);
    if(!owner){setData({packages:[],warehouses:[]});return;}
    const {data:d,error:e}=await supabase.rpc('konsoliss_warehouse_preview_snapshot',{p_owner:owner});if(e||!d)throw e||Error('Customer test session unavailable.');
    if(!alive.current||r!==request.current)return;snapshot.current=d;setData({...d.data,packages:d.data.packages.map((p:any)=>({...p,customer_id:owner,verification_address:'Test warehouse'}))});
   }else{const {data:d,error:e}=await supabase.rpc('konsoliss_warehouse_list',{p_admin:true,p_limit:100,p_offset:page*100});if(e||!d||!Array.isArray(d.packages)||!Array.isArray(d.warehouses)||!d.packages.every((x:Piece)=>x?.id)||!d.warehouses.every((w:Warehouse)=>w?.id))throw Error('Warehouse records unavailable.');
    if(alive.current&&r===request.current){
     const next={storage:d.storage_policy?.revision,returns:d.return_policy?.revision};
     if(lastPolicy.current.storage&&lastPolicy.current.storage!==next.storage){
      setRateEnabled(null);setForm(f=>({...f,storageRate:'',storageMin:'',storageReason:''}));
     }
     if(lastPolicy.current.returns&&lastPolicy.current.returns!==next.returns){
      setArrangedEnabled(null);setForm(f=>({...f,pickupHours:'',pickupContact:'',codeHours:'',returnReason:''}));
     }
     lastPolicy.current=next;setReadFailed(false);setData(d as Data);
    }}
  }catch(e){if(alive.current&&r===request.current){setReadFailed(true);snapshot.current=null;}}finally{if(alive.current&&r===request.current)setLoading(false)}
 },[allowed,page,testing,owner]);
 useEffect(()=>{alive.current=true;setData({packages:[],warehouses:[]});snapshot.current=null;void refresh();const timer=setInterval(()=>void refresh(true),testing?4000:30000);return()=>{alive.current=false;request.current++;clearInterval(timer)}},[refresh,testing]);
 const call=async(name:string,args:Record<string,unknown>)=>{
  if(!alive.current||!allowed||lock.current||loading||readFailed)return;lock.current=true;request.current++;setBusy(true);setError('');setNotice('');
  try{
   if(testing){
    if(!owner||!snapshot.current)throw Error('Choose a customer test session first.');
    if(name==='konsoliss_warehouse_container_route')throw Error('Use preview-container; live container routing is disabled in test mode.');
    const next=name==='preview_reset'?makeWarehousePreview():applyWarehousePreview(snapshot.current.data,name,args);
    const {data:d,error:e}=await supabase.rpc('konsoliss_warehouse_preview_save',{p_owner:owner,p_revision:snapshot.current.revision,p_action:name,p_data:next});if(e||!d)throw e||Error('Test update failed');if(alive.current){snapshot.current=d;setData({...d.data,packages:d.data.packages.map((p:any)=>({...p,customer_id:owner,verification_address:'Test warehouse'}))});setNotice('Test action saved.');setForm(base);}
   }else{
    if(Object.values(args).some(v=>typeof v==='string'&&v.startsWith('preview-')))throw Error('Test identifiers cannot be used in live operations.');
    const {error:e}=await supabase.rpc(name,args);if(e)throw e;if(alive.current){setNotice(name==='konsoliss_warehouse_configure_storage'?'Storage policy confirmed.':'Action saved and audited.');setForm(base);}
   }
  }catch(e){if(alive.current){
    const reason=(e as {message?:string})?.message;
    setError(reason==='STORAGE_POLICY_CHANGED'||reason==='RETURN_POLICY_CHANGED'?'Another administrator updated this policy. Review the current settings and try again.':reason==='SERVICE_QUOTE_CHANGED'?'This service quote has changed. Review the latest version.':reason==='STORAGE_PAYMENT_REQUIRED'?'Storage fees are outstanding. Release is blocked.':reason==='STAFF_REQUIRED'?'Active Super Admin access required.':'Unable to confirm this action. Refresh the record before retrying.');
   }}finally{lock.current=false;if(alive.current){setBusy(false);void refresh(true)}}
 };
 const input=(key:keyof typeof base,label:string,numeric=false,secret=false)=><View><Txt size={10} mut>{label}</Txt><TextInput accessibilityLabel={label} value={form[key]} onChangeText={v=>setForm(f=>({...f,[key]:v}))} keyboardType={numeric?'decimal-pad':'default'} secureTextEntry={secret} autoCorrect={false} autoCapitalize="none" style={field}/></View>;
 useEffect(()=>{if(initialPieceId){setSelected(initialPieceId);setForm(base);}},[initialPieceId]);
 useEffect(()=>{let current=true;setFocused(null);if(testing||!allowed||!selected||data.packages.some(x=>x.id===selected))return;void (async()=>{try{const {data:d,error:e}=await supabase.rpc('konsoliss_warehouse_package',{p_piece:selected,p_admin:true});if(current&&alive.current){if(e||!d||d.id!==selected)setError('Package unavailable');else setFocused(d as Piece)}}catch{if(current)setError('Package unavailable')}})();return()=>{current=false};},[selected,data.packages,allowed,testing]);
 const p=data.packages.find(x=>x.id===selected)||(focused?.id===selected?focused:undefined);
 const service=p?.services?.find(x=>x.kind===serviceKind);
 const cfg=data.storage_policy,enabled=rateEnabled??cfg?.enabled??false;
 const rate=storageRateCents(form.storageRate,cfg?.rate_cents_cbm_day);
 const min=form.storageMin.trim()?quoteCents(form.storageMin,10000):cfg?.minimum_cents_day;
 const validRate=!!cfg?.revision&&rate!==null&&typeof min==='number'&&Number.isSafeInteger(min)&&min>=1&&min<=10000;
 const serviceCents=quoteCents(form.servicePrice,1000000);
 const shippingCents=quoteCents(form.shipping,10000000);
 const serviceIdentity=service?[p?.id,service.kind,service.id,service.quote_version,service.status].join('/'):null;
 useEffect(()=>{setForm(f=>({...f,servicePrice:'',serviceScope:'',serviceReason:''}));},[serviceIdentity]);
 const returnCfg=data.return_policy,arranged=arrangedEnabled??returnCfg?.arranged_enabled??false;
 const pickupHours=form.pickupHours.trim()||returnCfg?.pickup_hours||'',pickupContact=form.pickupContact.trim()||returnCfg?.pickup_contact||'',codeHours=form.codeHours.trim()?(/^\d+$/.test(form.codeHours.trim())?Number(form.codeHours):NaN):returnCfg?.code_hours??NaN;
 const returnConfigValid=!!returnCfg?.revision&&pickupHours.length>=3&&pickupHours.length<=250&&pickupContact.length>=3&&pickupContact.length<=250&&Number.isInteger(codeHours)&&codeHours>=1&&codeHours<=168&&form.returnReason.trim().length>=10&&form.returnReason.trim().length<=1000;
 const pickup=p?.return_pickup,pickupActive=!!pickup&&!pickup.consumed_at&&Date.parse(pickup.expires_at)>Date.now();
 const pickupInputs=/^[A-Fa-f0-9]{20}$/.test(form.pickupCode.trim())&&form.pickupScan.trim().length>0&&form.pickupCourier.trim().length>=2&&form.pickupWaybill.trim().length>=4;
 const dims=()=>({p_length:parseCbmInput(form.length),p_width:parseCbmInput(form.width),p_height:parseCbmInput(form.height),p_kg:parseCbmInput(form.kg)});
 const measured=dims();
 const measurements=Object.values(measured).every(v=>Number.isFinite(v)&&v>0)&&Math.max(measured.p_length,measured.p_width,measured.p_height)<10000&&measured.p_kg<100000;
 const evidence=form.evidence.trim().length>=15;
 if(!allowed)return <Card><Txt>Active Super Admin required.</Txt></Card>;
 if(readFailed||loading)return <Card><Txt size={12}>{loading?'Loading warehouse…':'Warehouse records unavailable.'}</Txt>{!loading?<OutlineBtn onPress={()=>void refresh()}>Refresh</OutlineBtn>:null}</Card>;
 return <View style={{gap:10}}>
  <Section title="Warehouse workspace">
   <View style={{flexDirection:'row',gap:8}}><Pill on={!testing} onPress={()=>{if(!busy){if(testing){clearWorkspace();setLoading(true);setTesting(false);setPage(0);}}}}>Live warehouse</Pill><Pill on={testing} onPress={()=>{if(!busy){if(!testing){clearWorkspace();setLoading(true);setTesting(true);setPage(0);}}}}>Test warehouse</Pill></View>
   {testing?<><Txt size={11} mut>Open My packages on the signed-in development customer app, then choose its test session. All test operations are isolated from live inventory, payments and notifications.</Txt>
    {sessions.map(x=><OutlineBtn key={x.owner_id} disabled={busy} primary={owner===x.owner_id} onPress={()=>{if(owner!==x.owner_id){clearWorkspace();setLoading(true);setOwner(x.owner_id);}}}>{x.owner_id+' · '+x.package_count+' packages'}</OutlineBtn>)}
    {!sessions.length?<Txt size={11} mut>No test sessions yet.</Txt>:null}
    <OutlineBtn disabled={busy||loading} onPress={()=>void refresh()}>Refresh sessions</OutlineBtn>
    {owner?<OutlineBtn disabled={busy||!snapshot.current} onPress={()=>confirmWarehouseAction('Reset test warehouse','Reset only this test session?', [{text:'Cancel',style:'cancel'},{text:'Reset',onPress:()=>{setSelected('');void call('preview_reset',{})}}])}>Reset test records</OutlineBtn>:null}</>:null}
  </Section>
  {!testing?<><Section title="Warehouse address">
   {data.warehouses.length?data.warehouses.map(w=><View key={w.id}><Txt size={12}>{w.label}</Txt><Txt size={11} mut>{w.address}</Txt></View>):<Txt size={11} color="#A90E02">No verified receiving address published. Registration is blocked.</Txt>}
   {input('label','Official warehouse name')}{input('address','Full official warehouse receiving address')}{input('reason','Audit reason for new address version')}
   <OutlineBtn disabled={busy||form.label.trim().length<2||form.address.trim().length<12||form.reason.trim().length<10} onPress={()=>void call('konsoliss_warehouse_configure',{p_label:form.label,p_address:form.address,p_reason:form.reason})}>Publish official receiving address</OutlineBtn>
   <Txt size={10} mut>Only authenticated customers with active paid CBM can see the official address. Existing registrations retain their original address version.</Txt>
  </Section>
  <Section title="Supplier returns">
   <Txt size={11}>Wantiss-arranged shipping: {returnCfg?.arranged_enabled?'Available':'Currently unavailable'}</Txt>
   <View style={{flexDirection:'row',gap:6}}><Pill on={!arranged} onPress={()=>setArrangedEnabled(false)}>Unavailable</Pill><Pill on={arranged} onPress={()=>setArrangedEnabled(true)}>Available</Pill></View>
   <Txt size={11} mut>{returnCfg?.pickup_configured?'Customer-arranged pickup configured.':'Customer-arranged pickup is blocked until hours and contact are published.'} The pickup address is the parcel's verified receiving warehouse.</Txt>
   {input('pickupHours','Pickup hours and time zone (blank retains current)')}{returnCfg?.pickup_hours?<Txt size={11} mut>{returnCfg.pickup_hours}</Txt>:null}
   {input('pickupContact','Warehouse pickup contact (blank retains current)')}{returnCfg?.pickup_contact?<Txt size={11} mut>{returnCfg.pickup_contact}</Txt>:null}
   {input('codeHours','Collection code validity in hours (1–168)',true)}<Txt size={11} mut>Current: {returnCfg?.code_hours??'—'} hours. Existing issued codes keep their original expiry.</Txt>
   {input('returnReason','Audit reason')}
   <OutlineBtn disabled={busy||!returnConfigValid} onPress={()=>confirmWarehouseAction('Publish return policy','Changes apply to new requests, unpaid arranged quotes and payments, and newly issued pickup codes. Already-paid returns remain releasable under their verified workflow.',[{text:'Cancel',style:'cancel'},{text:'Publish',onPress:()=>{setArrangedEnabled(null);void call('konsoliss_warehouse_configure_returns',{p_arranged_enabled:arranged,p_pickup_hours:pickupHours,p_pickup_contact:pickupContact,p_code_hours:codeHours,p_reason:form.returnReason,p_expected_revision:returnCfg?.revision})}}])}>Publish return policy</OutlineBtn>
  </Section>
  <Section title="Storage fee policy">
   <Txt size={11} mut>45 days free from measured receipt. Only explicitly documented customer-caused delays are chargeable. Every full 24-hour period is billed at the greater of the measured CBM rate and the package minimum. Rate revisions apply to future complete periods only; no automatic Wallet debits.</Txt>
   {cfg?<Txt size={12}>{cfg.enabled?'Enabled':'Paused'} · {warehouseUsd(cfg.rate_cents_cbm_day,'en',true)} / CBM / day · min {usd(cfg.minimum_cents_day)} / package / day</Txt>:<Txt size={11} mut>Storage policy unavailable.</Txt>}
   <View style={{flexDirection:'row',gap:6}}><Pill on={enabled} onPress={()=>setRateEnabled(true)}>Enabled</Pill><Pill on={!enabled} onPress={()=>setRateEnabled(false)}>Pause charging</Pill></View>
   {input('storageRate','USD per CBM per day (blank retains current)',true)}{input('storageMin','Minimum USD per package/day (blank retains current)',true)}{input('storageReason','Audit reason for prospective rate change')}
   <OutlineBtn disabled={busy||!validRate||form.storageReason.trim().length<10} onPress={()=>confirmWarehouseAction('Publish storage policy','New rates apply to future storage periods. Previously earned fees stay unchanged.',[{text:'Cancel',style:'cancel'},{text:'Publish',onPress:()=>{setRateEnabled(null);void call('konsoliss_warehouse_configure_storage',{p_enabled:enabled,p_rate_cents:rate,p_minimum_cents:min,p_reason:form.storageReason,p_expected_revision:cfg?.revision})}}])}>Publish storage policy</OutlineBtn>
  </Section>
  </>:null}
  <Section title="Warehouse packages">
   <Txt size={11} mut>Do not accept unregistered or unpaid cargo into customer inventory. Physically refused shipments require a documented exception handled outside customer stock; do not invent receipt records.</Txt>
   <TextInput accessibilityLabel="Search packages" value={query} onChangeText={setQuery} placeholder="Customer, tracking or reference" style={field}/>
   <View style={{flexDirection:'row',flexWrap:'wrap',gap:5}}>{['All','Incoming','Stored','Services','Returns','Consolidation'].map(x=><Pill key={x} on={tab===x} onPress={()=>{if(!busy){setTab(x);setSelected('')}}}>{x}</Pill>)}</View>
   <OutlineBtn onPress={()=>void refresh()} disabled={busy||loading}>{loading?'Loading…':'Refresh'}</OutlineBtn>
   {data.packages.filter(x=>tab==='All'||tab==='Incoming'&&!x.received_at||tab==='Stored'&&!!x.received_at&&!x.warehouse_returned_at||tab==='Services'&&(x.verification_status==='requested'||x.repack_status==='requested')||tab==='Returns'&&!!x.return_id||tab==='Consolidation'&&!!x.allocation_status).filter(x=>[x.id,x.customer_id,x.piece_reference,x.tracking_number,x.description].join(' ').toLowerCase().includes(query.toLowerCase())).map(x=><View key={x.id} style={{borderBottomWidth:.5,borderColor:'#D6C8A5',paddingVertical:8,gap:4}}>
    <Txt size={12}>{x.courier||'—'} · {x.tracking_number||x.piece_reference}</Txt><Txt size={10} mut>{x.customer_id} · {x.description||'External purchase'}</Txt>
    <Txt size={11}>{x.warehouse_returned_at?'Returned':x.allocation_status|| (x.received_at?'Stored':x.carrier_status||'Not registered')} · {x.measured_cbm??x.declared_cbm} CBM{x.cbm_reserved_only&&x.measured_cbm==null?' reserved · Awaiting measurement':''} · {x.measured_kg??'—'} kg</Txt>
    <OutlineBtn disabled={busy} onPress={()=>{setSelected(x.id);setForm(base)}}>{x.id===selected?'Selected':'Open operations'}</OutlineBtn>
   </View>)}
   {!data.packages.length&&!loading?<Txt size={11} mut>No registered paid packages.</Txt>:null}
   {!testing?<View style={{flexDirection:'row',gap:8}}><OutlineBtn disabled={busy||page===0||loading} onPress={()=>setPage(n=>n-1)}>Previous</OutlineBtn><OutlineBtn disabled={busy||data.packages.length<100||loading} onPress={()=>setPage(n=>n+1)}>Next</OutlineBtn></View>:null}
  </Section>
  {p?<Section title="Selected package operations">
   <Txt size={12}>{p.piece_reference}</Txt>
   {p.received_at&&p.storage?<Card>
    <Txt size={12}>Storage charges · {p.storage.chargeable?'Customer-caused hold':'Not currently chargeable'}</Txt>
    <Txt size={11}>Accrued {usd(p.storage.accrued_cents)} · Paid {usd(p.storage.paid_cents)} · Waived {usd(p.storage.waived_cents)} · Due {usd(p.storage.due_cents)}</Txt>
    {p.storage.chargeable&&p.storage.daily_cents!=null?<Txt size={11} mut>{usd(p.storage.daily_cents)} per full chargeable day, after the first 45 days.</Txt>:null}
    {!p.warehouse_returned_at&&!p.allocation_status?<>{input('holdReason','Document customer-caused delay, or reason to pause/waive')}
     <View style={{flexDirection:'row',flexWrap:'wrap',gap:5}}>
      <OutlineBtn disabled={busy||p.storage.chargeable||!cfg?.enabled||form.holdReason.trim().length<15} onPress={()=>void call('konsoliss_warehouse_set_storage_hold',{p_piece:p.id,p_chargeable:true,p_reason:form.holdReason})}>Start customer-caused hold</OutlineBtn>
      <OutlineBtn disabled={busy||!p.storage.chargeable||form.holdReason.trim().length<15} onPress={()=>void call('konsoliss_warehouse_set_storage_hold',{p_piece:p.id,p_chargeable:false,p_reason:form.holdReason})}>Pause / Wantiss delay</OutlineBtn>
      <OutlineBtn disabled={busy||p.storage.due_cents<=0||form.holdReason.trim().length<15} onPress={()=>confirmWarehouseAction('Waive unpaid storage',usd(p.storage!.due_cents),[{text:'Cancel',style:'cancel'},{text:'Confirm waiver',onPress:()=>void call('konsoliss_warehouse_waive_storage',{p_piece:p.id,p_expected_cents:p.storage!.due_cents,p_reason:form.holdReason})}])}>Waive outstanding balance and pause</OutlineBtn>
     </View></>:null}
    {p.storage.due_cents>0?<Txt size={11} color="#A90E02">Do not dispatch or hand over until the outstanding balance is paid or legitimately waived.</Txt>:null}
   </Card>:null}
   {p.carrier_status==='submitted'?<Card>
    <Txt size={11}>Verify both the actual delivery address and recipient/package ownership against the registered warehouse.</Txt>
    <Txt size={11} mut>{p.verification_address||'No address available — do not confirm'}</Txt>
    {input('scan','First actual carrier scan (ISO date/time with timezone)')}{input('evidence','Carrier evidence and address/recipient match or rejection reason')}
    <OutlineBtn disabled={busy||!evidence||!Number.isFinite(Date.parse(form.scan))||!p.verification_address} onPress={()=>void call('konsoliss_warehouse_verify_carrier',{p_piece:p.id,p_match:true,p_first_scan:new Date(form.scan).toISOString(),p_evidence:form.evidence})}>Confirm carrier, warehouse address and ownership</OutlineBtn>
    <OutlineBtn disabled={busy||!evidence} onPress={()=>void call('konsoliss_warehouse_verify_carrier',{p_piece:p.id,p_match:false,p_first_scan:null,p_evidence:form.evidence})}>Reject invalid destination or ownership</OutlineBtn>
   </Card>:null}
   {p.carrier_status==='carrier_accepted'&&!p.received_at?<Card>
    <Txt size={11}>Record an actual physical intake. The server rejects receipt without active paid space or verified carrier/address ownership.</Txt>
    {input('receipt','Unique physical scan / receipt reference')}{input('length','Length cm',true)}{input('width','Width cm',true)}{input('height','Height cm',true)}{input('kg','Gross kg',true)}
    <OutlineBtn disabled={busy||form.receipt.trim().length<10||!measurements} onPress={()=>void call('konsoliss_warehouse_receive',{p_piece:p.id,p_reference:form.receipt,...dims()})}>Record measured warehouse receipt</OutlineBtn>
   </Card>:null}
   {p.received_at&&!p.warehouse_returned_at&&!p.allocation_status&&(!p.return_id||p.return_status==='rejected')?<Card>
    <Txt size={12}>Physical verification · {p.verification_status||'not requested'} / repackaging · {p.repack_status||'not requested'}</Txt>
    <View style={{flexDirection:'row',gap:5}}><Pill on={serviceKind==='verify'} onPress={()=>{if(!busy)setServiceKind('verify')}}>Verification</Pill><Pill on={serviceKind==='repack'} onPress={()=>{if(!busy)setServiceKind('repack')}}>Repackaging</Pill></View>
    {service&&!['cancelled','refunded'].includes(service.status)?<><Txt size={11}>{service.status} {service.quoted_cents!=null?' · '+usd(service.quoted_cents):''}</Txt>{service.quote_scope?<Txt size={11} mut>{service.quote_scope}</Txt>:null}
     {['requested','quoted'].includes(service.status)?<>
      {input('servicePrice','Service price USD',true)}{input('serviceScope','Exact customer-visible scope and inclusions')}
      <OutlineBtn disabled={busy||serviceCents===null||form.serviceScope.trim().length<10||form.serviceScope.trim().length>1000} onPress={()=>void call('konsoliss_warehouse_quote_service',{p_service:service.id,p_cents:serviceCents,p_scope:form.serviceScope,p_expected_version:service.quote_version})}>Publish service quote</OutlineBtn>
      <Txt size={10} color="#A90E02">Do not perform work until the customer accepts and pays.</Txt>
     </>:null}
     {service.status==='paid'?<>
      {input('evidence','Actual inspection/repackaging evidence reference and notes')}
      {service.kind==='verify'?<OutlineBtn disabled={busy||!evidence} onPress={()=>void call('konsoliss_warehouse_complete_service',{p_piece:p.id,p_kind:'verify',p_evidence:form.evidence})}>Complete paid verification</OutlineBtn>:<>{input('length','New length cm',true)}{input('width','New width cm',true)}{input('height','New height cm',true)}{input('kg','New gross kg',true)}<OutlineBtn disabled={busy||!evidence||!measurements} onPress={()=>void call('konsoliss_warehouse_complete_service',{p_piece:p.id,p_kind:'repack',p_evidence:form.evidence,...dims()})}>Complete paid repack with measured dimensions</OutlineBtn></>}
     </>:null}
     {['requested','quoted','paid'].includes(service.status)?<>{input('serviceReason','Reason for cancelling an unperformed service')}{<OutlineBtn disabled={busy||form.serviceReason.trim().length<10} onPress={()=>confirmWarehouseAction(service.status==='paid'?'Cancel and refund service':'Cancel service',service.status==='paid'?usd(service.quoted_cents)+' will be returned to the customer Wallet.':'No payment was taken.',[{text:'Back',style:'cancel'},{text:'Confirm',style:'destructive',onPress:()=>void call('konsoliss_warehouse_cancel_service',{p_service:service.id,p_reason:form.serviceReason})}])}>{service.status==='paid'?'Cancel unperformed service and refund':'Cancel unpaid service'}</OutlineBtn>}</>:null}
    </>:<><Txt size={11} mut>No service requirement recorded.</Txt><OutlineBtn disabled={busy||(serviceKind==='verify'?p.verification_status==='completed':p.repack_status==='completed')} onPress={()=>void call('konsoliss_warehouse_request_service',{p_piece:p.id,p_kind:serviceKind})}>{serviceKind==='verify'?'Require verification':'Require repackaging'}</OutlineBtn></>}
    <Txt size={11} mut>Do not confirm customs or freight from a physical inspection. Only record a genuine documented customs decision; approval here is limited to cases with no additional customs payment due.</Txt>
    {input('evidence','Documented customs decision reference')}
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:5}}>{['approved','held','rejected'].map(s=><OutlineBtn key={s} disabled={busy||!evidence} onPress={()=>void call('konsoliss_warehouse_customs_review',{p_piece:p.id,p_status:s,p_document:form.evidence})}>Customs: {s}</OutlineBtn>)}</View>
   </Card>:null}
   {p.return_id?<Card>
    <Txt size={12}>Supplier return · {p.return_status==='rejected'?'Cancelled (unpaid)':p.return_status==='paid'&&p.return_mode==='customer_courier'?(pickupActive?'Ready for collection':pickup?'Collection code expired':'Awaiting preparation'):p.return_status}</Txt>
    {p.return_mode==='arranged'?<Txt size={11}>Destination: {p.return_destination}</Txt>:null}<Txt size={11}>Mode: {p.return_mode==='customer_courier'?'Own courier':'Wantiss-arranged'} · Measured {p.measured_kg} kg</Txt><Txt size={11}>Service: {usd(p.service_cents)} · Shipping: {p.return_mode==='customer_courier'?'Customer pays courier directly':usd(p.shipping_cents)}</Txt>
    {(p.return_status==='requested'||p.return_status==='quoted')&&(p.return_mode==='arranged'||p.return_status==='requested')?<>
     {p.return_mode==='arranged'?input('shipping','Verified shipping quote in USD',true):<Txt size={11} mut>Legacy request: customer pays shipping directly. Confirm service fee quote only.</Txt>}
     {input('evidence','Verified shipping quote or legacy own-courier note')}
     <OutlineBtn disabled={busy||!evidence||!['customer_courier','arranged'].includes(p.return_mode??'')||(p.return_mode==='arranged'&&(!returnCfg?.arranged_enabled||shippingCents===null))} onPress={()=>void call('konsoliss_warehouse_quote_return',{p_return:p.return_id,p_shipping_cents:p.return_mode==='arranged'?shippingCents:0,p_evidence:form.evidence})}>Publish return quote</OutlineBtn>
    </>:null}
    {p.return_status==='paid'&&p.return_mode==='customer_courier'?<>
      <Txt size={11} mut>Prepare and physically locate the parcel at its verified warehouse. Never arrange collection before payment and readiness. Do not pay the courier or accept collect-on-delivery shipping.</Txt>
      {pickup?<><Txt size={11}>{pickup.address}</Txt><Txt size={11} mut>{pickup.hours} · {pickup.contact}</Txt><Txt size={11} mut>Code expires {new Date(pickup.expires_at).toLocaleString()}</Txt></>:<Txt size={11} mut>Pickup location: {p.verification_address||'Verified warehouse not available'}</Txt>}
      {!pickupActive?<OutlineBtn primary disabled={busy||!!p.storage?.due_cents||(!testing&&!returnCfg?.pickup_configured)} onPress={()=>confirmWarehouseAction(pickup?'Reissue expired collection code':'Mark ready for collection','Confirm the physical package is prepared at its verified warehouse. The customer receives a notification. The collection code is visible only to the owner.',[{text:'Cancel',style:'cancel'},{text:'Confirm',onPress:()=>void call('konsoliss_warehouse_prepare_pickup',{p_return:p.return_id})}])}>{pickup?'Reissue expired code':'Mark ready for collection'}</OutlineBtn>:<>
       {input('pickupScan','Scan original warehouse receipt barcode')}{input('pickupCode','Scan collection QR or enter collection code',false,true)}{input('pickupCourier','Courier company')}{input('pickupWaybill','Prepaid return waybill / tracking number')}
       {testing?<Txt size={11} mut>Test receipt barcode: {p.piece_reference}. Obtain the test collection code from the customer app.</Txt>:null}
       <OutlineBtn primary disabled={busy||!!p.storage?.due_cents||!pickupInputs} onPress={()=>confirmWarehouseAction('Confirm physical collection','Only confirm when the actual parcel, prepaid courier waybill and collection code have been presented. The code will be consumed and the parcel released atomically.',[{text:'Cancel',style:'cancel'},{text:'Release',style:'destructive',onPress:()=>void call('konsoliss_warehouse_collect_return',{p_return:p.return_id,p_code:form.pickupCode.trim(),p_scan:form.pickupScan.trim(),p_courier:form.pickupCourier.trim(),p_waybill:form.pickupWaybill.trim()})}])}>Verify code and confirm handover</OutlineBtn>
      </>}
    </>:p.return_status==='paid'?<>{input('evidence','Actual handover receipt, assigned courier and identity evidence')}<OutlineBtn primary disabled={busy||!evidence||!!p.storage?.due_cents} onPress={()=>void call('konsoliss_warehouse_release_return',{p_return:p.return_id,p_evidence:form.evidence})}>Confirm physical handover to authorized courier</OutlineBtn></>:p.return_status==='rejected'?<Txt size={11} mut>Unpaid return cancelled; no handover authorized.</Txt>:p.return_status!=='released'?<Txt size={11} color="#A90E02">Payment required before release, even if you use your own courier.</Txt>:<><Txt size={11} mut>Physical handover recorded.</Txt>{pickup?.waybill?<Txt size={11}>{pickup.courier} · {pickup.waybill}</Txt>:null}</>}

   </Card>:null}
   {p.received_at&&!p.warehouse_returned_at&&(!p.return_id||p.return_status==='rejected')?<Card>
    <Txt size={12}>Consolidation</Txt><Txt size={11} mut>Existing assigned filling container only. Route must be verified and compatible with the booking; genuine customs approval and measured receipt are required.</Txt>
    {testing?<Txt size={11}>Test container: preview-container</Txt>:<>{input('container','Container UUID')}{input('route','Verified booking route code')}</>}{input('evidence','Physical stage/load scan or documented route evidence')}
    {!testing?<OutlineBtn disabled={busy||!form.container.trim()||!form.route.trim()||!evidence} onPress={()=>void call('konsoliss_warehouse_container_route',{p_container:form.container,p_route:form.route,p_evidence:form.evidence})}>Record verified container route</OutlineBtn>:null}
    {p.allocation_status==='staged'?<OutlineBtn disabled={busy||!evidence} onPress={()=>void call('konsoliss_warehouse_allocate',{p_piece:p.id,p_container:p.container_id,p_action:'load',p_evidence:form.evidence})}>Record physical loading scan</OutlineBtn>:p.allocation_status==='loaded'?<Txt size={11}>Physically loaded</Txt>:<OutlineBtn disabled={busy||(!testing&&!form.container.trim())||!evidence||!!p.storage?.due_cents} onPress={()=>void call('konsoliss_warehouse_allocate',{p_piece:p.id,p_container:testing?'preview-container':form.container,p_action:'stage',p_evidence:form.evidence})}>Move out for consolidation</OutlineBtn>}
   </Card>:null}
  </Section>:null}
  {notice?<Txt size={11} color="#1E8E3E">{notice}</Txt>:null}{error?<Txt size={11} color="#A90E02">{error}</Txt>:null}
 </View>
}
