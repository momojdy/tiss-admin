import { useEffect, useLayoutEffect, useMemo, useRef, type ComponentRef } from 'react';
import { PanResponder, Platform, type Animated, type View } from 'react-native';
import { attachHomeWebCarouselGesture, createHomeCarouselGesture } from './homeGesturePolicy';
/** Stable responder with fresh callbacks and viewport width; cleanup also runs on channel-body remount. */
export function useHomeCarouselGesture(p:Animated.Value,width:number,read:()=>number,onDragActive:(active:boolean)=>void,settle:(target:number)=>void){
 const latest=useRef({width,read,onDragActive,settle});latest.current={width,read,onDragActive,settle};
 const controller=useMemo(()=>createHomeCarouselGesture({
   read:()=>latest.current.read(),write:value=>p.setValue(value),stop:()=>p.stopAnimation(),
   lock:active=>latest.current.onDragActive(active),settle:target=>latest.current.settle(target),width:()=>latest.current.width,
 }),[p]);
 const surfaceRef=useRef<ComponentRef<typeof View>|null>(null);
 useLayoutEffect(()=>{if(Platform.OS!=='web'||!surfaceRef.current)return;return attachHomeWebCarouselGesture(surfaceRef.current as unknown as HTMLElement,controller);},[controller]);
 useEffect(()=>()=>controller.cancel(),[controller]);
 const resetFrame=useRef<ReturnType<typeof requestAnimationFrame>|null>(null);
 const releasePress=()=>{if(resetFrame.current!==null)cancelAnimationFrame(resetFrame.current);resetFrame.current=requestAnimationFrame(()=>{resetFrame.current=null;controller.touchStart();});};
 useEffect(()=>()=>{if(resetFrame.current!==null)cancelAnimationFrame(resetFrame.current);resetFrame.current=null;},[controller]);
 const pan=useMemo(()=>PanResponder.create({
   onStartShouldSetPanResponder:()=>{controller.touchStart();return false;},
   onMoveShouldSetPanResponder:(_e,g)=>controller.shouldClaim(g),
   onPanResponderTerminationRequest:()=>true,
   onPanResponderGrant:()=>controller.begin(),
   onPanResponderMove:(_e,g)=>controller.move(g),
   onPanResponderRelease:(_e,g)=>{controller.release(g);releasePress();},
   onPanResponderTerminate:()=>{controller.terminate();releasePress();},
 }),[controller]);
 return {surfaceRef,panHandlers:Platform.OS==='web'?{}:pan.panHandlers,allowPress:controller.allowPress,touchStart:Platform.OS==='web'?undefined:controller.touchStart};
}
