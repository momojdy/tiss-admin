import React,{useLayoutEffect,useRef,type ReactNode,type ComponentRef} from 'react';
import {ScrollView,type ScrollViewProps} from 'react-native';
import {createHomeScrollActivation,createHomeScrollMemory,type HomeScrollMemory} from './homeScrollMemory';
import type {HomeChannelId} from './homeChannelSelection';

type Props=Pick<ScrollViewProps,'scrollEnabled'|'showsVerticalScrollIndicator'|'contentContainerStyle'> & {scope:string;channel:HomeChannelId;children:ReactNode};
/** Only the vertical body remounts, isolating native momentum from an outgoing channel. Header and bottom navigation remain mounted. */
export function HomeChannelScrollView({scope,channel,children,...props}:Props){
  const memory=useRef<HomeScrollMemory|null>(null);
  if(!memory.current)memory.current=createHomeScrollMemory();
  return <ScrollBody key={JSON.stringify([scope,channel])} memory={memory.current} scope={scope} channel={channel} {...props}>{children}</ScrollBody>;
}
function ScrollBody({scope,channel,memory,children,...props}:Props & {memory:HomeScrollMemory}){
  const ref=useRef<ComponentRef<typeof ScrollView>>(null);
  const activation=useRef<ReturnType<typeof createHomeScrollActivation>|null>(null);
  const metrics=useRef({viewport:0,content:-1});
  useLayoutEffect(()=>{
    const current=createHomeScrollActivation(memory,scope,channel,y=>ref.current?.scrollTo({x:0,y,animated:false}),fn=>{
      const frame=requestAnimationFrame(fn);return ()=>cancelAnimationFrame(frame);
    });
    activation.current=current;
    current.layout(metrics.current.viewport);current.content(metrics.current.content);
    return ()=>{activation.current=null;current.dispose();};
  },[memory,scope,channel]);
  return <ScrollView {...props} testID="home-channel-body" ref={ref} directionalLockEnabled nestedScrollEnabled keyboardShouldPersistTaps="handled" scrollEventThrottle={16}
    onLayout={event=>{metrics.current.viewport=event.nativeEvent.layout.height;activation.current?.layout(metrics.current.viewport);}}
    onContentSizeChange={(_width,height)=>{metrics.current.content=height;activation.current?.content(height);}}
    onScroll={event=>activation.current?.scroll(event.nativeEvent.contentOffset.y)}
    onScrollBeginDrag={event=>activation.current?.userScroll(event.nativeEvent.contentOffset.y)}
    onScrollEndDrag={event=>activation.current?.scroll(event.nativeEvent.contentOffset.y)}
    onMomentumScrollEnd={event=>activation.current?.scroll(event.nativeEvent.contentOffset.y)}>
    {children}
  </ScrollView>;
}
