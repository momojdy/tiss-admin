import React,{useContext,useEffect,useState} from 'react';
import {BackHandler,Platform,Pressable,ScrollView,StyleSheet,View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg,{Path} from 'react-native-svg';
import {CmsImage,KonsolissContentContext,Tx} from '../KonsolissContent';
import type {KonsolissCopy} from '../cms/catalog';
import {usePaletteDocument} from '../warehouseFixtureAdapter';
import {originIndicator,originColors} from '../../../../featurePalette/featurePalette/contract';
import {SOURCING_CARD_COLORS,SOURCING_THEMES,sourcingLayout} from './layout';

export type SourcingService='smart'|'buy';
const SERVICES=[
 {id:'smart',artwork:require('./smart-sourcing.png'),benefits:3},
 {id:'buy',artwork:require('./buy-for-me.png'),benefits:4},
] as const;

// Exactly the existing Konsoliss Warehouse header geometry; safe-area is included in 100.
export function SourcingHeader({hideStripe=false,copy,dark,title,titleKey,onBack,onMenu}:{hideStripe?:boolean;copy:KonsolissCopy;dark:boolean;title:string;titleKey?:string;onBack:()=>void;onMenu:()=>void}){
 const palette=usePaletteDocument();
 const colors=dark?SOURCING_THEMES.dark:SOURCING_THEMES.light;
 const stripe=originIndicator(palette,'konsoliss',dark?'dark':'light','notificationIndicator',originColors.konsoliss!);
 return <>
  <View testID="konsoliss-sourcing-standard-header" style={{flexDirection:'row',alignItems:'flex-end',paddingHorizontal:16,height:100,paddingBottom:12,gap:10}}>
   <Pressable accessibilityRole="button" accessibilityLabel={copy['a11y.back']} onPress={onBack} hitSlop={10}><Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={colors.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M15 6l-6 6 6 6"/></Svg></Pressable>
   <View style={{flex:1,minWidth:0}}><Tx contentKey={titleKey} style={{fontSize:17,color:colors.heading,fontWeight:'400'}}>{title}</Tx></View>
   <Pressable accessibilityRole="button" accessibilityLabel={copy['a11y.quickMenu']} onPress={onMenu} style={{width:49,height:42,alignItems:'center',justifyContent:'center',flexDirection:'row',gap:3,backgroundColor:dark?'#6B1D16':'#A90E02',borderRadius:22,elevation:8,shadowColor:'#000',shadowOpacity:.15,shadowRadius:5,shadowOffset:{width:0,height:2}}}>{[5,7,10].map(size=><View key={size} style={{width:size,height:size,borderRadius:size/2,backgroundColor:'#FFFBD4'}}/>)}</Pressable>
  </View>
  {!hideStripe?<View testID="konsoliss-sourcing-standard-header-stripe" style={{height:20,backgroundColor:stripe}}/>:null}
 </>;
}

export default function KonsolissSourcingLanding({copy,dark,onBack,onMenu,onService}:{copy:KonsolissCopy;dark:boolean;onBack:()=>void;onMenu:()=>void;onService:(service:SourcingService)=>void}){
 const insets=useSafeAreaInsets();
 const editing=useContext(KonsolissContentContext);
 const [pageWidth,setPageWidth]=useState(0);
 useEffect(()=>{if(Platform.OS!=='android')return;const subscription=BackHandler.addEventListener('hardwareBackPress',()=>{onBack();return true;});return()=>subscription.remove();},[onBack]);
 const colors=dark?SOURCING_THEMES.dark:SOURCING_THEMES.light;
 const layout=sourcingLayout(pageWidth);
 const u=layout.scale||1;
 const artworkDimensions={width:layout.artworkSize,height:layout.artworkSize};
 // Both the native Image and its admin edit wrapper receive finite numeric dimensions.
 // An aspectRatio/% width inside an auto-height flex row previously expanded the 500px
 // source images beyond the screen. No intrinsic dimensions participate in layout now.
 return <View testID="konsoliss-sourcing-landing" accessibilityViewIsModal onLayout={event=>setPageWidth(event.nativeEvent.layout.width)} style={[styles.page,{backgroundColor:colors.page}]}>
  <SourcingHeader copy={copy} dark={dark} title={copy['sourcing.heading']} titleKey="sourcing.heading" onBack={onBack} onMenu={onMenu}/>
  <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{alignItems:'center',paddingBottom:Math.max(insets.bottom,24)}}>
   {layout.width>0?<View style={{width:layout.width,paddingHorizontal:layout.margin,paddingTop:26.67*u}}>
    <View style={[styles.row,{gap:layout.gap}]}>
     {SERVICES.map(({id,artwork})=>{
      const prefix='sourcing.'+id;
      const body=<>
       <View style={styles.textBlock}><Tx contentKey={prefix+'.title'} style={{color:SOURCING_CARD_COLORS.title,fontSize:16*u,lineHeight:20*u,fontWeight:'400',textAlign:'center'}}>{copy[prefix+'.title']}</Tx></View>
       <View style={[styles.textBlock,{marginTop:6*u,minHeight:28.8*u}]}><Tx contentKey={prefix+'.description'} style={{color:SOURCING_CARD_COLORS.description,fontSize:11.5*u,lineHeight:14.4*u,textAlign:'center'}}>{copy[prefix+'.description']}</Tx></View>
       <View style={{flexGrow:1,minHeight:7*u}}/>
       <View testID={'konsoliss-sourcing-artwork-'+id} style={[styles.artworkFrame,artworkDimensions]}><CmsImage slot={prefix+'.artwork'} source={artwork} resizeMode="contain" style={artworkDimensions}/></View>
      </>;
      const cardStyle=[styles.card,{width:layout.cardWidth,minHeight:layout.cardMinHeight,borderRadius:10.5*u,paddingHorizontal:7*u,paddingTop:11*u,paddingBottom:7.9*u,backgroundColor:SOURCING_CARD_COLORS.card,borderColor:SOURCING_CARD_COLORS.border,shadowColor:'#433E32',shadowOpacity:dark?0:.12,shadowRadius:5*u,shadowOffset:{width:0,height:4*u},elevation:dark?0:2}];
      return editing.enabled?<View key={id} testID={'konsoliss-sourcing-'+id} style={cardStyle}>{body}</View>:<Pressable key={id} testID={'konsoliss-sourcing-'+id} accessibilityRole="button" accessibilityLabel={copy[prefix+'.title']} accessibilityHint={copy[prefix+'.description']} onPress={()=>onService(id)} style={({pressed})=>[cardStyle,pressed&&{opacity:.84}]}>{body}</Pressable>;
     })}
    </View>
    <View testID="konsoliss-sourcing-benefits" style={[styles.row,{gap:layout.gap,marginTop:19.5*u}]}>
     {SERVICES.map(({id,benefits})=><View key={id} style={{width:layout.cardWidth,gap:11*u}}>
      {Array.from({length:benefits},(_,index)=>{
       const key='sourcing.'+id+'.benefit'+(index+1);
       return <View key={key} style={[styles.benefit,{gap:4.5*u}]}>
        <Svg width={12*u} height={16.5*u} viewBox="0 0 18 18" fill="none" stroke={colors.benefit} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"><Path d="m2 9 5 5 9-11"/></Svg>
        <View style={{flex:1,minWidth:0}}><Tx contentKey={key} style={{color:colors.benefit,fontSize:12.8*u,lineHeight:16.5*u}}>{copy[key]}</Tx></View>
       </View>;
      })}
     </View>)}
    </View>
   </View>:null}
  </ScrollView>
 </View>;
}

const styles=StyleSheet.create({
 page:{flex:1},
 header:{flexDirection:'row',alignItems:'center',borderBottomWidth:0.67},
 headerButton:{justifyContent:'center',alignItems:'center'},
 headerTitle:{flex:1},
 row:{flexDirection:'row',alignItems:'stretch'},
 card:{flexShrink:0,alignItems:'center',minWidth:0,borderWidth:0.6},
 textBlock:{alignSelf:'stretch'},
 artworkFrame:{flexShrink:0,alignSelf:'center',overflow:'hidden'},
 benefit:{flexDirection:'row',alignItems:'flex-start'},
});
