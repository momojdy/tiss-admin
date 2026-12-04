/** Phase 2.5: bounded session-local cache for validated initial pages. Never an eligibility authority. */
import type { ChannelEntryIdentity, ChannelResource } from './homeChannelContract';
import type { ChannelReadPlan } from './homeChannelContent';

export const CHANNEL_CACHE_TTL_MS=60000;
export const CHANNEL_CACHE_MAX_PAGES=4;
export type ChannelClock=Readonly<{wall:number;mono:number}>;
export function channelClock():ChannelClock{return {wall:Date.now(),mono:typeof performance!=='undefined'?performance.now():Date.now()};}
export type ChannelPageResource<E extends ChannelEntryIdentity>=Extract<ChannelResource<E>,{page:unknown}>;
export type ChannelCacheEntry<E extends ChannelEntryIdentity>=Readonly<{resource:ChannelPageResource<E>;received:ChannelClock;expiresWall:number;expiresMono:number}>;
export function channelRemaining<E extends ChannelEntryIdentity>(entry:ChannelCacheEntry<E>,now=channelClock()):number{
  if(now.wall<entry.received.wall||now.mono<entry.received.mono)return 0;
  return Math.max(0,Math.min(entry.expiresWall-now.wall,entry.expiresMono-now.mono));
}
/** Server lifetime is capped locally and reduced by request elapsed time. Absolute expiry is an additional conservative guard. */
export function makeChannelCacheEntry<E extends ChannelEntryIdentity>(resource:ChannelPageResource<E>,started:ChannelClock,received=channelClock()):ChannelCacheEntry<E>|null{
  const elapsed=Math.max(received.wall-started.wall,received.mono-started.mono,0);
  const absolute=Date.parse(resource.page.validUntil);
  const ttl=Math.min(CHANNEL_CACHE_TTL_MS,absolute-Date.parse(resource.page.serverTime)-elapsed,absolute-received.wall);
  if(received.wall<started.wall||received.mono<started.mono||!Number.isFinite(ttl)||ttl<=0)return null;
  return {resource,received,expiresWall:received.wall+ttl,expiresMono:received.mono+ttl};
}
function key<E extends ChannelEntryIdentity>(plan:ChannelReadPlan<E>){
  const r=plan.request;
  return JSON.stringify([plan.scope,plan.marketId,r.contextRevision,r.v,r.channel,r.limit,r.cursor??null,[...(r.filters?.categoryIds??[])].sort(),[...(r.filters?.features??[])].sort()]);
}
export function createChannelCache<E extends ChannelEntryIdentity>(){
  const pages=new Map<string,{source:ChannelReadPlan<E>['source'];entry:ChannelCacheEntry<E>}>();
  const peek=(plan:ChannelReadPlan<E>,now=channelClock())=>{
    const item=pages.get(key(plan));
    return item&&item.source===plan.source&&channelRemaining(item.entry,now)>0?item.entry:undefined;
  };
  return {
    peek,
    get(plan:ChannelReadPlan<E>,now=channelClock()){
      const k=key(plan),entry=peek(plan,now);pages.delete(k);
      if(entry)pages.set(k,{source:plan.source,entry});return entry;
    },
    put(plan:ChannelReadPlan<E>,entry:ChannelCacheEntry<E>,now=channelClock()){
      const k=key(plan);pages.delete(k);
      const r=entry.resource,p=r.page;
      if(plan.request.cursor!==undefined||(r.status!=='ready'&&r.status!=='empty')||p.coverage!=='complete'||p.channel!==plan.channel||p.contextRevision!==plan.request.contextRevision||p.entries.length>plan.request.limit||channelRemaining(entry,now)<=0)return false;
      for(const [k,item] of pages)if(channelRemaining(item.entry,now)<=0)pages.delete(k);
      pages.set(k,{source:plan.source,entry});
      while(pages.size>CHANNEL_CACHE_MAX_PAGES){const oldest=pages.keys().next();if(oldest.done)break;pages.delete(oldest.value);}
      return true;
    },
    drop(plan:ChannelReadPlan<E>){pages.delete(key(plan));},
    clear(){pages.clear();},
    get size(){return pages.size;},
  };
}
