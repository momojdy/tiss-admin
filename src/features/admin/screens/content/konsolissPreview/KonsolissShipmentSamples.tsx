import React,{useState} from 'react';
import {FlatList,Pressable,Text,View} from 'react-native';
import Svg,{Path} from 'react-native-svg';

// Temporary UI-only fixtures. No Supabase insert, mutation, or tracking-number impersonation.
// Keep this file easy to remove once the real shipment visual design is approved.
export const SAMPLE_SHIPMENT_COUNT=20;
type Status='Preparing'|'Warehouse received'|'Consolidating'|'Container filled'|'Departed'|'In transit'|'Arrived'|'Customs review'|'Ready for pickup'|'Delivered';
const phases:Status[]=['Preparing','Warehouse received','Consolidating','Container filled','Departed','In transit','Arrived','Customs review','Ready for pickup','Delivered'];
const places=['Port-au-Prince, Haiti','Cap-Haïtien, Haiti','Santo Domingo, DR','Miami, USA','Les Cayes, Haiti'];
const samples=Array.from({length:SAMPLE_SHIPMENT_COUNT},(_,i)=>({
  id:i+1,
  reference:'SAMPLE-2026-'+String(i+1).padStart(3,'0'),
  container:'DEMO-'+String(4600+Math.floor(i/2)),
  status:phases[(i*7)%phases.length],
  destination:places[i%places.length],
  cbm:(0.08+(i%8)*0.125).toFixed(3),
  pieces:1+i%6,
  placed:new Date(Date.UTC(2026,11,27)-(i*3)*86400000).toISOString(),
  type:i%5===0?'Full container':'Shared container',
  transport:i%3===0?'Sea freight · Pickup':'Sea freight · Delivery'
}));
const milestones=['Booking confirmed','Goods registered','Warehouse received','Container assigned','Container departed','Arrived at destination','Ready for collection'];
const dateText=(iso:string)=>new Date(iso).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});

export default function KonsolissShipmentSamples({dark=false,onShowLive}:{dark?:boolean;onShowLive?:()=>void}){
 const [open,setOpen]=useState<number|null>(1);
 const [visibleCount,setVisibleCount]=useState(10);
 const visibleSamples=samples.slice(0,visibleCount);
 const ink=dark?'#FFF5DB':'#2B1210',muted=dark?'#BDB08C':'#80665A',edge=dark?'rgba(255,251,212,.14)':'rgba(169,14,2,.13)';
 const surface=dark?'#2B201D':'#FFF8DF',accent=dark?'#FF7969':'#A90E02';
 const statusColor=(value:Status)=>value==='Delivered'||value==='Ready for pickup'?'#32875A':value==='Departed'||value==='In transit'?'#4F87B8':value==='Preparing'||value==='Warehouse received'?'#A77C28':value==='Customs review'?'#AE6A42':accent;
 return <View style={{flex:1,minHeight:240}}>
  <View style={{paddingHorizontal:14,paddingBottom:9,gap:7}}>
   <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8}}>
    <View style={{backgroundColor:dark?'#614039':'#F8DAD0',paddingHorizontal:9,paddingVertical:4,borderRadius:7}}>
     <Text style={{fontSize:10,color:accent,fontWeight:'700',letterSpacing:.5}}>SAMPLE DATA · 20 SHIPMENTS</Text>
    </View>
    {onShowLive?<Pressable accessibilityRole="button" accessibilityLabel="View my real shipments" onPress={onShowLive} style={{padding:6}}><Text style={{fontSize:11,fontWeight:'600',color:accent}}>View my real shipments ›</Text></Pressable>:null}
   </View>
   <Text style={{fontSize:11,lineHeight:16,color:muted}}>Temporary visual examples only. These bookings, containers, dates and statuses are fictional and are not saved to your account.</Text>
  </View>
  <FlatList style={{flex:1,minHeight:0}} data={visibleSamples} keyExtractor={item=>item.reference} showsVerticalScrollIndicator contentContainerStyle={{paddingHorizontal:12,paddingBottom:22,gap:9}} initialNumToRender={7} windowSize={7} onEndReachedThreshold={0.4} onEndReached={()=>setVisibleCount(v=>Math.min(SAMPLE_SHIPMENT_COUNT,v+10))} ListFooterComponent={visibleCount<SAMPLE_SHIPMENT_COUNT?<Text style={{color:muted,fontSize:11,textAlign:'center',padding:10}}>Loading more samples…</Text>:<Text style={{color:muted,fontSize:11,textAlign:'center',padding:10}}>All 20 temporary sample shipments shown · real history loads more as you scroll.</Text>} renderItem={({item,index:i})=>{
    const expanded=open===item.id,clr=statusColor(item.status);
    return <View key={item.reference} style={{backgroundColor:surface,borderWidth:1,borderColor:edge,borderRadius:15,overflow:'hidden'}}>
     <Pressable accessibilityRole="button" accessibilityLabel={'Open sample shipment '+item.id} accessibilityState={{expanded}} onPress={()=>setOpen(expanded?null:item.id)} style={{padding:13,gap:8}}>
      <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
       <View style={{flex:1,gap:3}}><Text style={{fontSize:13.5,fontWeight:'700',color:ink}}>Shipment {String(item.id).padStart(2,'0')}</Text><Text style={{fontSize:10.5,color:muted}}>{item.reference} · {dateText(item.placed)}</Text></View>
       <View style={{backgroundColor:clr+'1F',borderRadius:7,paddingVertical:5,paddingHorizontal:8}}><Text style={{fontSize:10,color:clr,fontWeight:'600'}}>{item.status}</Text></View>
       <Svg width={14} height={14} viewBox="0 0 24 24" fill="none"><Path d={expanded?'M6 15l6-6 6 6':'M9 6l6 6-6 6'} stroke={muted} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"/></Svg>
      </View>
      <View style={{flexDirection:'row',justifyContent:'space-between',gap:8}}>
       <View style={{flex:1}}><Text style={{fontSize:11.5,fontWeight:'600',color:ink}}>{item.destination}</Text><Text style={{fontSize:10.5,color:muted,marginTop:3}}>{item.type}</Text></View>
       <View style={{alignItems:'flex-end'}}><Text style={{fontSize:12,fontWeight:'700',color:ink}}>{item.cbm} CBM</Text><Text style={{fontSize:10.5,color:muted,marginTop:3}}>{item.pieces} package{item.pieces>1?'s':''}</Text></View>
      </View>
      <View style={{flexDirection:'row',alignItems:'center',gap:5}}>
       <View style={{width:5,height:5,borderRadius:3,backgroundColor:accent}}/>
       <Text style={{fontSize:10.5,color:muted}}>Container {item.container} · {item.transport}</Text>
      </View>
     </Pressable>
     {expanded?<View style={{paddingHorizontal:13,paddingTop:10,paddingBottom:14,borderTopWidth:.5,borderTopColor:edge,gap:9}}>
      <Text style={{fontSize:12,fontWeight:'700',color:ink}}>Shipment details · SAMPLE</Text>
      <View style={{flexDirection:'row',justifyContent:'space-between'}}><Text style={{color:muted,fontSize:11}}>Container number</Text><Text style={{color:ink,fontSize:11,fontWeight:'600'}}>{item.container}</Text></View>
      <View style={{flexDirection:'row',justifyContent:'space-between'}}><Text style={{color:muted,fontSize:11}}>Total volume</Text><Text style={{color:ink,fontSize:11,fontWeight:'600'}}>{item.cbm} CBM</Text></View>
      <View style={{flexDirection:'row',justifyContent:'space-between'}}><Text style={{color:muted,fontSize:11}}>Destination</Text><Text style={{color:ink,fontSize:11,fontWeight:'600'}}>{item.destination}</Text></View>
      <Text style={{fontSize:11,fontWeight:'700',color:ink,marginTop:6}}>Progress</Text>
      {milestones.map((phase,p)=><View key={phase} style={{flexDirection:'row',alignItems:'center',gap:8}}>
       <View style={{width:8,height:8,borderRadius:4,borderWidth:1,borderColor:p<=i%7?accent:muted,backgroundColor:p<=i%7?accent:'transparent'}}/>
       <Text style={{fontSize:10.5,color:p<=i%7?ink:muted}}>{phase}</Text>
       <Text style={{fontSize:9,color:muted,marginLeft:'auto'}}>{p<=i%7?'Example':'Pending'}</Text>
      </View>)}
      <Text style={{fontSize:10,color:accent,marginTop:2}}>Preview only · no tracking or payment actions</Text>
     </View>:null}
    </View>;
   }}/>
 </View>;
}
