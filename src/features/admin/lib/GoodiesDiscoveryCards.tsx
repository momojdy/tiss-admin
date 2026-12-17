import React,{useState} from 'react';
import {Image,Pressable,Text,View} from 'react-native';
import {goodiesPrice} from './homeGoodiesDiscovery';
import type {ListingEntry} from './homeListingContract';
const ink='rgba(0,0,0,0.87)';
function GoodiesCard({entry,copy,onOpen,disabled,dark=false}:{entry:ListingEntry;dark?:boolean;copy:Record<string,string>;onOpen?:()=>void;disabled?:boolean}){
 const l=entry.listing,m=l.media[0],price=goodiesPrice(entry),[failed,setFailed]=useState<string|undefined>();
 const uri=m?.thumbnailUrl?m.thumbnailUrl+(m.thumbnailUrl.includes('?')?'&':'?')+'wantiss_v='+encodeURIComponent(m.version):undefined,mediaKey=uri&&m?uri+'|'+m.version:undefined;
 return <Pressable testID={'home-goodies-'+l.ref.kind+'-'+l.ref.sourceId} accessibilityRole="button" accessibilityLabel={[copy.cat_goodies,l.title,l.ref.kind==='product'?l.merchant?.displayName:undefined,price,l.availability==='scheduleRequired'?copy.home_discovery_schedule:undefined].filter(Boolean).join(', ')} accessibilityState={{disabled:!!disabled||!onOpen}} disabled={disabled||!onOpen} onPress={onOpen} style={{borderWidth:0.5,borderColor:dark?'#3C3341':'#E4DDE1',borderRadius:12,overflow:'hidden',backgroundColor:dark?'#221C27':'#fff',marginBottom:12}}>
  {m&&uri&&mediaKey!==failed?<Image accessibilityIgnoresInvertColors source={{uri}} resizeMode="contain" onError={()=>setFailed(mediaKey)} style={{width:'100%',aspectRatio:m.width/m.height,backgroundColor:dark?'#221C27':'#fff'}}/>:null}
  <View style={{padding:10,gap:5}}>
   <Text style={{fontSize:10,color:dark?'#F485D2':'#80556F',fontWeight:'600'}}>{copy.cat_goodies}</Text>
   <Text style={{fontSize:14,color:dark?'#F5EFF6':ink,fontWeight:'600'}}>{l.title}</Text>
   {l.ref.kind==='product'&&l.merchant?<Text style={{fontSize:11,color:dark?'#B7ABB9':'#565057'}}>{l.merchant.displayName}</Text>:null}
   {price!==null?<Text style={{fontSize:15,color:dark?'#F5EFF6':ink,fontWeight:'600'}}>{price}</Text>:null}
   {l.availability==='scheduleRequired'?<Text style={{fontSize:11,color:dark?'#F485D2':'#80556F'}}>{copy.home_discovery_schedule}</Text>:null}
  </View>
 </Pressable>;
}
export function GoodiesDiscoveryCards({entries,copy,onOpen,onMore,onRefresh,busy,dark=false}:{dark?:boolean;entries:readonly ListingEntry[];copy:Record<string,string>;onOpen?:(entry:ListingEntry)=>void;onMore?:()=>void;onRefresh?:()=>void;busy?:boolean}){
 return <View style={{paddingHorizontal:8}}>
  {entries.length?<View style={{flexDirection:'row',gap:12}}>{[0,1].map(col=><View key={col} style={{flex:1,minWidth:0}}>{entries.filter((_,i)=>i%2===col).map(entry=><GoodiesCard key={entry.entryId} entry={entry} copy={copy} disabled={busy} dark={dark} onOpen={onOpen?()=>onOpen(entry):undefined}/>)}</View>)}</View>:null}
  {onMore?<Pressable accessibilityRole="button" disabled={busy} accessibilityState={{disabled:!!busy}} onPress={onMore} style={{padding:12,alignItems:'center',minHeight:44}}><Text style={{color:dark?'#F485D2':'#BF008E',fontWeight:'600'}}>{copy.home_discovery_more}</Text></Pressable>:null}
  {onRefresh?<Pressable accessibilityRole="button" disabled={busy} accessibilityState={{disabled:!!busy}} onPress={onRefresh} style={{padding:12,alignItems:'center',minHeight:44}}><Text style={{color:dark?'#F485D2':'#BF008E',fontWeight:'600'}}>{copy.home_discovery_refresh}</Text></Pressable>:null}
 </View>;
}
