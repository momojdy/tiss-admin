import {useEffect,useRef,useState,type ComponentType,type Ref} from 'react';
import {ActivityIndicator,AppState,Linking,Platform,Pressable,Text,View,useWindowDimensions,type ViewStyle} from 'react-native';
import {File,Paths} from 'expo-file-system';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {WebView,type WebViewMessageEvent} from 'react-native-webview';
import {calculatorDocument,calculatorCacheKey,minimumDocumentBytes,type CalculatorProps} from './document';

// WebView 14's cross-platform generic resolves the default JSX props to never
// with SDK 58 / TS 6. Keep the actual native component, and explicitly type
// only the common and platform-specific properties this wrapper passes.
type CargoWebViewProps={
 ref:Ref<WebView>; source:{uri:string}; originWhitelist:string[];
 javaScriptEnabled:boolean; domStorageEnabled:boolean; scrollEnabled:boolean;
 onMessage:(event:WebViewMessageEvent)=>void; onError:()=>void;
 onShouldStartLoadWithRequest:(request:{url:string})=>boolean;
 style:ViewStyle; containerStyle:ViewStyle;
} & ({
 allowingReadAccessToURL:string; bounces:boolean; onContentProcessDidTerminate:()=>void;
}|{
 allowFileAccess:boolean; allowFileAccessFromFileURLs:boolean;
 allowUniversalAccessFromFileURLs:boolean; setSupportMultipleWindows:boolean;
 overScrollMode:'never'; onRenderProcessGone:()=>void;
});
const CargoWebView=WebView as unknown as ComponentType<CargoWebViewProps>;

export default function KonsolissCbmCalculator({t,copy,locale,onClose,fallback,previewHeight}:CalculatorProps){
  const view=useRef<WebView>(null);
  const [session]=useState(()=>({t,copy,locale}));
  const [uri,setUri]=useState<string|null>(null);
  const [failed,setFailed]=useState(false);
  const [ready,setReady]=useState(false);
  const {height}=useWindowDimensions(),insets=useSafeAreaInsets();
  const h=previewHeight??Math.max(170,Math.min(820,height-insets.top-insets.bottom-24));
  useEffect(()=>{
    let mounted=true;
    setReady(false);setFailed(false);setUri(null);
    const timer=setTimeout(()=>{
      try {
        // Local file avoids transferring the full asset bundle over the native bridge.
        const {t,copy,locale}=session;
        const file=new File(Paths.cache,calculatorCacheKey(t,copy,locale));
        // Reuse the immutable, content-keyed file. A truncated cache entry is rebuilt.
        if(!file.exists || (file.size??0)<minimumDocumentBytes){
          if(!file.exists)file.create({intermediates:true});
          file.write(calculatorDocument(t,copy,locale));
        }
        if(mounted)setUri(file.uri);
      } catch {if(mounted)setFailed(true);}
    },0);
    return()=>{mounted=false;clearTimeout(timer)};
  },[session]);
  useEffect(()=>{
    if(!uri||ready||failed)return;
    const timer=setTimeout(()=>setFailed(true),20000);
    return()=>clearTimeout(timer);
  },[uri,ready,failed]);
  useEffect(()=>{
    const sub=AppState.addEventListener('change',state=>view.current?.injectJavaScript('window.__cargoPause?.('+String(state!=='active')+');true;'));
    return()=>sub.remove();
  },[]);
  const message=(event:WebViewMessageEvent)=>{
    const data=event.nativeEvent.data;
    if(data==='close'){onClose();return;}
    if(data==='ready'){setReady(true);view.current?.injectJavaScript('window.__cargoPause?.('+String(AppState.currentState!=null&&AppState.currentState!=='active')+');true;');return;}
    if(data==='error'){setFailed(true);return;}
    try{const value=JSON.parse(data);if(typeof value.link==='string'&&/^https:\/\//i.test(value.link))void Linking.openURL(value.link).catch(()=>{});}catch{}
  };
  if(failed)return <View style={{paddingHorizontal:24,paddingTop:16}}>{fallback()}<Pressable accessibilityRole="button" onPress={onClose} style={{paddingVertical:12}}><Text style={{color:t.ac}}>{copy['common.back']}</Text></Pressable></View>;
  return <View style={{height:h,backgroundColor:t.bg}}>
    {uri?(Platform.OS==='ios'?
      <CargoWebView ref={view} source={{uri}} originWhitelist={['file://*','about:blank']} javaScriptEnabled domStorageEnabled={false} scrollEnabled onMessage={message} onError={()=>setFailed(true)} onShouldStartLoadWithRequest={(request:{url:string})=>request.url===uri||request.url==='about:blank'} style={{backgroundColor:t.bg}} containerStyle={{backgroundColor:t.bg}} allowingReadAccessToURL={uri} bounces={false} onContentProcessDidTerminate={()=>setFailed(true)}/>:
      <CargoWebView ref={view} source={{uri}} originWhitelist={['file://*','about:blank']} javaScriptEnabled domStorageEnabled={false} scrollEnabled onMessage={message} onError={()=>setFailed(true)} onShouldStartLoadWithRequest={(request:{url:string})=>request.url===uri||request.url==='about:blank'} style={{backgroundColor:t.bg}} containerStyle={{backgroundColor:t.bg}} allowFileAccess allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false} setSupportMultipleWindows={false} overScrollMode="never" onRenderProcessGone={()=>setFailed(true)}/>):null}
    {!ready&&<View pointerEvents="none" style={{position:'absolute',top:0,bottom:0,left:0,right:0,justifyContent:'center',alignItems:'center',backgroundColor:t.bg}}><ActivityIndicator color={t.ac}/></View>}
  </View>;
}
