import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { HomeChannelId } from './homeChannelSelection';
import type { ChannelEntryIdentity, ChannelResource } from './homeChannelContract';
import { initialChannelResource, planChannelRead, startChannelRead, NO_CHANNEL_SOURCES, type ChannelReadContext, type ChannelReadPlan, type ChannelSources } from './homeChannelContent';
import { channelClock, channelRemaining, createChannelCache, makeChannelCacheEntry, type ChannelCacheEntry } from './homeChannelCache';
import { canRefreshChannel, canRetryChannel, canRetainOnFailure, isChannelSecurityFailure, retainChannelPage, retryDelayMs } from './homeChannelRecovery';

type Entry=ChannelCacheEntry<ChannelEntryIdentity>;
type Plan=ChannelReadPlan<ChannelEntryIdentity>;
type Resource=ChannelResource<ChannelEntryIdentity>;
type Failure=Extract<Resource,{status:'errorEmpty'|'unavailable'}>;
type Snapshot={plan:Plan;revision:number;resource:Resource;entry?:Entry;retryAt?:number};
export type ChannelContentController={resource:Resource;retry?:()=>void;refresh?:()=>void;retryBlocked:boolean};

/** Host-owned resource, explicit single-flight retry/refresh, and bounded session cache. */
export function useChannelContent(channel:HomeChannelId,context:ChannelReadContext={},sources:ChannelSources<ChannelEntryIdentity>=NO_CHANNEL_SOURCES):ChannelContentController{
  const {scope,marketId,contextRevision,offline,navigationRevision}=context;
  const [lifecycle,setLifecycle]=useState(()=>({active:AppState.currentState!=='background'&&AppState.currentState!=='inactive',epoch:0}));
  useEffect(()=>{
    const sub=AppState.addEventListener('change',state=>setLifecycle(prev=>{
      const active=state==='active';return active===prev.active?prev:{active,epoch:prev.epoch+1};
    }));
    return ()=>sub.remove();
  },[]);
  const enabled=!offline&&lifecycle.active;
  const cache=useMemo(()=>createChannelCache<ChannelEntryIdentity>(),[scope,marketId,contextRevision,enabled,lifecycle.epoch,sources,navigationRevision]);
  const delays=useMemo(()=>new Map<HomeChannelId,{resource:Failure;retryAt:number}>(),[cache]);
  useEffect(()=>()=>{cache.clear();delays.clear();},[cache,delays]);
  const source=Object.prototype.hasOwnProperty.call(sources,channel)?sources[channel]:undefined;
  const plan=useMemo(()=>enabled?planChannelRead(channel,{scope,marketId,contextRevision},source?{[channel]:source}:NO_CHANNEL_SOURCES):null,[channel,scope,marketId,contextRevision,source,enabled,lifecycle.epoch,cache]);
  const [revision,setRevision]=useState(0);
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const [,wake]=useState(0);
  const manual=useRef<{plan:Plan;revision:number;entry?:Entry}|null>(null);
  const committedAction=useRef<symbol|null>(null);
  useEffect(()=>{
    setSnapshot(null);
    if(!plan)return;
    const command=manual.current?.plan===plan&&manual.current.revision===revision?manual.current:null;
    manual.current=null;
    let expiry:ReturnType<typeof setTimeout>|undefined,cooldown:ReturnType<typeof setTimeout>|undefined;
    const clearTimers=()=>{clearTimeout(expiry);clearTimeout(cooldown);};
    const publish=(resource:Resource,entry?:Entry,retryAt?:number)=>{
      clearTimers();
      setSnapshot({plan,revision,resource,entry,retryAt});
      if(entry)expiry=setTimeout(()=>{
        if(resource.status==='refreshing'||resource.status==='errorWithData')setSnapshot(previous=>previous?.plan===plan&&previous.revision===revision&&previous.resource===resource?{plan,revision,resource:resource.status==='errorWithData'?{channel,contextRevision:plan.request.contextRevision,status:'errorEmpty',error:resource.error}:initialChannelResource(channel,plan),retryAt}:previous);
        else setRevision(v=>v+1);
      },Math.max(1,Math.ceil(channelRemaining(entry))));
      if(retryAt!==undefined&&retryAt>channelClock().mono)cooldown=setTimeout(()=>wake(v=>v+1),Math.ceil(retryAt-channelClock().mono));
    };
    const delay=delays.get(channel);
    if(delay&&channelClock().mono<delay.retryAt){publish(delay.resource,undefined,delay.retryAt);return clearTimers;}
    delays.delete(channel);
    const cached=command?undefined:cache.get(plan);
    if(cached){publish(cached.resource,cached);return clearTimers;}
    if(command)cache.drop(plan);
    const retained=retainChannelPage(command?.entry,channelClock());
    const started=channelClock();
    const dispose=startChannelRead(plan,resource=>{
      if(resource.status==='initialLoading'&&retained){
        publish({channel,contextRevision:plan.request.contextRevision,status:'refreshing',page:retained.resource.page},retained);return;
      }
      if('error' in resource){
        cache.drop(plan);
        if(isChannelSecurityFailure(resource.error))cache.clear();
        const retryAt=channelClock().mono+retryDelayMs(resource.error);
        if(retryAt>channelClock().mono&& (resource.status==='errorEmpty'||resource.status==='unavailable'))delays.set(channel,{resource,retryAt});
        const keep=canRetainOnFailure(resource.error)?retainChannelPage(retained,channelClock()):undefined;
        if(keep){publish({channel,contextRevision:plan.request.contextRevision,status:'errorWithData',page:keep.resource.page,error:resource.error},keep,retryAt);return;}
        publish(resource,undefined,retryAt);return;
      }
      if('page' in resource){
        const entry=makeChannelCacheEntry(resource,started);
        if(!entry){publish({channel,contextRevision:plan.request.contextRevision,status:'errorEmpty',error:{code:'TEMPORARY_FAILURE',retryable:true,requestId:resource.page.requestId}});return;}
        cache.put(plan,entry);publish(resource,entry);return;
      }
      publish(resource);
    });
    return ()=>{dispose();clearTimers();};
  },[plan,cache,revision,delays]);
  const current=plan&&snapshot?.plan===plan&&snapshot.revision===revision?snapshot:null;
  let resource:Resource=initialChannelResource(channel,plan);
  let entry:Entry|undefined;
  if(current){
    if(!current.entry||channelRemaining(current.entry)>0){resource=current.resource;entry=current.entry;}
    else if(current.resource.status==='errorWithData')resource={channel,contextRevision:plan!.request.contextRevision,status:'errorEmpty',error:current.resource.error};
  }else if(plan){
    const command=manual.current?.plan===plan&&manual.current.revision===revision?manual.current:null;
    entry=command?retainChannelPage(command.entry,channelClock()):cache.peek(plan);
    if(entry)resource=command?{channel,contextRevision:plan.request.contextRevision,status:'refreshing',page:entry.resource.page}:entry.resource;
  }
  const retryable='error' in resource&&canRetryChannel(resource.error);
  const retryBlocked=retryable&&current?.retryAt!==undefined&&channelClock().mono<current.retryAt;
  const refreshable=canRefreshChannel(resource);
  // A callback from a prior committed render or double tap must not restart a request.
  const token=Symbol('channel-action');
  useLayoutEffect(()=>{committedAction.current=token;return ()=>{if(committedAction.current===token)committedAction.current=null;};});
  const requestAgain=()=>{
    if(!plan||committedAction.current!==token||retryBlocked||(!retryable&&!refreshable))return;
    committedAction.current=null;
    manual.current={plan,revision:revision+1,entry:retainChannelPage(entry,channelClock())};
    setRevision(v=>v+1);
  };
  return {resource,retry:retryable?requestAgain:undefined,refresh:refreshable?requestAgain:undefined,retryBlocked};
}
