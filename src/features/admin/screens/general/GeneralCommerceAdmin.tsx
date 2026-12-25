import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ActivityIndicator} from 'react-native';
import {hasServerPermission,session} from '../../state/access';
import {useDb} from '../../state/db';
import {Card,Section} from '../../ui/Card';
import {Btn,Chips,OutlineBtn,Row,StatusPill} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';
import {useForm,type FieldSpec,type FormValues} from '../../ui/FormSheet';
import {useToast} from '../../ui/Toast';
import {importerRpc,integer} from './generalImportApi';
import {GeneralFeedbackQueue} from './GeneralFeedbackQueue';
type SectionKey='Orders'|'Market policy'|'Product promotions'|'Voucher drafts'|'Customer feedback'|'Top-up packs';
const permissions:Record<SectionKey,string>={'Orders':'general.orders.manage','Market policy':'general.orders.manage','Product promotions':'general.promotions.manage','Voucher drafts':'general.promotions.manage','Customer feedback':'general.customer_feedback.manage','Top-up packs':'importer.plans.manage'};
type Order={id:string;parent_id:string;business_id:string;merchant_name:string;payment_state:string;payment_rail:string;state:string;total_minor:number;merchant_net_minor:number;currency:string;fulfillment_reference:string|null;return_reason:string|null;settle_after:string|null;settled_at:string|null;items:{sku_id:string;title:string;sku_name:string;quantity:number}[]};
type AdminOrderAction = 'admin_confirm_delivery' | 'admin_accept_return' | 'admin_reject_return';
type OrderReceipt = Order & {decision_reason: string | null};

function confirmsOrderAction(order: Order, receipt: OrderReceipt | null, action: AdminOrderAction, auditReason: string) {
 if (!receipt || receipt.id !== order.id || receipt.parent_id !== order.parent_id ||
     receipt.business_id !== order.business_id || receipt.total_minor !== order.total_minor ||
     receipt.currency !== order.currency || receipt.payment_rail !== order.payment_rail) return false;
 if (action === 'admin_confirm_delivery') return receipt.state === 'delivered' && receipt.payment_state === 'paid';
 if (receipt.decision_reason !== auditReason) return false;
 if (action === 'admin_reject_return') return receipt.state === 'delivered' && receipt.payment_state === 'paid';
 return receipt.state === 'returned' && (receipt.payment_state === 'refund_pending' || receipt.payment_state === 'refunded');
}

type Market={market_id:string;display_name:string;tax_bps:number|null;tax_base:string|null;return_window_days:number;acceptance_window_minutes:number;checkout_ready:boolean};
type Promotion={id:string;title:string;product_id:string;discount_type:string;discount_value:number;starts_at:string;ends_at:string;enabled:boolean};
type Voucher={id:string;code:string;currency:string;market_id:string;discount_type:'fixed'|'percent';discount_value:number;minimum_subtotal_minor:number;maximum_discount_minor:number|null;redemption_limit:number;per_buyer_limit:number;state:'draft'|'archived';ends_at:string};
type Pack={id:string;pack_code:string;display_name:string;version:number;price_minor:number;import_units:number;refresh_units:number;upload_units:number;bytes_units:number;attempt_units:number;available:boolean};
const textField=(id:string,label:string,value?:string):FieldSpec=>({id,label,type:'text',required:true,value});
const numberField=(id:string,label:string,value?:number|null):FieldSpec=>({id,label,type:'number',required:true,value:value??undefined});
const reasonField:FieldSpec={id:'reason',label:'Audit reason',type:'textarea',required:true,maxLength:500};
const reason=(v:FormValues)=>{const r=String(v.reason??'').trim();if(r.length<3||r.length>500)throw Error('An audit reason (3–500 characters) is required.');return r;};
const uuid=(v:FormValues,key:string)=>{const s=String(v[key]??'').trim();if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s))throw Error('Enter a valid product UUID.');return s;};
const asDate=(v:FormValues,key:string)=>{const raw=String(v[key]??'');if(!raw.includes('T')&&!/^\d{4}-\d{2}-\d{2}$/.test(raw))throw Error('Enter an ISO date or UTC time.');const d=new Date(raw);if(!Number.isFinite(d.getTime()))throw Error('Enter valid dates.');return d.toISOString();};
const money=(n:number,c='USD')=>c+' '+(n/100).toFixed(2);
export function GeneralCommerceAdmin(){
 useDb();
 const allowed=(Object.keys(permissions) as SectionKey[]).filter(k=>hasServerPermission(permissions[k],k==='Customer feedback'?'manage':'view'));
 const [open,setOpen]=useState(false),[selected,setSelected]=useState<SectionKey>('Orders'),[page,setPage]=useState(0),[rev,setRev]=useState(0),[result,setResult]=useState<{key:string;data:unknown[]|null;error:string|null}|null>(null);
 const active=allowed.includes(selected)?selected:allowed[0],key=JSON.stringify([active,page,rev,session.userId,open]),manage=!!active&&hasServerPermission(permissions[active],'manage'),form=useForm(),toast=useToast();
 useEffect(()=>{if(!open||!active||active==='Customer feedback')return;let live=true;const abort=new AbortController();const name=active==='Orders'?'wantiss_general_admin_orders':active==='Market policy'?'wantiss_general_admin_market_policies':active==='Product promotions'?'wantiss_general_promotions':active==='Voucher drafts'?'wantiss_general_voucher_drafts':'wantiss_import_admin_topup_packs';const args=active==='Orders'?{p_offset:page*30,p_limit:30}:active==='Product promotions'?{p_product_id:null}:active==='Voucher drafts'?{p_business_id:null,p_offset:page*30}:{};
 importerRpc<unknown[]>(name,args,abort.signal).then(data=>{if(live)setResult({key,data,error:null});}).catch(e=>{if(live)setResult({key,data:null,error:String(e.message??e)});});return()=>{live=false;abort.abort();};},[key,active,page,open]);
 const staff = session.userId;
 const canRefund = hasServerPermission('finance.refund', 'manage');
 const orderScope = useRef<object | null>(null);
 const pendingOrderScope = useRef<object | null>(null);
 useLayoutEffect(() => {
  if (!open || active !== 'Orders' || !manage || !staff) return;
  orderScope.current = {};
  return () => { orderScope.current = null; };
 }, [active, canRefund, key, manage, open, staff]);
 if(!allowed.length)return null;
 const data=result?.key===key?result.data:null,error=result?.key===key?result.error:null;
 const refresh=()=>setRev(v=>v+1);
 const perform=async(name:string,args:Record<string,unknown>)=>{await importerRpc(name,args);refresh();toast('Saved');};
 const openForm=(title:string,fields:FieldSpec[],fn:(v:FormValues)=>Promise<void>,sub?:string)=>form({title,fields:[...fields,reasonField],sub,buttons:[{label:'Confirm',key:'save',primary:true}],onSubmit:async(_,v)=>fn(v)});
 const orderAction = (order: Order, action: AdminOrderAction) => {
  const scope = orderScope.current;
  const canSubmit = () => !!scope && orderScope.current === scope && session.userId === staff &&
   hasServerPermission('general.orders.manage', 'manage') &&
   (action !== 'admin_accept_return' || hasServerPermission('finance.refund', 'manage'));
  if (!canSubmit() || pendingOrderScope.current === scope) return;

  const stale = 'This order page or your access changed. Close the form and reopen the current order.';
  const uncertain = 'Could not confirm the order decision. Close this form and check the refreshed orders before trying again.';
  openForm(action.replaceAll('_', ' ') + ' · ' + order.merchant_name, [], async values => {
   if (!canSubmit() || pendingOrderScope.current === scope) throw Error(stale);
   const auditReason = reason(values);
   pendingOrderScope.current = scope;
   let receipt: OrderReceipt | null = null;
   try {
    receipt = await importerRpc<OrderReceipt>('wantiss_general_order_action', {
     p_order_id: order.id, p_action: action, p_reason: auditReason, p_reference: null,
    });
   } catch {
    // A lost response can arrive after a committed decision. Reread the queue before another attempt.
   } finally {
    if (pendingOrderScope.current === scope) pendingOrderScope.current = null;
   }
   if (!canSubmit()) throw Error(stale);
   orderScope.current = null;
   refresh();
   if (!confirmsOrderAction(order, receipt, action, auditReason)) throw Error(uncertain);
   toast('Saved');
  }, 'Verify evidence before acting. Refunds use the original payment rail.');
 };
 const editPolicy=(m:Market)=>openForm('Market policy · '+m.display_name,[numberField('tax','Tax basis points (100 = 1%)',m.tax_bps),{id:'base',label:'Tax applies to',type:'select',options:['products','products_and_shipping'],required:true,value:m.tax_base??'products'},numberField('days','Return days',m.return_window_days),numberField('minutes','Merchant acceptance minutes',m.acceptance_window_minutes),{id:'ready',label:'Market policy configured and ready',type:'check',value:m.checkout_ready}],v=>perform('wantiss_general_admin_market_policy',{p_market_id:m.market_id,p_tax_bps:integer(v.tax,'Tax',0,10000),p_tax_base:v.base,p_return_days:integer(v.days,'Return days',0,365),p_acceptance_minutes:integer(v.minutes,'Minutes',1,10080),p_ready:v.ready===true,p_reason:reason(v)}),'This does not enable the global catalogue, checkout or payment gates.');
 const newPromotion=()=>openForm('Create Wantiss-funded discount',[textField('product','General product UUID'),{id:'type',label:'Type',type:'select',options:['percent','fixed'],value:'percent'},numberField('value','Value (basis points or minor currency units)'),textField('start','Starts at ISO UTC',new Date().toISOString()),textField('end','Ends at ISO UTC')],v=>perform('wantiss_general_set_promotion',{p_product_id:uuid(v,'product'),p_funding:'wantiss',p_type:v.type,p_value:integer(v.value,'Discount',1,100000000000),p_starts_at:asDate(v,'start'),p_ends_at:asDate(v,'end'),p_reason:reason(v)}),'Discounts cannot stack; Wantiss funding is capped at commission.');
 const newVoucher=()=>openForm('Create platform voucher draft',[
  textField('market','Shopping market UUID'),{id:'currency',label:'Currency',type:'select',options:['USD','HTG','DOP','PHP','CAD'],value:'USD'},
  textField('code','Voucher code'),{id:'type',label:'Discount type',type:'select',options:['percent','fixed'],value:'percent'},
  numberField('value','Discount (basis points or minor units)'),numberField('minimum','Minimum product subtotal (minor units)',0),numberField('cap','Maximum percentage discount (minor units; 0 for fixed)',0),
  numberField('limit','Total redemption limit'),numberField('buyer','Redemptions per buyer',1),textField('start','Starts at ISO UTC',new Date().toISOString()),textField('end','Ends at ISO UTC')
 ],v=>perform('wantiss_general_create_voucher_draft',{p_business_id:null,p_market_id:uuid(v,'market'),p_currency:v.currency,p_code:String(v.code??'').trim(),p_discount_type:v.type,p_discount_value:integer(v.value,'Discount',1,v.type==='percent'?10000:100000000000),p_minimum_subtotal_minor:integer(v.minimum,'Minimum',0,100000000000),p_maximum_discount_minor:v.type==='percent'?integer(v.cap,'Maximum',1,100000000000):null,p_redemption_limit:integer(v.limit,'Redemptions',1,1000000),p_per_buyer_limit:integer(v.buyer,'Per buyer',1,1000000),p_starts_at:asDate(v,'start'),p_ends_at:asDate(v,'end'),p_reason:reason(v)}),'Draft only: coupon redemption and financial settlement are not enabled.');
 const newPack=()=>openForm('Version a top-up pack',[textField('code','Pack code (lowercase, underscores)'),textField('name','Display name'),numberField('price','Price in USD cents'),numberField('imports','Product imports'),numberField('refreshes','Refreshes'),numberField('uploads','Uploads'),numberField('bytes','Upload bytes'),numberField('attempts','Provider attempts'),{id:'publish',label:'Publish pack terms',type:'check',value:false}],v=>perform('wantiss_import_admin_save_topup_pack',{p_code:String(v.code??'').trim(),p_name:String(v.name??'').trim(),p_price:integer(v.price,'Price',1,100000000),p_imports:integer(v.imports,'Imports',0,1000000),p_refreshes:integer(v.refreshes,'Refreshes',0,1000000),p_uploads:integer(v.uploads,'Uploads',0,1000000),p_bytes:integer(v.bytes,'Bytes',0,1000000000000),p_attempts:integer(v.attempts,'Attempts',0,1000000),p_publish:v.publish===true,p_reason:reason(v)}),'Publishing terms does not enable purchases. All additional units expire at the current monthly renewal.');
 return <Card><Row><Txt weight={600}>General commerce</Txt><OutlineBtn onPress={()=>setOpen(x=>!x)}>{open?'Close':'Open'}</OutlineBtn></Row>{open?<><Chips options={allowed} value={active} onChange={v=>{setSelected(v);setPage(0);}}/>{active!=='Customer feedback'?<Row wrap><OutlineBtn onPress={refresh}>Refresh</OutlineBtn>{active==='Product promotions'&&manage?<Btn onPress={newPromotion}>Create promotion</Btn>:null}{active==='Voucher drafts'&&manage?<Btn onPress={newVoucher}>Create voucher draft</Btn>:null}{active==='Top-up packs'&&manage?<Btn onPress={newPack}>Create pack version</Btn>:null}{active==='Product promotions'&&hasServerPermission('importer.moderation.review','manage')?<OutlineBtn onPress={()=>openForm('Take down General listing',[textField('product','Product UUID')],v=>perform('wantiss_general_admin_takedown',{p_product:uuid(v,'product'),p_reason:reason(v)}))}>Take down listing</OutlineBtn>:null}</Row>:null}
 {active==='Customer feedback'?<GeneralFeedbackQueue />:error?<Txt>{error}</Txt>:!data?<ActivityIndicator/>:!data.length?<Txt mut>No records.</Txt>:null}
 {active==='Orders'&&(data as Order[]|null)?.map(o=><Section key={o.id} title={o.merchant_name} right={<StatusPill label={o.state.replaceAll('_',' ')}/>}>
 <Txt mut size={11}>{o.id} · {o.payment_rail} · {o.payment_state}</Txt><Txt>{money(o.total_minor,o.currency)} · Merchant {money(o.merchant_net_minor,o.currency)}</Txt>
 {o.items.map(i=><Txt key={i.sku_id} size={12}>{i.quantity} × {i.title} · {i.sku_name}</Txt>)}
 {o.fulfillment_reference?<Txt mut>Evidence reference: {o.fulfillment_reference}</Txt>:null}{o.return_reason?<Txt mut>Return: {o.return_reason}</Txt>:null}{o.settle_after?<Txt mut>Release eligible {new Date(o.settle_after).toLocaleString()}{o.settled_at?' · Settled':''}</Txt>:null}
 <Row wrap>{manage&&o.state==='shipped'&&o.payment_state==='paid'?<OutlineBtn onPress={()=>orderAction(o,'admin_confirm_delivery')}>Verify delivery</OutlineBtn>:null}{manage&&o.state==='return_requested'&&o.payment_state==='paid'?<>{canRefund?<OutlineBtn onPress={()=>orderAction(o,'admin_accept_return')}>Approve return and refund</OutlineBtn>:null}<OutlineBtn onPress={()=>orderAction(o,'admin_reject_return')}>Reject return</OutlineBtn></>:null}</Row></Section>)}
 {active==='Market policy'&&(data as Market[]|null)?.map(m=><Section key={m.market_id} title={m.display_name} right={<StatusPill label={m.checkout_ready?'Configured':'Not configured'}/>}>
 <Txt mut>{m.tax_bps===null?'Tax not configured':(m.tax_bps/100)+'% · '+m.tax_base} · {m.return_window_days} return days · {m.acceptance_window_minutes/60} acceptance hours</Txt>{manage?<OutlineBtn onPress={()=>editPolicy(m)}>Edit policy</OutlineBtn>:null}</Section>)}
 {active==='Product promotions'&&(data as Promotion[]|null)?.map(p=><Section key={p.id} title={p.title} right={<StatusPill label={p.enabled?'Enabled':'Disabled'}/>}><Txt mut>{p.product_id} · {p.discount_type==='percent'?p.discount_value/100+'%':p.discount_value+' minor units'} · {new Date(p.ends_at).toLocaleDateString()}</Txt>{manage&&p.enabled?<OutlineBtn onPress={()=>openForm('Disable promotion',[],v=>perform('wantiss_general_disable_promotion',{p_id:p.id,p_reason:reason(v)}))}>Disable</OutlineBtn>:null}</Section>)}
 {active==='Voucher drafts'?<Txt mut>Campaign authoring only. Buyer coupon redemption is not enabled.</Txt>:null}
 {active==='Voucher drafts'&&(data as Voucher[]|null)?.map(v=><Section key={v.id} title={v.code} right={<StatusPill label={v.state}/>}><Txt>{v.discount_type==='percent'?v.discount_value/100+'%':money(v.discount_value,v.currency)} · minimum {money(v.minimum_subtotal_minor,v.currency)}</Txt><Txt mut>{v.redemption_limit} redemptions · {v.per_buyer_limit} per buyer · {new Date(v.ends_at).toLocaleDateString()}</Txt>{manage&&v.state==='draft'?<OutlineBtn onPress={()=>openForm('Archive voucher draft',[],x=>perform('wantiss_general_archive_voucher_draft',{p_id:v.id,p_reason:reason(x)}))}>Archive</OutlineBtn>:null}</Section>)}
 {active==='Top-up packs'&&(data as Pack[]|null)?.map(p=><Section key={p.id} title={p.display_name+' · v'+p.version} right={<StatusPill label={p.available?'Published':'Draft/disabled'}/>}><Txt>{money(p.price_minor)} · {p.import_units} imports · {p.refresh_units} refreshes · {p.upload_units} uploads</Txt><Txt mut>{p.attempt_units} attempts · {p.bytes_units} bytes</Txt>{p.available&&manage?<OutlineBtn onPress={()=>openForm('Disable pack',[],v=>perform('wantiss_import_admin_disable_topup_pack',{p_id:p.id,p_reason:reason(v)}))}>Disable</OutlineBtn>:null}</Section>)}
 {(active==='Orders'||active==='Voucher drafts')?<Row>{page>0?<OutlineBtn onPress={()=>setPage(v=>v-1)}>Previous</OutlineBtn>:null}{data?.length===30?<OutlineBtn onPress={()=>setPage(v=>v+1)}>Next</OutlineBtn>:null}</Row>:null}</>:null}</Card>;
}
