import React,{useEffect,useLayoutEffect,useRef,useState,type ReactNode,type ComponentRef} from 'react';
import {ScrollView,Platform,type ScrollViewProps} from 'react-native';
import {HomePullSurface,type HomePullBinding} from './HomePullSurface';
import {createHomeScrollActivation,createHomeScrollMemory,type HomeScrollMemory} from './homeScrollMemory';
import {nearShoppingEnd} from './shoppingScroll';
import {loadContinuity,storeContinuity} from './shopperContinuity';
import type {HomeChannelId} from './homeChannelSelection';

type Props=Pick<ScrollViewProps,'scrollEnabled'|'showsVerticalScrollIndicator'|'contentContainerStyle'> & {scope:string;channel:HomeChannelId;persistKey?:string;children:ReactNode;suspended?:boolean;topRequest?:number;onNearEnd?:()=>void;pull?:HomePullBinding};
/** Only the vertical body remounts, isolating native momentum from an outgoing channel. Header and bottom navigation remain mounted. */
export function HomeChannelScrollView({scope,channel,children,suspended=false,persistKey,...props}:Props){
  const memory=useRef<HomeScrollMemory|null>(null);
  if(!memory.current)memory.current=createHomeScrollMemory();
  if(persistKey)return <PersistentHomeChannelScrollView key={persistKey} persistKey={persistKey} scope={scope} channel={channel} suspended={suspended} {...props}>{children}</PersistentHomeChannelScrollView>;
  if(suspended)return null;
  return <ScrollBody key={JSON.stringify([scope,channel])} memory={memory.current} scope={scope} channel={channel} {...props}>{children}</ScrollBody>;
}
function PersistentHomeChannelScrollView({scope,channel,children,suspended=false,persistKey,...props}:Props){
  const [snapshot,setSnapshot]=useState<{key?:string;memory:HomeScrollMemory}>();
  useEffect(()=>{let alive=true;let timer:ReturnType<typeof setTimeout>|undefined;let pending:Partial<Record<HomeChannelId,number>>|undefined;
    const flush=()=>{if(timer)clearTimeout(timer);timer=undefined;if(persistKey&&pending){void storeContinuity(persistKey,pending).catch(()=>{});pending=undefined;}};
    let initialized=false;const init=(seed:Partial<Record<HomeChannelId,number>>={})=>{if(alive&&!initialized){initialized=true;setSnapshot({key:persistKey,memory:createHomeScrollMemory(seed,rows=>{pending=rows;if(!timer)timer=setTimeout(flush,250);})});}};
    const deadline=setTimeout(()=>init(),1500);
    if(persistKey)void loadContinuity<Partial<Record<HomeChannelId,number>>>(persistKey).then(rows=>init(rows&&typeof rows==='object'?rows:{})).finally(()=>clearTimeout(deadline));else {clearTimeout(deadline);init();}
    return()=>{alive=false;clearTimeout(deadline);flush();};
  },[persistKey]);
  if(!snapshot||snapshot.key!==persistKey)return null;
  // No hidden image-heavy native scroll tree. Keep only the scope/channel
  // offset memory, and restore the exact original body on return.
  if(suspended)return null;
  return <ScrollBody key={JSON.stringify([scope,channel])} memory={snapshot.memory} persistKey={persistKey} scope={scope} channel={channel} {...props}>{children}</ScrollBody>;
}
function ScrollBody({scope,channel,memory,children,topRequest,onNearEnd,pull,persistKey,...props}:Props & {memory:HomeScrollMemory}){
  const ref=useRef<ComponentRef<typeof ScrollView>>(null);
  const offset=useRef(Number.POSITIVE_INFINITY),reportOffset=useRef<((y:number)=>void)|null>(null);
  const updateOffset=(y:number)=>{offset.current=y;reportOffset.current?.(y);};
  const activation=useRef<ReturnType<typeof createHomeScrollActivation>|null>(null);
  const metrics=useRef({viewport:0,content:-1});
  const handledTopRequest=useRef(topRequest);
  useLayoutEffect(()=>{
    const current=createHomeScrollActivation(memory,scope,channel,y=>{updateOffset(y);ref.current?.scrollTo({x:0,y,animated:false});},fn=>{
      const frame=requestAnimationFrame(fn);return ()=>cancelAnimationFrame(frame);
    },!!persistKey);
    activation.current=current;
    current.layout(metrics.current.viewport);current.content(metrics.current.content);
    return ()=>{activation.current=null;current.dispose();};
  },[memory,scope,channel]);
  useLayoutEffect(()=>{
    if(handledTopRequest.current===topRequest)return;
    handledTopRequest.current=topRequest;
    activation.current?.returnToTop();
  },[topRequest]);
  const body=<ScrollView {...props} testID="home-channel-body" ref={ref} bounces={!pull} overScrollMode={pull?'never':'auto'} directionalLockEnabled nestedScrollEnabled keyboardShouldPersistTaps="handled" scrollEventThrottle={16}
    onLayout={event=>{metrics.current.viewport=event.nativeEvent.layout.height;activation.current?.layout(metrics.current.viewport);}}
    onContentSizeChange={(_width,height)=>{metrics.current.content=height;activation.current?.content(height);}}
    onScroll={event=>{updateOffset(event.nativeEvent.contentOffset.y);activation.current?.scroll(event.nativeEvent.contentOffset.y);if(onNearEnd&&nearShoppingEnd(event.nativeEvent))onNearEnd();}}
    onScrollBeginDrag={event=>{updateOffset(event.nativeEvent.contentOffset.y);activation.current?.userScroll(event.nativeEvent.contentOffset.y);}}
    onScrollEndDrag={event=>{updateOffset(event.nativeEvent.contentOffset.y);activation.current?.scroll(event.nativeEvent.contentOffset.y);}}
    onMomentumScrollEnd={event=>{updateOffset(event.nativeEvent.contentOffset.y);activation.current?.scroll(event.nativeEvent.contentOffset.y);}}>
    {children}
  </ScrollView>;
  return pull&&Platform.OS!=='web'?<HomePullSurface pull={pull} offsetRef={offset} reportOffsetRef={reportOffset}>{body}</HomePullSurface>:body;
}
