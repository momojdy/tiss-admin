import React,{useEffect,useState} from 'react';
import {ActivityIndicator,Pressable,Text,View} from 'react-native';
import {supabase} from '../../lib/supabase';
import {parseGoodiesAdminStatus,type GoodiesAdminStatus} from '../../lib/homeGoodiesDiscovery';
import {session,hasServerPermission} from '../../state/access';
export function GoodiesDiscoveryStatus(){
 const owner=session.userId,allowed=hasServerPermission('goodies.ops','view');
 const [attempt,retry]=useState(0),[state,setState]=useState<{owner:typeof owner;attempt:number;data?:GoodiesAdminStatus;error?:boolean}|null>(null);
 const current=state&&state.owner===owner&&state.attempt===attempt?state:null;
 useEffect(()=>{
  if(!owner||!allowed)return;
  const controller=new AbortController();let live=true;
  const fail=()=>{if(live&&session.userId===owner)setState({owner,attempt,error:true});};
  const timer=setTimeout(()=>{controller.abort();fail();},10000);
  void (async()=>{try{const {data,error}=await supabase.rpc('wantiss_goodies_discovery_admin_v1').abortSignal(controller.signal);const parsed=error?null:parseGoodiesAdminStatus(data);if(live&&session.userId===owner&&!controller.signal.aborted)setState({owner,attempt,...(parsed?{data:parsed}:{error:true})});}catch{fail();}finally{clearTimeout(timer);}})();
  return()=>{live=false;clearTimeout(timer);controller.abort();};
 },[owner,allowed,attempt]);
 if(!allowed)return null;
 const d=current?.data;
 return <View style={{backgroundColor:'#fff',borderWidth:1,borderColor:'#E1E6DE',borderRadius:14,padding:14,marginVertical:10,gap:7}}>
  <Text style={{fontSize:15,fontWeight:'700',color:'#1B2619'}}>Homepage discovery</Text>
  <Text style={{fontSize:12,color:'#687365'}}>Read-only source and release status. Existing catalogue moderation controls remain authoritative.</Text>
  {!current?<ActivityIndicator/>:current.error?<Text style={{color:'#8D3932'}}>Discovery status could not be loaded.</Text>:d?<><Text>Enabled adapters: {d.enabledAdapters}/2</Text><Text>Queued references: {d.queuedRefs}</Text><Text>Indexed candidates: {d.candidates}</Text><Text>Verified media records: {d.verifiedMedia}</Text>{d.markets.map(m=><Text key={m.marketId} style={{fontSize:12,color:'#344531'}}>{m.countryCode} · {m.allowed?'Policy allows discovery':m.reason}</Text>)}<Text style={{fontSize:11,color:'#687365'}}>Policy eligibility alone is not publication or customer admission.</Text></>:null}
  <Pressable accessibilityRole="button" onPress={()=>retry(n=>n+1)} style={{padding:10,alignItems:'center',borderRadius:10,backgroundColor:'#E9EEE6'}}><Text style={{fontWeight:'600',color:'#344531'}}>Refresh discovery status</Text></Pressable>
 </View>;
}
