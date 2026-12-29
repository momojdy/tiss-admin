import React,{useContext,useEffect,useState} from 'react';
import {AppState,Image,Modal,Platform,Pressable,ScrollView,useWindowDimensions,View} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {Tx,KonsolissContentContext} from '../KonsolissContent';
import {SOURCING_THEMES} from './layout';

type Props={tx:(key:string)=>string;dark:boolean};
export function PasteLink({tx,dark,disabled,onPaste,onInvalid}:Props & {
 disabled:boolean;onPaste:(value:string)=>void;onInvalid:()=>void
}){
 const [detected,setDetected]=useState(false);
 useEffect(()=>{
  if(disabled||Platform.OS!=='ios')return;
  let active=true;
  const check=()=>Clipboard.hasUrlAsync().catch(()=>false).then(found=>{if(active)setDetected(found);});
  void check();
  const subscription=AppState.addEventListener('change',state=>{if(state==='active')void check();});
  return ()=>{active=false;subscription.remove();};
 },[disabled]);
 async function paste(){
  const value=await Clipboard.getStringAsync().catch(()=>'');
  const urls=value.match(/https?:\/\/[^\s<>"'，。！；）】]+/gi);
  if(value.length>4096||urls?.length!==1||!/^https:\/\/(?:[\w-]+\.)*(?:taobao\.com|tmall\.com|tmall\.hk|1688\.com|tb\.cn)\//i.test(urls[0]))return onInvalid();
  onPaste(urls[0]);
 }
 return <Pressable accessibilityRole="button" disabled={disabled} onPress={paste} style={{alignSelf:'flex-start',paddingVertical:7}}>
  <Tx style={{fontSize:12,color:SOURCING_THEMES[dark?'dark':'light'].accent}}>{tx(detected?'urlDetected':'pasteLink')}</Tx>
 </Pressable>;
}

const steps=[
 {slot:'share',label:'tutorialShare',x:.87,y:.47},
 {slot:'copy',label:'tutorialCopy',x:.46,y:.76},
 {slot:'open',label:'tutorialOpen',x:.17,y:.234},
];
export function ShopGuide({tx,dark,close}:Props & {close:string}){
 const {images}=useContext(KonsolissContentContext);
 const [index,setIndex]=useState<number|null>(null);
 const [failed,setFailed]=useState<string[]>([]);
 const {width,height}=useWindowDimensions();
 const size=Math.min(156,width*.41,height*.39*390/844);
 const t=SOURCING_THEMES[dark?'dark':'light'];
 const accent=dark?'#FFADA7':'#89182F';
 const order=tx('tutorialOrder');
 const sequence=/^(123|132|213|231|312|321)$/.test(order)?order:'123';
 const step=steps[Number(sequence[index??0])-1];
 const url=images['sourcing.guide.'+step.slot];
 const remote=!!url&&!failed.includes(url);
 // The two generated marketplace examples share one bundled image. CMS replacements are individual captures.
 const paired=!remote&&step.slot!=='open';
 const source=remote?{uri:url}:paired?require('./guide-marketplace.png'):require('./guide-open.png');
 const offset=paired&&step.slot==='copy'?1:0;
 const x=paired?(offset ? .50:.908):step.x;
 const y=paired?(offset ? .875:.601):step.y;
 const screenHeight=size*(paired?2:844/390);
 const zoom=paired&&!offset?3.25:2;
 const imageWidth=size*(paired?2:1);
 const ringWidth=step.slot==='open'?size*.29:26;
 const onFailure=()=>{if(remote)setFailed(old=>old.includes(url)?old:[...old,url]);};
 const dismiss=()=>setIndex(null);
 const start=React.useRef([0,0]);
 const title=tx('guideIntro');
 const shadow={shadowColor:'#281210',shadowOpacity:.18,shadowRadius:10,shadowOffset:{width:0,height:5},elevation:5};
 return <>
  <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={()=>setIndex(0)}
   style={{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:10,borderBottomWidth:1,borderColor:t.divider}}>
   <Image source={images['sourcing.guide.open']&&!failed.includes(images['sourcing.guide.open'])?{uri:images['sourcing.guide.open']}:require('./guide-open.png')}
    onError={()=>setFailed(old=>[...old,images['sourcing.guide.open']])}
    style={{width:50,height:74,borderWidth:2,borderRadius:8,borderColor:t.heading}} resizeMode="cover"/>
   <Tx style={{fontSize:16,color:t.heading,flex:1}}>{title}</Tx>
   <Tx style={{color:accent,fontSize:22}}>›</Tx>
  </Pressable>
  {index!==null&&<Modal transparent animationType="fade" onRequestClose={dismiss}>
   <View style={{flex:1,justifyContent:'center',alignItems:'center',backgroundColor:'#160A0977'}}>
    <Pressable accessible={false} onPress={dismiss} style={{position:'absolute',inset:0}}/>
    <View accessibilityViewIsModal style={{width:'88%',maxWidth:360,maxHeight:'90%',borderRadius:18,backgroundColor:dark?t.page:'#FFFDF7',...shadow}}
     onTouchStart={({nativeEvent:e})=>{
      const point=e.touches[0]??e;
      start.current=[point.pageX,point.pageY];
     }}
     onTouchMove={({nativeEvent:event})=>{
      const e=event.touches[0]??event;
      const dx=e.pageX-start.current[0];
      if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(e.pageY-start.current[1])*1.5){
       start.current=[];
       setIndex(Math.max(0,Math.min(2,index+(dx<0?1:-1))));
      }
     }}>
     <View style={{flexDirection:'row',alignItems:'center',paddingLeft:20,paddingTop:6}}>
      <Tx style={{flex:1,color:t.heading,fontSize:17}}>{title}</Tx>
      <Pressable accessibilityRole="button" accessibilityLabel={close} onPress={dismiss} style={{padding:12}}>
       <Tx style={{fontSize:23,color:t.benefit}}>×</Tx>
      </Pressable>
     </View>
     <ScrollView style={Platform.OS==='web'?{touchAction:'pan-y'} as import('react-native').ViewStyle:undefined} contentContainerStyle={{alignItems:'center',padding:18,gap:20}}>
      <View testID={'shop-guide-'+step.slot} style={{borderWidth:4,borderColor:'#302B2B',borderRadius:20,...shadow}}>
       <View style={{width:size,height:screenHeight,borderRadius:16,overflow:'hidden'}}>
        <Image key={step.slot} source={source} resizeMode="stretch" onError={onFailure} style={{position:'absolute',left:-offset*size,width:imageWidth,height:screenHeight}}/>
        <View pointerEvents="none" style={{position:'absolute',left:size*x-ringWidth/2,top:screenHeight*y-(step.slot==='open'?7:13),width:ringWidth,height:step.slot==='open'?14:26,borderRadius:13,borderWidth:1.5,borderColor:accent}}/>
       </View>
       <View style={{position:'absolute',top:Math.max(0,Math.min(screenHeight-80,screenHeight*y-(x>.6?96:54))),left:x>.6?size-36:size-28,borderRadius:41,...shadow}}>
        <View style={{width:82,height:82,borderRadius:41,borderWidth:2,borderColor:accent,overflow:'hidden',backgroundColor:t.page}}>
         <Image key={step.slot} source={source} resizeMode="stretch" style={{position:'absolute',width:imageWidth*zoom,height:screenHeight*zoom,left:39-size*zoom*(offset+x),top:39-screenHeight*zoom*y}}/>
        </View>
       </View>
      </View>
      <Tx accessibilityLiveRegion="polite" style={{textAlign:'center',fontSize:15,lineHeight:21,color:t.heading}}>{tx(step.label)}</Tx>
     </ScrollView>
     <View style={{flexDirection:'row',justifyContent:'center',alignItems:'center',paddingBottom:12}}>
      {[0,1,2].map(i=><React.Fragment key={i}>
       {i>0&&<Tx style={{color:t.benefit,fontSize:10}}>····</Tx>}
       <Pressable accessibilityRole="button" accessibilityLabel={tx(steps[Number(sequence[i])-1].label)} accessibilityState={{selected:i===index}} onPress={()=>setIndex(i)} style={{padding:9}}>
        <View style={{width:26,height:26,alignItems:'center',justifyContent:'center',borderRadius:13,borderWidth:1,borderColor:i===index?accent:t.benefit,backgroundColor:i===index?accent:'transparent'}}>
         <Tx style={{fontSize:13,color:i===index?(dark?t.page:'#fff'):t.heading}}>{i+1}</Tx>
        </View>
       </Pressable>
      </React.Fragment>)}
     </View>
    </View>
   </View>
  </Modal>}
 </>;
}
