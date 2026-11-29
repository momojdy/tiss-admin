import React,{useCallback,useEffect,useRef,useState} from 'react';
import {TextInput,View} from 'react-native';
import {supabase} from '../../lib/supabase';
import {useTheme} from '../../theme/ThemeContext';
import {Card} from '../../ui/Card';
import {OutlineBtn} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';
import {canServerPermission} from '../../state/access';
type Promo={id:string;code:string;percent:number;starts_at:string;ends_at:string;max_uses:number;active:boolean;uses:number;listing_id?:string};
const blank={code:'',percent:'',starts:'',ends:'',max:'',listing:''};
export function StayzPromotions(){
 const{c}=useTheme();const[items,setItems]=useState<Promo[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[id,setId]=useState<string|null>(null),[fields,setFields]=useState(blank),[active,setActive]=useState(true);
 const request=useRef(0),mutation=useRef(false);
 const allowed=canServerPermission('ecosystem','edit')&&canServerPermission('finance','edit');
 const load=useCallback(async()=>{const version=++request.current;setLoading(true);setError('');try{const{data,error:failure}=await supabase.rpc('stayz_admin_promotions');if(failure)throw failure;if(version===request.current)setItems(data??[])}catch{if(version===request.current)setError('Promotions could not load. Check your access.')}finally{if(version===request.current)setLoading(false)}},[]);
 useEffect(()=>{void load();return()=>{request.current++;}},[load]);
 const save=async()=>{if(mutation.current||!allowed)return;mutation.current=true;setBusy(true);setError('');try{
 const starts=new Date(fields.starts+'T00:00:00Z'),ends=new Date(fields.ends+'T00:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(fields.starts)||!/^\d{4}-\d{2}-\d{2}$/.test(fields.ends)||!Number.isFinite(starts.getTime())||!Number.isFinite(ends.getTime())||starts.toISOString().slice(0,10)!==fields.starts||ends.toISOString().slice(0,10)!==fields.ends)throw new Error('Invalid dates');
 const existing=items.find(p=>p.id===id);
 const startValue=existing?.starts_at.slice(0,10)===fields.starts?existing.starts_at:starts.toISOString();
 const endValue=existing?.ends_at.slice(0,10)===fields.ends?existing.ends_at:ends.toISOString();
 const{error:failure}=await supabase.rpc('stayz_admin_save_promotion',{p_id:id,p_code:fields.code.trim().toUpperCase(),p_listing:fields.listing.trim()||null,p_percent:Number(fields.percent),p_starts:startValue,p_ends:endValue,p_max:Number(fields.max),p_active:active});if(failure)throw failure;setId(null);setFields(blank);setActive(true);await load();
 }catch{setError('Promotion could not save. Check the code, dates, percent, redemption limit and access.')}finally{mutation.current=false;setBusy(false)}};
 return <View style={{gap:12}}>{error?<Card><Txt color={c.or}>{error}</Txt><OutlineBtn onPress={()=>void load()}>Retry</OutlineBtn></Card>:null}{loading?<View accessibilityLabel="Loading promotions" style={{height:100,borderRadius:12,backgroundColor:c.inset}}/>:!items.length?<Txt mut>No Stayz promotions.</Txt>:items.map(p=><Card key={p.id}><Txt weight={600}>{p.code} · {p.percent}%</Txt><Txt>{p.active?'Active':'Disabled'} · {p.uses}/{p.max_uses} uses</Txt><Txt mut>{p.starts_at.slice(0,10)} → {p.ends_at.slice(0,10)} UTC</Txt>{allowed?<OutlineBtn disabled={busy||loading} onPress={()=>{setId(p.id);setActive(p.active);setFields({code:p.code,percent:String(p.percent),starts:p.starts_at.slice(0,10),ends:p.ends_at.slice(0,10),max:String(p.max_uses),listing:p.listing_id??''})}}>Edit</OutlineBtn>:null}</Card>)}
 {allowed?<Card><Txt weight={600}>{id?'Edit promotion':'New promotion'}</Txt>{([['code','Code (letters and numbers)'],['percent','Stay discount (%)'],['starts','Start date (YYYY-MM-DD, UTC)'],['ends','End date, exclusive (YYYY-MM-DD, UTC)'],['max','Maximum bookings'],['listing','Property reference (blank for all)']] as const).map(([key,label])=><View key={key} style={{gap:5,marginBottom:10}}><Txt>{label}</Txt><TextInput accessibilityLabel={label} value={fields[key]} editable={!busy} onChangeText={value=>setFields(previous=>({...previous,[key]:value}))} style={{color:c.ink,borderColor:c.bd,borderWidth:1,padding:10,borderRadius:8}}/></View>)}<OutlineBtn disabled={busy} onPress={()=>setActive(!active)}>{active?'Active':'Disabled'}</OutlineBtn><OutlineBtn disabled={busy} onPress={()=>void save()}>{busy?'Saving…':'Save promotion'}</OutlineBtn>{id?<OutlineBtn disabled={busy||loading} onPress={()=>{setId(null);setFields(blank)}}>Cancel edit</OutlineBtn>:null}</Card>:null}
 </View>;
}
