import React,{useMemo,useState} from 'react';
import {FlatList,Pressable,Text,TextInput,View} from 'react-native';
import Svg,{Path} from 'react-native-svg';

// TEMPORARY VISUAL FIXTURES ONLY. Remove this isolated screen when real Load Items UI is approved.
// No synthetic item is inserted into or treated as a record from Supabase.
const DEMO_ITEMS=Array.from({length:20},(_,i)=>({
 id:'ITEM-'+String(i+1).padStart(3,'0'),
 title:['Electronics accessories','Kitchen goods','Shoes and clothing','Home supplies','Office equipment','Small appliances','Phone accessories','Personal care'][i%8],
 ref:'SAMPLE-PIECE-'+String(i+1).padStart(3,'0'),
 volume:0.025+0.015*(i%9),
 weight:0.45+0.85*(i%7),
 status:(['Received','Verified','Awaiting arrival','Repacked'] as const)[i%4],
 pieces:1+(i%3)
}));
type Palette={bg:string;tx:string;mu:string;ac:string;card:string;bd:string};
export default function KonsolissLoadItemsPreview({t,onClose,onWarehouse}:{t:Palette;onClose:()=>void;onWarehouse?:()=>void}){
 const [query,setQuery]=useState(''),[filter,setFilter]=useState<'All'|'Received'|'Verified'|'Awaiting arrival'>('All');
 const [selected,setSelected]=useState<string[]>([]);
 const shown=useMemo(()=>DEMO_ITEMS.filter(x=>(filter==='All'||filter==='Received'&&x.status==='Repacked'||x.status===filter)&&(!query.trim()||(x.title+' '+x.ref).toLowerCase().includes(query.toLowerCase()))),[filter,query]);
 const volume=DEMO_ITEMS.filter(x=>selected.includes(x.id)).reduce((n,x)=>n+x.volume,0);
 const eligible=(item:typeof DEMO_ITEMS[number])=>item.status==='Received'||item.status==='Verified'||item.status==='Repacked';
 const toggle=(id:string)=>setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
 const line= t.bd,white=t.tx; const small={fontSize:11,color:t.mu} as const;
 return <View style={{flex:1,backgroundColor:t.bg}}>
  <View style={{paddingHorizontal:22,paddingTop:17,paddingBottom:14,flexDirection:'row',alignItems:'center',gap:14,borderBottomWidth:.5,borderBottomColor:line}}>
   <Pressable accessibilityRole="button" accessibilityLabel="Back to Konsoliss" onPress={onClose} hitSlop={12}><Svg width={23} height={23} viewBox="0 0 24 24" fill="none"><Path d="M15 5l-7 7 7 7" stroke={t.tx} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"/></Svg></Pressable>
   <View style={{flex:1}}><Text style={{fontSize:22,fontWeight:'600',color:white}}>Load Items</Text><Text style={{fontSize:11,color:t.mu,marginTop:2}}>Select goods for your reserved container space</Text></View>
  </View>
  <View style={{paddingHorizontal:18,paddingTop:14,paddingBottom:10,gap:10}}>
   <View style={{borderRadius:12,borderWidth:1,borderColor:t.bd,backgroundColor:t.card,padding:12,gap:5}}>
    <Text style={{color:t.ac,fontSize:11,fontWeight:'700'}}>SAMPLE PREVIEW · 20 WAREHOUSE ITEMS</Text>
    <Text style={{fontSize:11,color:t.mu,lineHeight:16}}>Illustrative items only. Nothing selected here is loaded, reserved, billed or saved.</Text>
   </View>
   <View style={{flexDirection:'row',gap:10}}>
    <View style={{flex:1,borderRadius:10,padding:10,backgroundColor:t.card,borderWidth:.5,borderColor:t.bd}}>
     <Text style={small}>Available examples</Text><Text style={{fontSize:20,fontWeight:'700',color:white}}>15 <Text style={{fontSize:11,fontWeight:'400',color:t.mu}}>items</Text></Text>
    </View>
    <View style={{flex:1,borderRadius:10,padding:10,backgroundColor:t.card,borderWidth:.5,borderColor:t.bd}}>
     <Text style={small}>Selected preview</Text><Text style={{fontSize:20,fontWeight:'700',color:t.ac}}>{volume.toFixed(3)} <Text style={{fontSize:11,fontWeight:'400',color:t.mu}}>CBM</Text></Text>
    </View>
   </View>
   <TextInput accessibilityLabel="Search sample warehouse items" placeholder="Search items or reference" placeholderTextColor={t.mu} value={query} onChangeText={setQuery} style={{height:41,borderRadius:10,borderWidth:1,borderColor:line,paddingHorizontal:12,color:white,backgroundColor:t.card,fontSize:13}}/>
   <View style={{flexDirection:'row',gap:7}}>
    {(['All','Received','Verified','Awaiting arrival'] as const).map(v=><Pressable key={v} accessibilityRole="button" onPress={()=>setFilter(v)} style={{paddingHorizontal:9,paddingVertical:8,borderRadius:10,backgroundColor:filter===v?t.ac:t.card,borderWidth:.5,borderColor:filter===v?t.ac:t.bd}}>
     <Text numberOfLines={1} style={{fontSize:10.5,fontWeight:'600',color:filter===v?'#FFFBD4':white}}>{v}</Text>
    </Pressable>)}
   </View>
  </View>
  <FlatList data={shown} keyExtractor={x=>x.id} contentContainerStyle={{paddingHorizontal:18,paddingBottom:20,gap:8}} ListEmptyComponent={<Text style={{textAlign:'center',color:t.mu,padding:25}}>No matching sample items.</Text>} renderItem={({item})=>{
   const ok=eligible(item),active=selected.includes(item.id);
   return <Pressable accessibilityRole="checkbox" accessibilityState={{checked:active,disabled:!ok}} disabled={!ok} onPress={()=>toggle(item.id)} style={{flexDirection:'row',alignItems:'center',gap:12,padding:12,borderRadius:13,backgroundColor:t.card,borderWidth:1,borderColor:active?t.ac:line}}>
    <View style={{width:20,height:20,borderRadius:6,borderWidth:1.5,borderColor:ok?t.ac:t.mu,backgroundColor:active?t.ac:'transparent',alignItems:'center',justifyContent:'center'}}>{active?<Text style={{fontSize:12,color:'#FFFBD4',fontWeight:'700'}}>✓</Text>:null}</View>
    <View style={{flex:1,gap:4}}><Text numberOfLines={1} style={{fontSize:13.5,fontWeight:'600',color:white}}>{item.title}</Text><Text style={small}>{item.ref} · {item.pieces} package{item.pieces>1?'s':''}</Text><Text style={small}>{item.volume.toFixed(3)} CBM · {item.weight.toFixed(2)} kg</Text></View>
    <Text style={{fontSize:10,fontWeight:'600',color:ok?t.ac:t.mu}}>{item.status}</Text>
   </Pressable>;
  }}/>
  <View style={{paddingHorizontal:18,paddingTop:11,paddingBottom:20,borderTopWidth:.5,borderTopColor:line,backgroundColor:t.bg,gap:9}}>
   <View style={{flexDirection:'row',justifyContent:'space-between'}}><Text style={{color:white,fontSize:12,fontWeight:'600'}}>{selected.length} selected · {volume.toFixed(3)} CBM</Text><Text style={{color:t.mu,fontSize:11}}>Preview only</Text></View>
   <View style={{backgroundColor:t.ac,borderRadius:12,paddingVertical:13,alignItems:'center'}}><Text style={{fontSize:13,fontWeight:'600',color:'#FFFBD4'}}>Allocation preview · No real action</Text></View>
   {onWarehouse?<Pressable accessibilityRole="button" onPress={onWarehouse} style={{paddingVertical:4,alignItems:'center'}}><Text style={{fontSize:12,color:t.ac}}>Open real Warehouse packages ›</Text></Pressable>:null}
  </View>
 </View>;
}
