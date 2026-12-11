import React,{useState} from 'react';
import {Image,StyleSheet,View} from 'react-native';
import {MaterialIcons} from '@expo/vector-icons';
import {CAROUSEL_BASE,categoryThemeIconSources,type CategoryBrand} from './homeCarouselContract';

/** Remount only the artwork when CMS source changes; failures fall back to the original asset, then glyph.
 * The fixed tile identity, dimensions and callback stay independent of CMS labels and URLs.
 */
export function HomeCategoryIcon({item,override,darkOverride,dark=false}:{item:CategoryBrand;override?:string;darkOverride?:string;dark?:boolean}){
 const sources=categoryThemeIconSources(override,darkOverride,CAROUSEL_BASE+item.file,dark);
 return <IconAttempt key={JSON.stringify(sources)} item={item} sources={sources} dark={dark}/>;
}
function IconAttempt({item,sources,dark}:{item:CategoryBrand;sources:string[];dark:boolean}){
 const [{index,loaded},setAttempt]=useState({index:0,loaded:false});
 const uri=sources[index];
 return <View style={styles.circle}>
  {(!loaded||!uri)&&<MaterialIcons name={item.icon} size={28} color={dark?"#F5EFF6":"rgba(0,0,0,0.87)"}/>}
  {!!uri&&<Image key={uri} source={{uri}} style={[StyleSheet.absoluteFill,{borderRadius:26,opacity:loaded?1:0}]} resizeMode="cover" onLoad={()=>setAttempt(current=>current.index===index?{index,loaded:true}:current)} onError={()=>setAttempt(current=>current.index===index?{index:index+1,loaded:false}:current)}/>}
 </View>;
}
const styles=StyleSheet.create({circle:{width:52,height:52,borderRadius:26,alignItems:'center',justifyContent:'center',overflow:'hidden'}});
