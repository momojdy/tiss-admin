/** Phase 2.3: isolated active-channel reads. No source means pending, never a fake empty page. */
import { parseChannelRequest, parseChannelPage, parseChannelError, pendingChannel, type ChannelEntryIdentity, type ChannelRequest, type ChannelResource, type ChannelError } from './homeChannelContract';
import type { HomeChannelId } from './homeChannelSelection';

export type ChannelSource<E extends ChannelEntryIdentity> = Readonly<{
  read:(request:ChannelRequest,signal:AbortSignal)=>Promise<unknown>;
  decodeEntry:(value:unknown)=>E|null;
}>;
export type ChannelSources<E extends ChannelEntryIdentity> = Readonly<Partial<Record<HomeChannelId,ChannelSource<E>>>>;
export const NO_CHANNEL_SOURCES:ChannelSources<ChannelEntryIdentity>=Object.freeze({});
export type ChannelReadContext = Readonly<{scope?:string;marketId?:string;contextRevision?:string;offline?:boolean;navigationRevision?:string}>;
export type ChannelReadPlan<E extends ChannelEntryIdentity> = Readonly<{
  channel:HomeChannelId; scope:string; marketId:string; request:ChannelRequest; source:ChannelSource<E>;
}>;
/** Context revision must be server-issued by the future context service, never synthesized from market or login scope. */
export function planChannelRead<E extends ChannelEntryIdentity>(channel:HomeChannelId,context:ChannelReadContext,sources:ChannelSources<E>):ChannelReadPlan<E>|null {
  const source=Object.prototype.hasOwnProperty.call(sources,channel)?sources[channel]:undefined;
  if(context.offline||!source||!context.scope||!context.marketId||!context.contextRevision)return null;
  const request=parseChannelRequest({v:1,channel,contextRevision:context.contextRevision,limit:20});
  return request?{channel,scope:context.scope,marketId:context.marketId,request,source}:null;
}
export function initialChannelResource<E extends ChannelEntryIdentity>(channel:HomeChannelId,plan:ChannelReadPlan<E>|null):ChannelResource<E>{
  return plan?{channel,contextRevision:plan.request.contextRevision,status:'initialLoading'}:pendingChannel(channel);
}
const localFailure=(retryable:boolean):ChannelError=>({code:retryable?'TEMPORARY_FAILURE':'INVALID_REQUEST',retryable,requestId:'client-channel-read'});
/** One read per activation; dispose is idempotent and aborts even a non-cooperative source. No background retries; the host owns caching. */
export function startChannelRead<E extends ChannelEntryIdentity>(plan:ChannelReadPlan<E>,publish:(resource:ChannelResource<E>)=>void,timeoutMs=10000):()=>void {
  const controller=new AbortController();
  const {channel,request,source}=plan;
  const identity={channel,contextRevision:request.contextRevision};
  let active=true;
  let timer:ReturnType<typeof setTimeout>;
  const finish=(resource:ChannelResource<E>)=>{
    if(!active)return;
    active=false;clearTimeout(timer);publish(resource);
  };
  const failure=(error:ChannelError)=>{
    const unavailable=['AUTH_REQUIRED','FORBIDDEN','MARKET_UNAVAILABLE','CONTEXT_CHANGED','UNAVAILABLE','UPGRADE_REQUIRED'].includes(error.code);
    finish({...identity,status:unavailable?'unavailable':'errorEmpty',error});
  };
  timer=setTimeout(()=>{if(!active)return;controller.abort();failure({...localFailure(true),requestId:'client-channel-timeout'});},timeoutMs);
  publish({...identity,status:'initialLoading'});
  void (async()=>{
    try{
      const raw=await source.read(request,controller.signal);
      if(!active||controller.signal.aborted)return;
      const page=parseChannelPage(raw,request,source.decodeEntry);
      if(!page){failure(parseChannelError(raw)??localFailure(false));return;}
      finish({...identity,status:page.coverage==='partial'?'partial':page.entries.length===0&&!page.hasMore?'empty':'ready',page});
    }catch(error){if(active&&!controller.signal.aborted)failure(parseChannelError(error)??localFailure(true));}
  })();
  return ()=>{if(!active)return;active=false;clearTimeout(timer);controller.abort();};
}
