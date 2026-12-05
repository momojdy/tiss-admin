import React,{useEffect,useState} from 'react';
import {ActivityIndicator,AppState,Pressable,View} from 'react-native';
import {supabase} from '../../lib/supabase';
import {Txt as Text} from '../../ui/Txt';
import {useTheme} from '../../theme/ThemeContext';
import {parseGoodiesAdminStatus,parseGoodiesPreviewOperations,type GoodiesAdminStatus,type GoodiesPreviewOperations} from '../../lib/homeGoodiesDiscovery';
import {session,hasServerPermission} from '../../state/access';
export function GoodiesDiscoveryStatus(){
 const {c}=useTheme();
 const owner=session.userId,allowed=hasServerPermission('goodies.ops','view');
 const [attempt,retry]=useState(0),[state,setState]=useState<{owner:typeof owner;attempt:number;data?:GoodiesAdminStatus;operations?:GoodiesPreviewOperations;error?:boolean}|null>(null);
 useEffect(()=>{if(!owner||!allowed)return;const timer=setInterval(()=>{if(AppState.currentState==='active')retry(n=>n+1);},30000);return()=>clearInterval(timer);},[owner,allowed]);
 const current=state&&state.owner===owner&&state.attempt===attempt?state:null;
 useEffect(()=>{
  if(!owner||!allowed)return;
  const controller=new AbortController();let live=true;
  const fail=()=>{if(live&&session.userId===owner)setState({owner,attempt,error:true});};
  const timer=setTimeout(()=>{controller.abort();fail();},10000);
  void (async()=>{try{const [status,ops]=await Promise.all([supabase.rpc('wantiss_goodies_discovery_admin_v1').abortSignal(controller.signal),supabase.rpc('wantiss_goodies_preview_operations_v1').abortSignal(controller.signal)]);const parsed=status.error?null:parseGoodiesAdminStatus(status.data),operations=ops.error?null:parseGoodiesPreviewOperations(ops.data);if(live&&session.userId===owner&&!controller.signal.aborted)setState({owner,attempt,...(parsed?{data:parsed}:{error:true}),...(operations?{operations}:{})});}catch{fail();}finally{clearTimeout(timer);}})();
  return()=>{live=false;clearTimeout(timer);controller.abort();};
 },[owner,allowed,attempt]);
 if(!allowed)return null;
 const d=current?.data,operations=current?.operations;
 const freshOperations=operations&&Date.parse(operations.validUntil)>Date.now()?operations:undefined;
 const attention=freshOperations?.state==='attention';
 const healthColor=attention?c.or:freshOperations?.state==='healthy'?c.gr:c.mut;
 return <View testID="goodies-discovery-status" style={{gap:12}}>
  <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12}}>
   <Text size={12} weight={500}>Homepage discovery</Text>
   <Pressable accessibilityRole="button" accessibilityLabel="Refresh discovery status" onPress={()=>retry(n=>n+1)} hitSlop={8} style={{paddingVertical:6,paddingHorizontal:9}}><Text size={10.6}>Refresh</Text></Pressable>
  </View>
  {current&&!current.error?<View style={{flexDirection:'row',alignItems:'center',gap:8,borderLeftWidth:2,borderLeftColor:healthColor,paddingLeft:10,paddingVertical:4}}><View accessible={false} style={{width:6,height:6,borderRadius:3,backgroundColor:healthColor}}/><Text size={11.5} accessibilityRole={attention?'alert':undefined} color={attention?c.or:c.ink} style={{flex:1}}>Pilot worker: {attention?'needs attention':freshOperations?.state??'unavailable'}{attention?' · '+freshOperations.failedRuns+' failed runs · '+freshOperations.staleCandidates+' stale candidates':''}</Text></View>:null}
  {!current?<ActivityIndicator color={c.mut}/>:current.error?<Text size={11.5} color={c.or}>Discovery status could not be loaded.</Text>:d?<>
   <View style={{flexDirection:'row',flexWrap:'wrap',rowGap:8}}>
    {Object.entries({Adapters:d.enabledAdapters+'/2',Queued:d.queuedRefs,Candidates:d.candidates,'Verified photos':d.verifiedMedia}).map(([label,value])=><View key={label} style={{width:'50%',flexDirection:'row',gap:6}}><Text size={10.6} mut>{label}</Text><Text size={10.6}>{value}</Text></View>)}
   </View>
   <View style={{flexDirection:'row',flexWrap:'wrap',columnGap:12,rowGap:5}}>{d.markets.map(m=><Text key={m.marketId} size={10.1} mut>{m.countryCode} · {m.allowed?'Policy eligible':m.reason==='PREVIEW_ONLY'?'Internal preview':m.reason==='RELEASE_NOT_APPROVED'?'Not released':'Unavailable'}</Text>)}</View>
  </>:null}
 </View>;
}
