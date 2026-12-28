import React,{useContext,useEffect} from 'react';
import {BackHandler,Platform,Pressable,ScrollView,StyleSheet,View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg,{Circle,Path} from 'react-native-svg';
import {CmsImage,KonsolissContentContext,Tx} from '../KonsolissContent';
import type {KonsolissCopy} from '../cms/catalog';

export type SourcingService='smart'|'buy';
const SERVICES=[
 {id:'smart',artwork:require('./smart-sourcing.png'),benefits:3},
 {id:'buy',artwork:require('./buy-for-me.png'),benefits:4},
] as const;

export default function KonsolissSourcingLanding({copy,dark,onBack,onMenu,onService}:{copy:KonsolissCopy;dark:boolean;onBack:()=>void;onMenu:()=>void;onService:(service:SourcingService)=>void}){
 const insets=useSafeAreaInsets();
 const editing=useContext(KonsolissContentContext);
 useEffect(()=>{if(Platform.OS!=='android')return;const subscription=BackHandler.addEventListener('hardwareBackPress',()=>{onBack();return true;});return()=>subscription.remove();},[onBack]);
 const colors=dark?{page:'#17100F',header:'#1E1514',divider:'#2B201D',card:'#382C25',text:'#FFFBD4',muted:'#D0C3AD',shadow:'#000'}:{page:'#FAFAFA',header:'#FFFFFF',divider:'#EBE9E6',card:'#F7F2D7',text:'#292725',muted:'#65635D',shadow:'#433E32'};
 return <View testID="konsoliss-sourcing-landing" accessibilityViewIsModal style={[styles.page,{paddingTop:insets.top,backgroundColor:colors.page}]}>
  <View style={[styles.header,{backgroundColor:colors.header}]}>
   <Pressable accessibilityRole="button" accessibilityLabel={copy['a11y.back']} onPress={onBack} hitSlop={8} style={styles.headerButton}>
    <Svg width={23} height={23} viewBox="0 0 24 24" fill="none" stroke={colors.text} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"><Path d="M20 12H4m7-7-7 7 7 7"/></Svg>
   </Pressable>
   <View style={styles.headerTitle}><Tx contentKey="sourcing.heading" style={[styles.heading,{color:colors.text}]}>{copy['sourcing.heading']}</Tx></View>
   <Pressable accessibilityRole="button" accessibilityLabel={copy['a11y.quickMenu']} onPress={onMenu} hitSlop={8} style={styles.headerButton}>
    <Svg width={22} height={22} viewBox="0 0 24 24" fill={colors.text}><Circle cx={5} cy={12} r={1.55}/><Circle cx={12} cy={12} r={1.55}/><Circle cx={19} cy={12} r={1.55}/></Svg>
   </Pressable>
  </View>
  <View style={[styles.divider,{backgroundColor:colors.divider}]}/>
  <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content,{paddingBottom:Math.max(insets.bottom,24)}]}>
   <View style={styles.row}>
    {SERVICES.map(({id,artwork})=>{
     const prefix='sourcing.'+id;
     const body=<><Tx contentKey={prefix+'.title'} style={[styles.title,{color:colors.text}]}>{copy[prefix+'.title']}</Tx><Tx contentKey={prefix+'.description'} style={[styles.description,{color:colors.muted}]}>{copy[prefix+'.description']}</Tx><View style={styles.artworkWrap}><CmsImage slot={prefix+'.artwork'} source={artwork} resizeMode="contain" style={styles.artwork} /></View></>;
     const cardStyle=[styles.card,{backgroundColor:colors.card,shadowColor:colors.shadow}];
     return editing.enabled?<View key={id} style={cardStyle}>{body}</View>:<Pressable key={id} testID={'konsoliss-sourcing-'+id} accessibilityRole="button" accessibilityLabel={copy[prefix+'.title']} accessibilityHint={copy[prefix+'.description']} onPress={()=>onService(id)} style={({pressed})=>[cardStyle,pressed&&{opacity:.84}]}>{body}</Pressable>;
    })}
   </View>
   <View style={[styles.row,styles.benefits]}>
    {SERVICES.map(({id,benefits})=><View key={id} style={styles.benefitColumn}>
     {Array.from({length:benefits},(_,index)=>{
      const key='sourcing.'+id+'.benefit'+(index+1);
      return <View key={key} style={styles.benefit}>
       <Svg width={14} height={14} viewBox="0 0 18 18" fill="none" stroke={colors.muted} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"><Path d="m3 9 4 4 8-8"/></Svg>
       <View style={{flex:1,minWidth:0}}><Tx contentKey={key} style={[styles.benefitText,{color:colors.muted}]}>{copy[key]}</Tx></View>
      </View>;
     })}
    </View>)}
   </View>
  </ScrollView>
 </View>;
}

const styles=StyleSheet.create({
 page:{flex:1},
 header:{height:55,flexDirection:'row',alignItems:'center',paddingHorizontal:14},
 headerButton:{width:35,height:44,justifyContent:'center',alignItems:'center'},
 headerTitle:{flex:1,paddingLeft:5},
 heading:{fontSize:20,fontWeight:'500'},
 divider:{height:19},
 content:{paddingHorizontal:24,paddingTop:35},
 row:{flexDirection:'row',gap:18,alignItems:'stretch'},
 card:{flex:1,minWidth:0,borderRadius:10,paddingHorizontal:8,paddingTop:12,paddingBottom:10,shadowOpacity:.15,shadowRadius:6,shadowOffset:{width:0,height:4},elevation:3},
 title:{fontSize:19,fontWeight:'500',textAlign:'center',lineHeight:24},
 description:{fontSize:12,lineHeight:16,textAlign:'center',marginTop:9,minHeight:38},
 artworkWrap:{flexGrow:1,justifyContent:'flex-end',marginTop:9},
 artwork:{width:'100%',aspectRatio:1},
 benefits:{marginTop:30},
 benefitColumn:{flex:1,minWidth:0,gap:9,paddingHorizontal:1},
 benefit:{flexDirection:'row',alignItems:'flex-start',gap:5},
 benefitText:{fontSize:12.5,lineHeight:16},
});
