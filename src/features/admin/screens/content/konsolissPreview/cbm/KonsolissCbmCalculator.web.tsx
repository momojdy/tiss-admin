import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Pressable,Text,useWindowDimensions,View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {calculatorDocument,type CalculatorProps} from './document';

export default function KonsolissCbmCalculator({t,copy,locale,onClose,fallback,previewHeight}:CalculatorProps){
  const frame=useRef<HTMLIFrameElement>(null);
  const {height}=useWindowDimensions(),insets=useSafeAreaInsets();
  const [html]=useState(()=>calculatorDocument(t,copy,locale));
  const [ready,setReady]=useState(false);
  const [failed,setFailed]=useState(false);
  useLayoutEffect(()=>{
    function onMessage(event:MessageEvent){
      if(event.source!==frame.current?.contentWindow)return;
      if(event.data==='konsoliss-cbm-close')onClose();
      else if(event.data==='konsoliss-cbm-ready')setReady(true);
      else if(event.data==='konsoliss-cbm-error')setFailed(true);
      else if(typeof event.data?.link==='string'&&/^https:\/\//i.test(event.data.link))window.open(event.data.link,'_blank','noopener,noreferrer');
    }
    window.addEventListener('message',onMessage);
    return()=>window.removeEventListener('message',onMessage);
  },[onClose]);
  useEffect(()=>{
    if(ready||failed)return;
    const timer=setTimeout(()=>setFailed(true),20000);
    return()=>clearTimeout(timer);
  },[ready,failed]);
  if(failed)return <View style={{paddingHorizontal:24,paddingTop:16}}>{fallback()}<Pressable accessibilityRole="button" onPress={onClose} style={{paddingVertical:12}}><Text style={{color:t.ac}}>{copy['common.back']}</Text></Pressable></View>;
  return <View style={{height:previewHeight??Math.max(170,Math.min(820,height-insets.top-insets.bottom-24)),backgroundColor:t.bg}}>
    <iframe ref={frame} title={copy['calc.heading']||'CBM calculator'} sandbox="allow-scripts" srcDoc={html} style={{height:'100%',width:'100%',border:0,backgroundColor:t.bg}}/>
  </View>;
}
