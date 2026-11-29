import {StayzRoomEditor}from './StayzRoomEditor';
import {StayzMaintenanceAlerts} from './StayzMaintenanceAlerts';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {TextInput,View} from 'react-native';
import {supabase} from '../../lib/supabase';
import {useTheme} from '../../theme/ThemeContext';
import {Card,Section} from '../../ui/Card';
import {OutlineBtn,SelectMenu} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';
import {canServerPermission} from '../../state/access';

type Property={id:string;name:string;published:boolean;moderation_status:string;updated_at:string;overnight_price:number;hourly_price:number;day_price:number;extended_price:number;tax_percent:number;details:Record<string,unknown>};
type Ticket={id:string;booking_id?:string;body:string;kind:string;status:string;reply?:string;created_at:string};
type Operations={properties:Property[];analytics:{days:number;bookings:number;gross:number;refunds:number;completed:number;statusCounts:Record<string,number>};settings:{currency:string;inventoryModel:string;cancellationFreeHours:number;lateRefundPercent:number;platformFeePercent:number};audit:{id:number;action:string;created_at:string;record_id?:string}[]};
const inventory=[['guests','Guests'],['bedrooms','Bedrooms'],['baths','Bathrooms']];
const pricing=[['price','Nightly price (USD)'],['hourlyPrice','Hourly price (USD)'],['dayPrice','Day-use price (USD)'],['extendedPrice','Weekly price (USD)'],['taxPercent','Tax (%)'],['cleaning','Cleaning fee (USD)'],['hourlyExtensionPrice','Hourly extension (USD)'],['nightExtensionPrice','Night extension (USD)'],['minNights','Minimum nights'],['maxNights','Maximum nights'],['checkin','Check-in (HH:MM)'],['checkout','Check-out (HH:MM)'],['rules','House rules']];
async function rpc<T>(name:string,args:Record<string,unknown>={}):Promise<T>{const{data,error}=await supabase.rpc(name,args);if(error)throw new Error('Stayz records could not be updated. Refresh and check your access.');return data as T}
export function StayzOperations({module}:{module:string}){
 const{c}=useTheme();const[data,setData]=useState<Operations|null>(null),[tickets,setTickets]=useState<Ticket[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[days,setDays]=useState('30'),[query,setQuery]=useState(''),[appliedQuery,setAppliedQuery]=useState(''),[selected,setSelected]=useState(''),[values,setValues]=useState<Record<string,string>>({}),[reply,setReply]=useState(''),[ticket,setTicket]=useState(''),[propertyMore,setPropertyMore]=useState(false),[ticketMore,setTicketMore]=useState(false);
 const request=useRef(0),mutation=useRef(false);
 const edit=canServerPermission('ecosystem','edit');
 const load=useCallback(async(after?:string,cursor?:string)=>{
  const version=++request.current;setLoading(true);setError('');
  try{
   if(module==='Support'){
    const next=await rpc<Ticket[]>('stayz_admin_support_page',{p_before:after??null,p_cursor:cursor??null});
    if(version!==request.current)return;
    const page=next.slice(0,50);setTicketMore(next.length>50);
    setTickets(previous=>after?[...new Map([...previous,...page].map(row=>[row.id,row])).values()]:page);
   }else{
    const next=await rpc<Operations>('stayz_admin_operations',{p_days:Number(days),p_query:appliedQuery,p_before:after??null});
    if(version!==request.current)return;
    const page=next.properties.slice(0,50);setPropertyMore(next.properties.length>50);
    setData(previous=>after&&previous?{...next,properties:[...new Map([...previous.properties,...page].map(row=>[row.id,row])).values()]}:{...next,properties:page});
   }
  }catch{if(version===request.current)setError('Stayz records could not load. Check access and try again.')}
  finally{if(version===request.current)setLoading(false)}
 },[module,days,appliedQuery]);
 useEffect(()=>{setSelected('');setValues({});setData(null);setTickets([]);setPropertyMore(false);setTicketMore(false);void load();return()=>{request.current++;}},[load]);
 const choose=(p:Property)=>{setSelected(p.id);const fields={guests:2,bedrooms:1,baths:1,minNights:1,maxNights:366,cleaning:0,hourlyExtensionPrice:0,nightExtensionPrice:0,checkin:'15:00',checkout:'11:00',rules:'',...p.details,price:p.overnight_price,hourlyPrice:p.hourly_price,dayPrice:p.day_price,extendedPrice:p.extended_price,taxPercent:p.tax_percent};setValues(Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,key==='blocked'&&Array.isArray(value)?value.join('\n'):value==null?'':String(value)])))};
 const save=async()=>{const property=data?.properties.find(p=>p.id===selected);if(!property||mutation.current||!edit)return;mutation.current=true;setBusy(true);setError('');try{
  const keys=module==='Availability'?['blocked']:(module==='Units and rooms'?inventory:pricing).map(([key])=>key);
  const patch:Record<string,unknown>={};for(const key of keys.filter(key=>!Array.isArray(property.details.roomTypes)||!property.details.roomTypes.length||!['price','hourlyPrice','dayPrice','extendedPrice','guests'].includes(key))){const value=values[key]??'';if(key==='blocked')patch[key]=value.split(/[\s,]+/).filter(Boolean);else if(['checkin','checkout','rules'].includes(key))patch[key]=value;else{if(!value.trim()){if(['maxNights'].includes(key)){patch[key]=366;continue}throw new Error('Missing value')}const parsed=Number(value);if(!Number.isFinite(parsed))throw new Error('Invalid number');patch[key]=parsed}}
  await rpc('stayz_admin_update_property',{p_id:property.id,p_version:property.updated_at,p_patch:patch});setSelected('');await load();
 }catch{setError('Changes could not save. Check all fields, permissions and existing bookings, then refresh.')}finally{mutation.current=false;setBusy(false)}};
 const sendReply=async(resolve:boolean)=>{if(mutation.current||!edit)return;mutation.current=true;setBusy(true);try{await rpc('stayz_admin_support_reply',{p_id:ticket,p_reply:reply,p_resolve:resolve});setTicket('');setReply('');await load()}catch{setError('Reply could not save. Check access and try again.')}finally{mutation.current=false;setBusy(false)}};
 const input=(key:string,label:string,multiline=false)=><View key={key} style={{gap:5,marginBottom:10}}><Txt>{label}</Txt><TextInput accessibilityLabel={label} value={values[key]??''} onChangeText={value=>setValues(previous=>({...previous,[key]:value}))} multiline={multiline} editable={edit&&!busy} style={{color:c.ink,borderColor:c.bd,borderWidth:1,borderRadius:8,padding:10,minHeight:multiline?100:44}}/></View>;
 return <View style={{gap:12}}>
  {error?<Card><Txt color={c.or}>{error}</Txt><OutlineBtn onPress={()=>void load()}>Retry</OutlineBtn></Card>:null}
  {loading&&!data&&!tickets.length?<View accessibilityLabel="Loading Stayz records" style={{gap:12}}>{[0,1,2].map(i=><View key={i} style={{height:80,borderRadius:12,backgroundColor:c.inset}}/>)}</View>:null}
  {module==='Support'?<Section title="Guest support">{!loading&&!tickets.length?<Txt mut>No support requests.</Txt>:tickets.map(t=><Card key={t.id}><Txt weight={600}>{t.kind} · {t.status} · {new Date(t.created_at).toLocaleString()}</Txt><Txt>{t.body}</Txt>{t.booking_id?<Txt mut>Booking: {t.booking_id}</Txt>:null}{t.reply?<Txt>Reply: {t.reply}</Txt>:null}{edit?<OutlineBtn disabled={busy} onPress={()=>{setTicket(t.id);setReply(t.reply??'')}}>Reply</OutlineBtn>:null}{ticket===t.id?<><TextInput accessibilityLabel="Support reply" editable={!busy} multiline maxLength={2000} value={reply} onChangeText={setReply} style={{color:c.ink,borderColor:c.bd,borderWidth:1,padding:12,minHeight:100}}/><OutlineBtn disabled={busy||!reply.trim()} onPress={()=>void sendReply(false)}>{t.status==='resolved'?'Reply and reopen':'Send reply'}</OutlineBtn><OutlineBtn disabled={busy||!reply.trim()} onPress={()=>void sendReply(true)}>Reply and resolve</OutlineBtn></>:null}</Card>)}{ticketMore&&tickets.length>0?<OutlineBtn disabled={loading} onPress={()=>void load(tickets[tickets.length-1].created_at,tickets[tickets.length-1].id)}>Load more</OutlineBtn>:null}</Section>:null}
  {data&&module==='Analytics'?<Section title="Booking activity"><SelectMenu label="Period" options={['7','30','90','366']} value={days} onChange={setDays}/><Card><Txt>{data.analytics.bookings} bookings created</Txt><Txt>Gross booked USD {Number(data.analytics.gross).toFixed(2)}</Txt><Txt>Refunds issued USD {Number(data.analytics.refunds).toFixed(2)}</Txt><Txt>{data.analytics.completed} stays completed</Txt>{Object.entries(data.analytics.statusCounts).map(([status,count])=><Txt key={status}>{status}: {count}</Txt>)}</Card></Section>:null}
  {data&&module==='Settings'?<><StayzMaintenanceAlerts/><Card><Txt>Currency: USD</Txt><Txt>Platform fee: 9%</Txt><Txt>Inventory: room types and quantities; exclusive listings for whole properties</Txt><Txt>Free cancellation: 48 hours before arrival</Txt><Txt>Late cancellation refund: 0%</Txt></Card><Section title="Operations history">{!data.audit.length?<Txt mut>No admin changes yet.</Txt>:data.audit.map(a=><Card key={a.id}><Txt>{a.action}</Txt><Txt mut>{new Date(a.created_at).toLocaleString()}{a.record_id?' · '+a.record_id:''}</Txt></Card>)}</Section></>:null}
  {data&&['Units and rooms','Availability','Pricing and rules'].includes(module)?<Section title={module==='Units and rooms'?'Property and room inventory':module}>
   <View style={{gap:8}}><TextInput editable={!busy} maxLength={100} accessibilityLabel="Find property" placeholder="Find property" placeholderTextColor={c.mut} value={query} onChangeText={setQuery} style={{color:c.ink,borderColor:c.bd,borderWidth:1,padding:10}}/><OutlineBtn disabled={busy||loading} onPress={()=>{setSelected('');setAppliedQuery(query.trim())}}>Search</OutlineBtn></View>
   {!data.properties.length?<Txt mut>No matching properties.</Txt>:data.properties.map(p=><Card key={p.id}><Txt weight={600}>{p.name}</Txt><Txt mut>{p.moderation_status}</Txt><OutlineBtn disabled={busy} onPress={()=>choose(p)}>{selected===p.id?'Selected':'Open settings'}</OutlineBtn>{selected===p.id?<>{module==='Units and rooms'?<StayzRoomEditor listingId={p.id} rpc={rpc} canEdit={edit} color={c.ink} border={c.bd} onSaved={()=>void load()}/>:null}{module==='Availability'?input('blocked','Blocked dates (YYYY-MM-DD, one per line)',true):(module==='Units and rooms'?inventory:pricing).filter(([key])=>!Array.isArray(p.details.roomTypes)||!p.details.roomTypes.length||!['price','hourlyPrice','dayPrice','extendedPrice','guests'].includes(key)).map(([key,label])=>input(key,label,key==='rules'))}{edit?<OutlineBtn disabled={busy} onPress={()=>void save()}>{busy?'Saving…':'Save changes'}</OutlineBtn>:null}</>:null}</Card>)}
   {propertyMore&&data.properties.length>0?<OutlineBtn disabled={loading||busy} onPress={()=>void load(data.properties[data.properties.length-1].id)}>Load more</OutlineBtn>:null}
  </Section>:null}
 </View>;
}
