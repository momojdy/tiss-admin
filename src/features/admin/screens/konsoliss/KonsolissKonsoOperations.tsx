import React,{useCallback,useEffect,useRef,useState} from 'react';
import {TextInput,View} from 'react-native';
import {supabase} from '../../lib/supabase';
import {session} from '../../state/access';
import {useDb} from '../../state/db';
import {Card,Section} from '../../ui/Card';
import {OutlineBtn} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';

type Container={id:string;number:string;status:string;route:string|null;service_verified:boolean;requests_enabled:boolean;capacity_cbm:number;allocated_cbm:number|null;loaded_cbm:number|null;fill_deadline_at:string|null;cutoff_at:string|null;departure_at:string|null;enquiries_published:boolean;revision:number};
const authorized=(staff:string)=>session.userId===staff&&session.role==='super_admin'&&session.status==='active';
const field={borderWidth:.5,borderColor:'#D5C8A5',backgroundColor:'#FFF9DF',borderRadius:8,padding:9,color:'#2B1210',fontSize:12,marginVertical:5} as const;
const volume=(n:number|null)=>n===null?'Not verified':n.toLocaleString(undefined,{maximumFractionDigits:3})+' CBM';
const utc=(s:string|null)=>s?new Date(s).toISOString().slice(0,16).replace('T',' '):'';
function parseUtc(s:string):string|null|undefined{
 const v=s.trim();if(!v)return null;
 if(!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(v))return undefined;
 const d=new Date(v.replace(' ','T')+':00Z');
 return Number.isFinite(d.valueOf())&&utc(d.toISOString())===v?d.toISOString():undefined;
}
export function KonsolissKonsoOperations(){
 useDb();const staff=session.userId;
 return staff&&authorized(staff)?<Operations key={staff} staff={staff}/>:null;
}
function Operations({staff}:{staff:string}){
 const active=useRef(true),seq=useRef(0),lock=useRef(false);
 const [rows,setRows]=useState<Container[]>([]),[chosen,setChosen]=useState<Container|null>(null);
 const [fill,setFill]=useState(''),[cutoff,setCutoff]=useState(''),[departure,setDeparture]=useState(''),[publish,setPublish]=useState(false),[reason,setReason]=useState('');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[confirm,setConfirm]=useState(false);
 const canRead=()=>active.current&&authorized(staff);
 const refresh=useCallback(async()=>{
  const n=++seq.current;setLoading(true);
  try{
   const {data,error:e}=await supabase.rpc('konsoliss_admin_konso_list');
   if(!active.current||!authorized(staff)||n!==seq.current)return;
   if(e||!Array.isArray(data))throw Error('Unavailable');
   setRows(data as Container[]);
  }catch{if(active.current&&authorized(staff)&&n===seq.current){setRows([]);setChosen(null);setError('Could not read Konso containers. Reconnect and refresh.');}}
  finally{if(active.current&&authorized(staff)&&n===seq.current)setLoading(false);}
 },[staff]);
 useEffect(()=>{active.current=true;void refresh();return()=>{active.current=false;seq.current++;};},[refresh]);
 const choose=(r:Container)=>{setChosen(r);setFill(utc(r.fill_deadline_at));setCutoff(utc(r.cutoff_at));setDeparture(utc(r.departure_at));setPublish(r.enquiries_published);setReason('');setConfirm(false);setError('');setNotice('');};
 const validRoute=!!chosen&&chosen.status==='filling'&&chosen.capacity_cbm===68&&chosen.service_verified&&chosen.requests_enabled;
 const save=async()=>{
  if(!chosen||lock.current||!canRead()||!confirm)return;
  const c=parseUtc(cutoff),d=parseUtc(departure),f=parseUtc(fill);
  if(f===undefined||(f&&d&&f>d)||c===undefined||d===undefined||(c&&d&&c>d)||reason.trim().length<5||reason.trim().length>500){setError('Enter valid UTC dates, cutoff and fill deadline no later than departure, and an audit reason (5–500 characters).');return;}
  if(publish&&(!validRoute||!c||!d||!f||Date.parse(f)<=Date.now()||new Date(c).valueOf()<=Date.now())){setError('A verified, enabled route and future cutoff and fill deadline are required to publish availability.');return;}
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   const {data,error:e}=await supabase.rpc('konsoliss_admin_konso_save_schedule',{p_container:chosen.id,p_cutoff:c,p_fill_deadline:f,p_departure:d,p_publish:publish,p_expected_revision:chosen.revision,p_reason:reason.trim()});
   if(!canRead())return;
   if(e||!data){setError(e?.code==='40001'?'Schedule changed by another operator. Refresh and reopen before editing.':'Schedule update rejected. Check route, dates and permissions.');setConfirm(false);return;}
   setChosen(null);setConfirm(false);setReason('');setNotice('Schedule saved and audited. Customer availability is calculated by Supabase.');await refresh();
  }catch{if(canRead())setError('Schedule could not be confirmed. Refresh before retrying.');}
  finally{lock.current=false;if(canRead())setBusy(false);}
 };
 return <Section title="Konso · Schedules and availability">
  <Txt size={11} mut>Manage verified consolidation dates and customer availability. This does not publish prices, reserve space or enable checkout.</Txt>
  <OutlineBtn onPress={()=>{if(!busy){setChosen(null);setError('');void refresh();}}}>Refresh containers</OutlineBtn>
  {error?<Txt size={12}>{error}</Txt>:null}{notice?<Txt size={12}>{notice}</Txt>:null}
  {loading?<Txt size={12} mut>Loading verified container records…</Txt>:null}
  {!loading&&!rows.length?<Txt size={12} mut>No container records available.</Txt>:null}
  {rows.map(r=><Card key={r.id}><View style={{flexDirection:'row',justifyContent:'space-between',gap:8}}><Txt size={13} weight={600}>{r.number}</Txt><Txt size={11} mut>{r.status}</Txt></View><Txt size={11} mut>{r.route||'Route unassigned'} · {r.service_verified?'Verified route':'Route unverified'}</Txt><Txt size={12}>Allocated: {volume(r.allocated_cbm)} · Loaded: {volume(r.loaded_cbm)} · Capacity: {volume(r.capacity_cbm)}</Txt><Txt size={11} mut>Fill deadline: {utc(r.fill_deadline_at)||'Not confirmed'} · Cutoff: {utc(r.cutoff_at)||'Not confirmed'} · Departure: {utc(r.departure_at)||'Not confirmed'} (UTC)</Txt><Txt size={11} mut>{r.enquiries_published?'Availability publication requested — eligibility checked live':'Enquiries not published'}</Txt><OutlineBtn primary={chosen?.id===r.id} onPress={()=>{if(!busy)choose(r);}}>Edit schedule</OutlineBtn></Card>)}
  {chosen?<Card><Txt size={13} weight={600}>{chosen.number}</Txt><Txt size={11} mut>Enter UTC dates as YYYY-MM-DD HH:mm. Leave blank if unconfirmed.</Txt><Txt size={11}>Container fill deadline (UTC)</Txt><TextInput value={fill} onChangeText={v=>{setFill(v);setConfirm(false)}} editable={!busy&&!chosen.enquiries_published} placeholder="YYYY-MM-DD HH:mm" style={field}/><Txt size={11} mut>This date governs missed-fill refund eligibility. It locks once paid space is committed.</Txt><Txt size={11}>Cargo cutoff (UTC)</Txt><TextInput value={cutoff} onChangeText={v=>{setCutoff(v);setConfirm(false);}} editable={!busy} placeholder="YYYY-MM-DD HH:mm" style={field}/><Txt size={11}>Estimated departure (UTC)</Txt><TextInput value={departure} onChangeText={v=>{setDeparture(v);setConfirm(false);}} editable={!busy} placeholder="YYYY-MM-DD HH:mm" style={field}/><OutlineBtn primary={publish} onPress={()=>{if(!busy&&(validRoute||publish)){setPublish(!publish);setConfirm(false);}}}>{publish?'Enquiries: publish requested':'Enquiries: unpublished'}</OutlineBtn>{!validRoute?<Txt size={11} mut>Publication blocked until a verified route is enabled and the container is filling.</Txt>:null}<Txt size={11}>Audit reason</Txt><TextInput value={reason} editable={!busy} maxLength={500} onChangeText={v=>{setReason(v);setConfirm(false);}} placeholder="Why these dates are changing" style={field}/>{confirm?<><Txt size={11}>Confirm schedule and availability visibility. No booking or payment will be made.</Txt><OutlineBtn primary onPress={()=>void save()}>{busy?'Saving…':'Confirm and save'}</OutlineBtn></>:<OutlineBtn primary onPress={()=>setConfirm(true)}>Review schedule</OutlineBtn>}<OutlineBtn onPress={()=>{if(!busy)setChosen(null);}}>Cancel</OutlineBtn></Card>:null}
 </Section>;
}
