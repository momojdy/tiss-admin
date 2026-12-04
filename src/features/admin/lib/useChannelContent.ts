import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import type { HomeChannelId } from './homeChannelSelection';
import type { ChannelEntryIdentity, ChannelResource } from './homeChannelContract';
import { initialChannelResource, planChannelRead, startChannelRead, NO_CHANNEL_SOURCES, type ChannelReadContext, type ChannelReadPlan, type ChannelSources } from './homeChannelContent';
import { channelClock, channelRemaining, createChannelCache, makeChannelCacheEntry, type ChannelCacheEntry } from './homeChannelCache';

const securityFailures=['AUTH_REQUIRED','FORBIDDEN','MARKET_UNAVAILABLE','CONTEXT_CHANGED','UPGRADE_REQUIRED'];
/** Host-owned, private active resource + bounded cache. Registry and source identities must be stable while valid. */
export function useChannelContent(channel:HomeChannelId,context:ChannelReadContext={},sources:ChannelSources<ChannelEntryIdentity>=NO_CHANNEL_SOURCES):ChannelResource<ChannelEntryIdentity>{
  const {scope,marketId,contextRevision,offline}=context;
  const [lifecycle,setLifecycle]=useState(()=>({active:AppState.currentState!== 'background'&&AppState.currentState!=='inactive',epoch:0}));
  useEffect(()=>{
    const sub=AppState.addEventListener('change',state=>setLifecycle(prev=>{
      const active=state==='active';return active===prev.active?prev:{active,epoch:prev.epoch+1};
    }));
    return ()=>sub.remove();
  },[]);
  const enabled=!offline&&lifecycle.active;
  const cache=useMemo(()=>createChannelCache<ChannelEntryIdentity>(),[scope,marketId,contextRevision,enabled,lifecycle.epoch,sources]);
  useEffect(()=>()=>cache.clear(),[cache]);
  const source=Object.prototype.hasOwnProperty.call(sources,channel)?sources[channel]:undefined;
  const plan=useMemo(()=>enabled?planChannelRead(channel,{scope,marketId,contextRevision},source?{[channel]:source}:NO_CHANNEL_SOURCES):null,[channel,scope,marketId,contextRevision,source,enabled,lifecycle.epoch,cache]);
  const [revision,setRevision]=useState(0);
  const [snapshot,setSnapshot]=useState<{plan:ChannelReadPlan<ChannelEntryIdentity>;revision:number;resource:ChannelResource<ChannelEntryIdentity>;entry?:ChannelCacheEntry<ChannelEntryIdentity>}|null>(null);
  useEffect(()=>{
    setSnapshot(null);
    if(!plan)return;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const publish=(resource:ChannelResource<ChannelEntryIdentity>,entry?:ChannelCacheEntry<ChannelEntryIdentity>)=>{
      setSnapshot({plan,revision,resource,entry});
      if(entry)timer=setTimeout(()=>setRevision(v=>v+1),Math.max(1,Math.ceil(channelRemaining(entry))));
    };
    const cached=cache.get(plan);
    if(cached){publish(cached.resource,cached);return ()=>clearTimeout(timer);}
    const started=channelClock();
    const dispose=startChannelRead(plan,resource=>{
      if('error' in resource&&securityFailures.includes(resource.error.code))cache.clear();
      if('page' in resource){
        const entry=makeChannelCacheEntry(resource,started);
        if(!entry){publish({channel,contextRevision:plan.request.contextRevision,status:'errorEmpty',error:{code:'TEMPORARY_FAILURE',retryable:true,requestId:resource.page.requestId}});return;}
        cache.put(plan,entry);publish(resource,entry);return;
      }
      publish(resource);
    });
    return ()=>{dispose();clearTimeout(timer);};
  },[plan,cache,revision]);
  if(!plan)return initialChannelResource(channel,null);
  if(snapshot?.plan===plan&&snapshot.revision===revision&&(!snapshot.entry||channelRemaining(snapshot.entry)>0))return snapshot.resource;
  // A fresh hit is visible on the first render of a revisit, before effects, to preserve layout for scroll restoration.
  return cache.peek(plan)?.resource??initialChannelResource(channel,plan);
}
