import React,{useState} from 'react';
import {menuBackground, contrastInk,type Palette} from './contract';
import {Image,Modal,Pressable,ScrollView,Text,View,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {ThinMenuIcon} from '../quickMenu/ThinMenuIcon';
import {primaryQuickActions,secondaryQuickActions,type QuickMenuAction,type QuickMenuInbox} from '../quickMenu/menuContract';

export type PaletteQuickMenuVisuals = {
 paper:string; ink:string; teal:string; line:string; muted:string; plaque:string; fontFamily?:string;
};
type Props = {
 inline?:boolean; visible:boolean; close:()=>void; onAction:(action:QuickMenuAction)=>void;
 p:PaletteQuickMenuVisuals; palette:Palette; dark:boolean; reducedMotion:boolean;
 inbox:QuickMenuInbox; testPrefix?:string;
};

export function PaletteQuickMenu({visible,close,onAction,p,palette,dark,reducedMotion,inbox,inline=false,testPrefix='arts-lits'}:Props) {
 const insets=useSafeAreaInsets(),{height}=useWindowDimensions();
 const [logoFailed,setLogoFailed]=useState(false);
 const tile=([key,label,icon]:readonly [QuickMenuAction,string,string],primary:boolean)=>{
  const count=inbox.status==='ready'?(key==='messages'?inbox.messages:key==='notifications'?inbox.notifications:0):0;
  return <Pressable key={key} testID={testPrefix+'-menu-'+key} accessibilityRole="button" accessibilityLabel={key==='dark'?(dark?'Switch to light mode':'Switch to dark mode'):label} accessibilityState={key==='dark'?{selected:dark}:undefined} accessibilityHint={count>0?count+' unread':undefined} onPress={()=>{close();onAction(key);}} style={{width:primary?'20%':76,alignItems:'center',minHeight:78,gap:8,paddingHorizontal:2}}>
   {key==='home'?<View style={{width:56,height:56,borderRadius:28,borderWidth:1,borderColor:p.line,alignItems:'center',justifyContent:'center',overflow:'hidden'}}>{logoFailed?<Text style={{fontSize:22,fontWeight:'800',color:p.teal}}>W</Text>:<Image source={{uri:'https://raw.githubusercontent.com/momojdy/tiss_icons_assets/refs/heads/main/WantisslogoOuterless.PNG'}} style={{width:54,height:54,borderRadius:27}} resizeMode="contain" onError={()=>setLogoFailed(true)} accessible={false}/>}</View>:<ThinMenuIcon name={key==='dark'&&dark?'sun':icon} color={palette.menuIcon??p.teal}/>}
   {count>0?<View style={{position:'absolute',top:-8,right:2,minWidth:25,height:20,borderRadius:10,paddingHorizontal:5,backgroundColor:key==='notifications'?inbox.notificationColor:inbox.messageColor,alignItems:'center',justifyContent:'center'}}><Text style={{fontSize:11,fontWeight:'700',color:contrastInk(key==='notifications'?inbox.notificationColor:inbox.messageColor)}}>{count>99?'99+':count}</Text></View>:null}
   {key!=='home'?<Text style={{fontFamily:p.fontFamily,fontSize:10,fontWeight:'600',color:palette.menuText??p.ink,textAlign:'center'}}>{label}</Text>:null}
  </Pressable>;
 };
 if(!visible)return null;
 const content=<View style={{flex:1,justifyContent:'flex-end',backgroundColor:'rgba(12,8,25,0.45)'}}>
   <Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={close} style={{flex:1}}/>
   <View accessibilityViewIsModal style={{backgroundColor:menuBackground(palette,p.paper),borderTopLeftRadius:26,borderTopRightRadius:26,paddingTop:12,paddingBottom:Math.max(28,insets.bottom+12),maxHeight:height*.88}}>
    <View style={{width:38,height:4,borderRadius:3,backgroundColor:palette.accent??p.teal,alignSelf:'center',marginBottom:22}}/>
    <ScrollView style={{marginTop:-8}} contentContainerStyle={{paddingTop:8}} bounces={false} showsVerticalScrollIndicator={false}>
     <View style={{flexDirection:'row',paddingHorizontal:12}}>{primaryQuickActions.map(x=>tile(x,true))}</View>
     {inbox.status==='unavailable'?<Pressable accessibilityRole="button" onPress={inbox.retry} style={{paddingHorizontal:16,paddingVertical:8,minHeight:44}}><Text style={{fontFamily:p.fontFamily,color:p.teal,fontSize:11}}>Unread counts unavailable · Retry</Text></Pressable>:null}
     {inbox.status==='loading'?<Text accessibilityLiveRegion="polite" style={{fontFamily:p.fontFamily,color:p.muted,fontSize:11,paddingHorizontal:16,paddingVertical:8}}>Loading unread counts…</Text>:null}
     <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={76} decelerationRate="fast" contentContainerStyle={{paddingHorizontal:12,paddingTop:12}}>{secondaryQuickActions.map(x=>tile(x,false))}</ScrollView>
     <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={close} style={{marginHorizontal:16,marginTop:14,padding:14,minHeight:44,backgroundColor:p.plaque,borderRadius:14,alignItems:'center',borderWidth:1,borderColor:p.line}}><Text style={{fontFamily:p.fontFamily,color:palette.menuText??p.teal,fontWeight:'700'}}>Cancel</Text></Pressable>
    </ScrollView>
   </View>
  </View>;
 // A detail page already uses a native Modal. Keep the menu in that same
 // presentation layer rather than trying to present a second native modal.
 if(inline)return <View testID={testPrefix+"-inline-quick-menu"} style={{position:'absolute',top:0,right:0,bottom:0,left:0,zIndex:150,elevation:20}}>{content}</View>;
 return <Modal visible={visible} transparent animationType={reducedMotion?'none':'slide'} onRequestClose={close}>{content}</Modal>;
}
