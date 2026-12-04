import { useEffect, useMemo, useState } from 'react';
import type { HomeChannelId } from './homeChannelSelection';
import type { ChannelEntryIdentity, ChannelResource } from './homeChannelContract';
import { initialChannelResource, planChannelRead, startChannelRead, NO_CHANNEL_SOURCES, type ChannelReadContext, type ChannelReadPlan, type ChannelSources } from './homeChannelContent';

/** Active-only resource. Changes invalidate the visible snapshot synchronously, before effect cleanup. */
export function useChannelContent(channel:HomeChannelId,context:ChannelReadContext={},sources:ChannelSources<ChannelEntryIdentity>=NO_CHANNEL_SOURCES):ChannelResource<ChannelEntryIdentity>{
  const {scope,marketId,contextRevision}=context;
  const source=Object.prototype.hasOwnProperty.call(sources,channel)?sources[channel]:undefined;
  const plan=useMemo(()=>planChannelRead(channel,{scope,marketId,contextRevision},source?{[channel]:source}:NO_CHANNEL_SOURCES),[channel,scope,marketId,contextRevision,source]);
  const [snapshot,setSnapshot]=useState<{plan:ChannelReadPlan<ChannelEntryIdentity>;resource:ChannelResource<ChannelEntryIdentity>}|null>(null);
  useEffect(()=>{
    setSnapshot(null);
    if(!plan)return;
    return startChannelRead(plan,resource=>setSnapshot({plan,resource}));
  },[plan]);
  return plan&&snapshot?.plan===plan?snapshot.resource:initialChannelResource(channel,plan);
}
