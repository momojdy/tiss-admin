import React,{useId,useState} from 'react';
import {Image,StyleSheet,View} from 'react-native';
import {MaterialIcons} from '@expo/vector-icons';
import Svg,{Defs,LinearGradient,Path,Stop} from 'react-native-svg';
import {CAROUSEL_BASE,categoryThemeIconSources,type CategoryBrand} from './homeCarouselContract';

type GradientMask={path:string;edge:string};
const masks=require('./homeCategoryGradientMasks.json') as {revision:string;viewBox:number;icons:Record<string,GradientMask>};
const pinnedBase='https://raw.githubusercontent.com/momojdy/tiss_icons_assets/'+masks.revision+'/';
const MAIN_DARK={background:'#17131B',ink:'#F5EFF6'} as const;
const stops=['#fffffe','#9b9b9b','#db87db'] as const;
const opacity=.23;
function compositeStop(hex:string){
 const channel=(i:number)=>Math.round(parseInt(hex.slice(i,i+2),16)*opacity+parseInt(MAIN_DARK.background.slice(i,i+2),16)*(1-opacity)).toString(16).padStart(2,'0');
 return '#'+channel(1)+channel(3)+channel(5);
}
const darkStops=stops.map(compositeStop);

/** Remount only the artwork when CMS source changes; failures fall back to the original asset, then glyph.
 * The fixed tile identity, dimensions and callback stay independent of CMS labels and URLs.
 * An authored dark PNG takes priority. The previous mask is a temporary fallback only
 * for the exact audited built-in PNG, never for a custom CMS asset.
 */
export function HomeCategoryIcon({item,override,darkOverride,dark=false}:{item:CategoryBrand;override?:string;darkOverride?:string;dark?:boolean}){
 const original=pinnedBase+item.file;
 const sources=categoryThemeIconSources(override===CAROUSEL_BASE+item.file?original:override,darkOverride,original,dark);
 return <IconAttempt key={JSON.stringify(sources)} item={item} sources={sources} dark={dark} darkOverride={darkOverride}/>;
}
function IconAttempt({item,sources,dark,darkOverride}:{item:CategoryBrand;sources:string[];dark:boolean;darkOverride?:string}){
 const [{index,loaded},setAttempt]=useState({index:0,loaded:false});
 const uri=sources[index];
 const mask=dark&&loaded&&uri===pinnedBase+item.file&&uri!==darkOverride?masks.icons[item.file]:undefined;
 const gradientId='categoryGradient'+useId().replace(/[^a-zA-Z0-9]/g,'');
 return <View style={styles.circle}>
  {(!loaded||!uri)&&<MaterialIcons name={item.icon} size={28} color={dark?MAIN_DARK.ink:"rgba(0,0,0,0.87)"}/>}
  {!!uri&&<Image key={uri} source={{uri}} style={[StyleSheet.absoluteFill,{borderRadius:26,opacity:loaded?1:0}]} resizeMode="cover" onLoad={()=>setAttempt(current=>current.index===index?{index,loaded:true}:current)} onError={()=>setAttempt(current=>current.index===index?{index:index+1,loaded:false}:current)}/>}
  {mask?.path?<Svg pointerEvents="none" width={52} height={52} viewBox={'0 0 '+masks.viewBox+' '+masks.viewBox} style={StyleSheet.absoluteFill}>
   <Defs><LinearGradient id={gradientId} x1={69} y1={0} x2={489} y2={0} gradientUnits="userSpaceOnUse">
    {darkStops.map((color,i)=><Stop key={i} offset={i/2} stopColor={color}/>)}
   </LinearGradient></Defs>
   {mask.edge?<Path d={mask.edge} fill={'url(#'+gradientId+')'} opacity={.5}/>:null}
   <Path d={mask.path} fill={'url(#'+gradientId+')'}/>
  </Svg>:null}
 </View>;
}
const styles=StyleSheet.create({circle:{width:52,height:52,borderRadius:26,alignItems:'center',justifyContent:'center',overflow:'hidden'}});
