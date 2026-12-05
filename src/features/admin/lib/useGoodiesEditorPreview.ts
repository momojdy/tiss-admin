import {useEffect,useState} from 'react';
import {AppState} from 'react-native';
import {session,hasServerPermission} from '../state/access';
import {supabase} from './supabase';
import {parseChannelError,pendingChannel,type ChannelResource} from './homeChannelContract';
import {channelClock,channelRemaining,makeChannelCacheEntry,type ChannelCacheEntry} from './homeChannelCache';
import {readGoodiesEditorPage,discoveryFailure} from './homeGoodiesDiscovery';
import type {ListingEntry} from './homeListingContract';

type Resource=ChannelResource<ListingEntry>;
type Snapshot={key:string;resource:Resource;cache?:ChannelCacheEntry<ListingEntry>;requestMs?:number};
/** Real, current, staff-authorized projection; never persisted or published by the editor. */
export function useGoodiesEditorPreview(marketId:string|undefined,enabled:boolean){
 const owner=session.userId,allowed=hasServerPermission('goodies.ops','view');
 const [active,setActive]=useState(AppState.currentState!=='inactive'&&AppState.currentState!=='background');
 const [serial,refresh]=useState(0),[snapshot,setSnapshot]=useState<Snapshot|null>(null),[,wake]=useState(0);
 const key=enabled&&active&&allowed&&owner&&marketId?JSON.stringify([owner,marketId]):'';
 useEffect(()=>{const sub=AppState.addEventListener('change',s=>setActive(s==='active'));return()=>sub.remove();},[]);
 useEffect(()=>{
  if(!key||!marketId)return;
  const controller=new AbortController();let live=true;
  const current=()=>live&&!controller.signal.aborted&&session.userId===owner&&hasServerPermission('goodies.ops','view');
  const started=channelClock(),timer=setTimeout(()=>{
   controller.abort();
   if(live&&session.userId===owner)setSnapshot({key,resource:{channel:'forYou',contextRevision:'unavailable',status:'errorEmpty',error:discoveryFailure()}});
  },10000);
  setSnapshot(previous=>previous?.key===key&&previous.cache&&channelRemaining(previous.cache)>0&&'page' in previous.resource?
   {...previous,resource:{...previous.resource,status:'refreshing'}}:{key,resource:{channel:'forYou',contextRevision:'loading',status:'initialLoading'}});
  void (async()=>{
   try{
    const page=await readGoodiesEditorPage(async(name,args,signal)=>{const {data,error}=await supabase.rpc(name,args).abortSignal(signal);return {data,error};},marketId,controller.signal);
    const resource:Extract<Resource,{page:unknown}>={channel:'forYou',contextRevision:page.contextRevision,status:page.entries.length?'partial':'empty',page};
    const cache=makeChannelCacheEntry(resource,started);
    if(!cache)throw discoveryFailure();
    const requestMs=Math.max(cache.received.wall-started.wall,cache.received.mono-started.mono,0);
    if(current())setSnapshot({key,resource,cache,requestMs});
   }catch(error){
    if(!live||session.userId!==owner)return;
    const failure=parseChannelError(error)??discoveryFailure();
    setSnapshot({key,resource:{channel:'forYou',contextRevision:'unavailable',status:['AUTH_REQUIRED','FORBIDDEN','UNAVAILABLE','MARKET_UNAVAILABLE'].includes(failure.code)?'unavailable':'errorEmpty',error:failure}});
   }finally{clearTimeout(timer);}
  })();
  return()=>{live=false;clearTimeout(timer);controller.abort();};
 },[key,marketId,owner,serial]);
 const current=key&&snapshot?.key===key?snapshot:null;
 useEffect(()=>{
  if(!current?.cache)return;
  const remaining=channelRemaining(current.cache);
  // Renew before half the authority window, reserving extra time for slow reads.
  // Keep the old cards only while their original server/monotonic deadline holds.
  const renewAfter=Math.max(25,Math.floor(Math.min(remaining/2,remaining-2*(current.requestMs??0)-250)));
  const renew=setTimeout(()=>refresh(n=>n+1),renewAfter);
  const expire=setTimeout(()=>wake(n=>n+1),Math.max(1,Math.ceil(remaining)));
  return()=>{clearTimeout(renew);clearTimeout(expire);};
 },[current?.cache]);
 const expired=!!current?.cache&&channelRemaining(current.cache)<=0;
 const resource:Resource=expired?{channel:'forYou',contextRevision:current!.cache!.resource.contextRevision,status:'errorEmpty',error:discoveryFailure('CURSOR_EXPIRED',false)}:current?.resource??pendingChannel('forYou');
 return {resource,refresh:()=>{if(key)refresh(n=>n+1);},busy:resource.status==='initialLoading'||resource.status==='refreshing'};
}
