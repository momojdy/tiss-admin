import {StayzMaintenanceAlerts} from './StayzMaintenanceAlerts';
import {StayzProperties} from './StayzProperties';
import {StayzPromotions} from './StayzPromotions';
import {StayzOperations} from './StayzOperations';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Alert,Image,Pressable,Text,View} from 'react-native';
import {supabase} from '../../lib/supabase';
import {useTheme} from '../../theme/ThemeContext';
import {useNav} from '../../shell/Nav';
import {Card,Section} from '../../ui/Card';
import {Heading} from '../../ui/Heading';
import {OutlineBtn,SelectMenu} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';
import {ui} from '../../state/db';
import {canServerPermission} from '../../state/access';

type Adjustment={status?:string;start?:string;end?:string;diff?:number;price?:number;units?:number;unit?:string};
type Booking={id:string;title:string;start_at:string;end_at:string;status:string;mode:string;guests:number;total:number;currency:string;special?:string;special_status?:string;created_at:string;refund?:{amount:number};change?:Adjustment;extension?:Adjustment};
type Property={id:string;name:string;location:string;published:boolean;currency:string;overnight_price:number;moderation_status:string;latitude:number|null;longitude:number|null;photos:string[]};
type Dashboard={stats:{properties:number;bookings:number;pending:number};properties:Property[];bookings:Booking[]};
const modules=['Overview','Properties','Property approvals','Units and rooms','Availability','Bookings','Pricing and rules','Promotions','Support','Analytics','Settings'];
export function StayzAdminScreen(){
 const {c}=useTheme(),{go}=useNav();
 const [module,setModule]=useState(modules.includes(String(ui.wmod))?String(ui.wmod):'Overview'),[data,setData]=useState<Dashboard|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[expanded,setExpanded]=useState(''),[more,setMore]=useState(false),[busy,setBusy]=useState(''),[refreshToken,setRefreshToken]=useState(0);
 const request=useRef(0),mutation=useRef(false),activeModule=useRef(module);
 activeModule.current=module;
 const connected=['Overview','Properties','Property approvals','Bookings'].includes(module);
 const load=useCallback(async(before?:Pick<Booking,'created_at'|'id'>)=>{
  const version=++request.current;const bookingsPage=activeModule.current==='Bookings';
  const cursor=bookingsPage?before:undefined;setLoading(true);setError('');
  try{
   const [dashboard,page]=await Promise.all([
    cursor?Promise.resolve(null):supabase.rpc('stayz_admin_dashboard',{p_before:null}),
    bookingsPage?supabase.rpc('stayz_admin_booking_page',{p_before:cursor?.created_at??null,p_cursor:cursor?.id??null}):Promise.resolve(null),
   ]);
   if(dashboard?.error||page?.error)throw new Error();
   if(version!==request.current)return;
   if(bookingsPage){
    if(!Array.isArray(page?.data))throw new Error();
    const rows=page.data as Booking[];const visible=rows.slice(0,50);setMore(rows.length>50);
    setData(previous=>{
     const base=(dashboard?.data as Dashboard|null)??previous;if(!base)return previous;
     return {...base,bookings:cursor&&previous?[...new Map([...previous.bookings,...visible].map(row=>[row.id,row])).values()]:visible};
    });
   }else{
    if(!dashboard?.data)throw new Error();setData(dashboard.data as Dashboard);setMore(false);
   }
  }catch{if(version===request.current)setError('Stayz records could not load. Check your access and try again.')}
  finally{if(version===request.current)setLoading(false)}
 },[]);
 useEffect(()=>{if(connected)void load();return()=>{request.current++;}},[load,module,connected]);
 const decide=async(id:string,publish:boolean)=>{if(mutation.current)return;mutation.current=true;setBusy(id);try{const{error:failure}=await supabase.rpc('stayz_admin_property_decision',{p_id:id,p_publish:publish});if(failure)throw failure;await load()}catch{setError('Property decision could not be saved. Check the property and your permissions.')}finally{mutation.current=false;setBusy('')}};
 const refresh=()=>{setRefreshToken(value=>value+1);if(connected)void load();};
 return <View>
   <View style={{flexDirection:'row',gap:8,marginBottom:12}}><OutlineBtn onPress={()=>go('ecosystem')}>Back</OutlineBtn><OutlineBtn disabled={loading&&connected||!!busy} onPress={refresh}>Refresh</OutlineBtn></View>
   <Heading title={'Stayz\n'+module}/>
   <SelectMenu label="Stayz section" options={modules} value={module} onChange={value=>{ui.wmod=value;setModule(value)}}/>
   {error&&connected?<Card><Txt color={c.or}>{error}</Txt><OutlineBtn onPress={()=>void load()}>Try again</OutlineBtn></Card>:null}
   {connected&&loading&&!data?<View accessibilityLabel="Loading Stayz records" style={{gap:12,marginTop:12}}>{[0,1,2].map(key=><View key={key} style={{height:88,borderRadius:12,backgroundColor:c.inset}}/>)}</View>:null}
   {!connected&&module!=='Promotions'?<StayzOperations key={module+refreshToken} module={module}/>:null}
   {!connected&&module==='Promotions'?<StayzPromotions key={refreshToken}/>:null}
   {['Properties','Property approvals'].includes(module)?<StayzProperties key={module+refreshToken} review={module==='Property approvals'}/>:null}
   {module==='Overview'?<StayzMaintenanceAlerts key={refreshToken}/>:null}
   {data&&connected?<>
     {module==='Overview'?<Section title="Activity"><Txt>{data.stats.properties} properties · {data.stats.bookings} bookings · {data.stats.pending} pending</Txt></Section>:null}
     {module==='Overview'?<Section title="Properties">
       {!data.properties.length?<Txt mut>No Stayz properties in this view.</Txt>:data.properties.slice(0,5).map(p=><Card key={p.id}><Txt weight={600}>{p.name}</Txt><Txt mut>{p.location}</Txt><Txt>{p.moderation_status} · {p.currency} {Number(p.overnight_price).toFixed(2)}</Txt><Txt mut>Coordinates: {p.latitude??'Missing'}, {p.longitude??'Missing'}</Txt><View style={{flexDirection:'row',flexWrap:'wrap',gap:6,marginVertical:8}}>{(p.photos??[]).map((uri,index)=><Image key={index} source={{uri}} style={{width:90,height:90,borderRadius:8}}/>)}</View>{p.moderation_status==='in_review'&&canServerPermission('ecosystem','edit')&&canServerPermission('content.publish','manage')?<View style={{flexDirection:'row',gap:8}}><OutlineBtn disabled={!!busy} onPress={()=>Alert.alert('Approve this property?','Confirm the location, photos and property details have been reviewed.',[{text:'Keep in review',style:'cancel'},{text:'Approve',onPress:()=>void decide(p.id,true)}])}>{busy===p.id?'Saving…':'Approve'}</OutlineBtn><OutlineBtn disabled={!!busy} onPress={()=>void decide(p.id,false)}>Reject</OutlineBtn></View>:null}</Card>)}
     </Section>:null}
     {['Overview','Bookings'].includes(module)?<Section title="Bookings">
       {!data.bookings.length?<Txt mut>No Stayz bookings.</Txt>:data.bookings.map(b=><Pressable key={b.id} accessibilityRole="button" accessibilityLabel={'Open booking '+b.title} onPress={()=>setExpanded(expanded===b.id?'':b.id)}><Card>
         <Txt weight={600}>{b.title}</Txt><Txt>{b.status} · {b.currency} {Number(b.total).toFixed(2)}</Txt><Txt mut>{new Date(b.start_at).toLocaleString()} → {new Date(b.end_at).toLocaleString()}</Txt>
         {expanded===b.id?<View style={{gap:6,marginTop:8}}><Txt>{b.guests} guests · {b.mode}</Txt>{b.special?<><Txt weight={600}>Special request</Txt><Text style={{color:c.ink}}>{b.special}</Text><Txt mut>{b.special_status??'pending'} · Subject to availability</Txt></>:null}{b.change?<><Txt weight={600}>Date change · {b.change.status}</Txt><Txt>{b.change.start?new Date(b.change.start).toLocaleString():''} → {b.change.end?new Date(b.change.end).toLocaleString():''}</Txt><Txt>Quoted difference: USD {Number(b.change.diff??0).toFixed(2)}</Txt></>:null}{b.extension?<><Txt weight={600}>Extension · {b.extension.status}</Txt><Txt>{b.extension.units} {b.extension.unit} · USD {Number(b.extension.price??0).toFixed(2)}</Txt></>:null}{b.refund?<Txt>Refunded USD {Number(b.refund.amount).toFixed(2)}</Txt>:null}<Txt mut>Reference: {b.id}</Txt></View>:null}
       </Card></Pressable>)}
       {more?<OutlineBtn disabled={loading||!!busy} onPress={()=>void load(data.bookings[data.bookings.length-1])}>{loading?'Loading…':'Load more'}</OutlineBtn>:null}
     </Section>:null}
   </>:null}
 </View>;
}
