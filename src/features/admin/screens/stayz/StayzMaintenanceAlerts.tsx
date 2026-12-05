import React,{useCallback,useEffect,useRef,useState} from 'react';
import {View} from 'react-native';
import {supabase} from '../../lib/supabase';
import {useTheme} from '../../theme/ThemeContext';
import {Card,Section} from '../../ui/Card';
import {OutlineBtn} from '../../ui/Controls';
import {Txt} from '../../ui/Txt';

type MaintenanceAlert={booking_id:string;reason:string;updated_at:string};
export function StayzMaintenanceAlerts(){
 const {c}=useTheme();
 const [alerts,setAlerts]=useState<MaintenanceAlert[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const request=useRef(0);
 const load=useCallback(async()=>{
  const version=++request.current;setLoading(true);setError('');
  try{
   const {data,error:failure}=await supabase.rpc('stayz_admin_maintenance_alerts');
   if(failure||!Array.isArray(data))throw new Error();
   if(version===request.current)setAlerts(data as MaintenanceAlert[]);
  }catch{if(version===request.current)setError('Requests needing review could not load. Check access and try again.')}
  finally{if(version===request.current)setLoading(false)}
 },[]);
 useEffect(()=>{void load();return()=>{request.current++;}},[load]);
 return <Section title="Requests needing review">
  {loading?<View accessibilityLabel="Loading request alerts" style={{height:72,borderRadius:12,backgroundColor:c.inset}}/>:error?<Card><Txt color={c.or}>{error}</Txt><OutlineBtn onPress={()=>void load()}>Retry alerts</OutlineBtn></Card>:!alerts.length?<Txt mut>No pending request alerts.</Txt>:alerts.map(alert=><Card key={alert.booking_id}><Txt>{alert.reason}</Txt><Txt mut>Booking: {alert.booking_id}</Txt><Txt mut>Last checked: {new Date(alert.updated_at).toLocaleString()}</Txt></Card>)}
  <OutlineBtn disabled={loading} onPress={()=>void load()}>Refresh alerts</OutlineBtn>
 </Section>;
}
