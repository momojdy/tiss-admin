import React,{useContext,useEffect,useState} from 'react';
import {BackHandler,Platform,Pressable,ScrollView,StyleSheet,View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg,{Circle,Path} from 'react-native-svg';
import {CmsImage,KonsolissContentContext,Tx} from '../KonsolissContent';
import type {KonsolissCopy} from '../cms/catalog';
import {SOURCING_CARD_COLORS,SOURCING_THEMES,sourcingLayout} from './layout';

export type SourcingService='smart'|'buy';
const SERVICES=[
 {id:'smart',artwork:require('./smart-sourcing.png'),benefits:3},
 {id:'buy',artwork:require('./buy-for-me.png'),benefits:4},
] as const;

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
 return <View testID="konsoliss-sourcing-landing" accessibilityViewIsModal onLayout={event=>setPageWidth(event.nativeEvent.layout.width)} style={[styles.page,{paddingTop:insets.top,backgroundColor:colors.page}]}>
  <View style={[styles.header,{height:54.33*u,paddingHorizontal:17.33*u,borderBottomColor:colors.divider}]}>
   <Pressable accessibilityRole="button" accessibilityLabel={copy['a11y.back']} onPress={onBack} hitSlop={8} style={[styles.headerButton,{width:24*u,height:44*u}]}>
    <Svg width={22*u} height={22*u} viewBox="0 0 24 24" fill="none" stroke={colors.accent} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"><Path d="M22 12H3m9-9-9 9 9 9"/></Svg>
   </Pressable>
   <View style={[styles.headerTitle,{paddingLeft:8*u}]}><Tx contentKey="sourcing.heading" style={{color:colors.heading,fontSize:18*u,lineHeight:23*u,fontWeight:'400'}}>{copy['sourcing.heading']}</Tx></View>
   <Pressable accessibilityRole="button" accessibilityLabel={copy['a11y.quickMenu']} onPress={onMenu} hitSlop={8} style={[styles.headerButton,{width:26*u,height:44*u}]}>
    <Svg width={20*u} height={20*u} viewBox="0 0 24 24" fill={colors.accent}><Circle cx={5} cy={12} r={1.65}/><Circle cx={12} cy={12} r={1.65}/><Circle cx={19} cy={12} r={1.65}/></Svg>
   </Pressable>
  </View>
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
