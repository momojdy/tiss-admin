import React, { type ReactNode } from 'react';
import { ActivityIndicator, Animated, Pressable, Text, View } from 'react-native';
import { HOME_DECORATION_COLUMNS, HOME_STATE_DEFAULTS, canShowHomeResults, stateCopyKeys, type HomeVisualState } from './homeStatePresentation';
const ink='rgba(0,0,0,0.87)',accent='#BF008E';
const hidden={accessible:false,accessibilityElementsHidden:true,importantForAccessibility:'no-hide-descendants' as const,pointerEvents:'none' as const};
const label=(copy:Record<string,string>,key:string)=>copy[key]||HOME_STATE_DEFAULTS[key]||'';
type Action={label:string;onPress:()=>void;disabled?:boolean};

/** Shared real screen / isolated editor preview. The mosaic is decorative art, never listing data. */
export function HomeStateSurface({state,copy,channelLabel,children,action,dark=false}:{dark?:boolean;state:HomeVisualState;copy:Record<string,string>;channelLabel:string;children?:ReactNode;action?:Action}){
  // An entry renderer must supply verified content. Never use an empty children prop as success.
  const visible=canShowHomeResults(state)&&children!=null;
  const effective=visible?state:state==='ready'?'pending':state==='errorWithData'?'errorEmpty':state==='refreshing'||state==='loadingMore'?'initialLoading':state;
  const keys=stateCopyKeys(effective);
  const busy=effective==='initialLoading'||effective==='refreshing'||effective==='loadingMore';
  const button=action?<Pressable accessibilityRole="button" accessibilityState={{disabled:!!action.disabled}} disabled={action.disabled} onPress={action.onPress} style={{minHeight:44,paddingHorizontal:18,paddingVertical:10,backgroundColor:accent,opacity:action.disabled?0.5:1,borderRadius:12,justifyContent:'center',alignItems:'center',marginTop:12}}><Text style={{color:'#fff',fontSize:13,fontWeight:'600',textAlign:'center'}}>{action.label}</Text></Pressable>:null;
  if(visible)return <View style={{paddingTop:8}}>{effective!=='ready'&&effective!=='loadingMore'?<View accessibilityLiveRegion="polite" style={{padding:12,flexDirection:'row',alignItems:'center',gap:8}}>{busy?<ActivityIndicator color={accent}/>:null}<Text style={{flex:1,color:dark?'#F5EFF6':ink,fontSize:12}}>{keys.message?label(copy,keys.message):''}</Text>{button}</View>:null}{children}{effective==='loadingMore'?<View accessibilityLiveRegion="polite" style={{padding:16,alignItems:'center',gap:8}}><ActivityIndicator color={accent}/><Text style={{color:dark?'#F5EFF6':ink,fontSize:12}}>{label(copy,'home_state_more_message')}</Text><View {...hidden} style={{flexDirection:'row',gap:12,width:'100%'}}><View style={{flex:1,height:110,borderRadius:12,backgroundColor:dark?'#3B3021':'#FCEFD9'}}/><View style={{flex:1,height:110,borderRadius:12,backgroundColor:dark?'#392336':'#F6E4E8'}}/></View></View>:null}</View>;
  return <View style={{paddingHorizontal:8,paddingTop:8,paddingBottom:8,minHeight:716,overflow:'hidden'}}>
    <View {...hidden} style={{position:'absolute',left:8,right:8,top:8,flexDirection:'row',gap:12,opacity:busy?0.65:0.8}}>
      {HOME_DECORATION_COLUMNS.map((column,i)=><View key={i} style={{flex:1,minWidth:0}}>{column.map((tile,j)=><View key={j} style={{height:tile.height,backgroundColor:dark?(i%2===0?'#2D2533':'#392336'):tile.color,borderRadius:12,marginBottom:12}}/>)}</View>)}
    </View>
    <View pointerEvents="box-none" style={{minHeight:300,justifyContent:'center',paddingHorizontal:16,paddingVertical:20}}>
      <View accessibilityLiveRegion="polite" style={{alignItems:'center',borderRadius:18,backgroundColor:dark?'rgba(34,28,39,0.94)':'rgba(255,255,255,0.94)',paddingHorizontal:16,paddingVertical:22}}>
        <Text style={{fontSize:12,color:dark?'#F485D2':'#80556F',fontWeight:'600',textAlign:'center'}}>{channelLabel}</Text>
        {busy?<ActivityIndicator size="small" color={accent} style={{marginTop:12}}/>:null}
        {keys.title?<Text accessibilityRole="header" style={{fontSize:24,fontWeight:'600',lineHeight:29,color:dark?'#F5EFF6':ink,textAlign:'center',marginTop:8}}>{label(copy,keys.title)}</Text>:null}
        {keys.message?<Text style={{fontSize:13,lineHeight:19,color:dark?'#B7ABB9':'#565057',textAlign:'center',marginTop:8}}>{label(copy,keys.message)}</Text>:null}
        {button}
      </View>
    </View>
  </View>;
}

/** Preserve the original teaser and banner silhouette without offers, prices, assets or redemption targets. */
export function HomeNeutralTeaser({p,copy,dark=false}:{dark?:boolean;p:Animated.Value;copy:Record<string,string>}){
  return <Animated.View style={{height:p.interpolate({inputRange:[0,1],outputRange:[156,0]}),opacity:p.interpolate({inputRange:[0,1],outputRange:[1,0]}),overflow:'hidden'}}>
    <View style={{height:156,flexDirection:'row'}}>{[['home_neutral_featured','#FBEAF0','#E8C7D8'],['home_neutral_flash','#FCEFD9','#E8C888']].map(([key,bg,color])=><View key={key} style={{flex:1,marginLeft:8,marginRight:4,marginVertical:8,padding:8,borderRadius:12,backgroundColor:dark?(key==='home_neutral_flash'?'#3B3021':'#392336'):bg}}><Text style={{fontSize:11,fontWeight:'600',color:dark?'#F5EFF6':ink}}>{label(copy,key)}</Text><View {...hidden} style={{flex:1,marginTop:6,marginBottom:4,borderRadius:8,backgroundColor:dark?'#2D2533':color}}/><Text style={{fontSize:10,color:dark?'#F5EFF6':ink}}>{label(copy,'home_neutral_teaser_caption')}</Text></View>)}</View>
  </Animated.View>;
}
export function HomeNeutralBanner({copy,dark=false}:{copy:Record<string,string>;dark?:boolean}){
  return <View testID="home-promo-banner" style={{marginHorizontal:6,marginTop:6,minHeight:150,padding:10,paddingTop:16,borderRadius:16,backgroundColor:dark?'#392B44':'#A789B1'}}>
    <View style={{flexDirection:'row',gap:6}}>
      <View style={{flex:1,height:90,padding:6,borderRadius:10,backgroundColor:dark?'#221C27':'#fff',alignItems:'center',justifyContent:'center'}}><Text style={{fontSize:14,fontWeight:'600',color:dark?'#F485D2':'#80556F',textAlign:'center'}}>{label(copy,'home_neutral_voucher')}</Text><Text style={{fontSize:10,color:dark?'#F5EFF6':ink,textAlign:'center',marginTop:4}}>{label(copy,'home_neutral_banner_text')}</Text></View>
      {['#D8CFC0','#C9CEDD','#D9D9D9'].map((color,i)=><View key={i} {...hidden} style={{flex:1,height:90,borderRadius:10,backgroundColor:dark?'#221C27':'#fff',overflow:'hidden'}}><View style={{flex:1,backgroundColor:dark?'#2D2533':color}}/><View style={{height:18}}/></View>)}
    </View>
    <View style={{marginTop:8,paddingHorizontal:10,paddingVertical:8,borderRadius:8,backgroundColor:'rgba(0,0,0,0.22)'}}><Text style={{fontSize:12,color:'#fff',textAlign:'center'}}>{label(copy,'home_neutral_notice')}</Text></View>
  </View>;
}
