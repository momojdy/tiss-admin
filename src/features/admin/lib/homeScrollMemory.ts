import type { HomeChannelId } from './homeChannelSelection';
/** Durable offsets when supplied with a persistence callback. Offsets are isolated by account, effective market and channel. */
export function homeScrollScope(scope?:string,marketId?:string){return JSON.stringify([scope??null,marketId??null]);}
export function boundedHomeOffset(y:number,contentHeight:number,viewportHeight:number){
  if(!Number.isFinite(y)||!Number.isFinite(contentHeight)||!Number.isFinite(viewportHeight)||viewportHeight<=0||contentHeight<0)return 0;
  return Math.min(Math.max(0,y),Math.max(0,contentHeight-viewportHeight));
}
export function createHomeScrollMemory(seed:Partial<Record<HomeChannelId,number>>={},changed?:(offsets:Partial<Record<HomeChannelId,number>>)=>void){
  let scope:string|undefined,active:symbol|undefined;
  const offsets=new Map<HomeChannelId,number>();
  return {
    activate(nextScope:string,channel:HomeChannelId){
      if(scope!==nextScope){offsets.clear();if(scope===undefined)for(const [key,value] of Object.entries(seed))if(typeof value==='number'&&Number.isFinite(value)&&value>=0)offsets.set(key as HomeChannelId,value);scope=nextScope;}
      const token=Symbol(channel);active=token;
      return {token,desired:offsets.get(channel)??0};
    },
    save(token:symbol,channel:HomeChannelId,y:number,contentHeight:number,viewportHeight:number){
      if(active!==token||!Number.isFinite(y)||!Number.isFinite(contentHeight)||!Number.isFinite(viewportHeight)||viewportHeight<=0||contentHeight<0)return false;
      const next=boundedHomeOffset(y,contentHeight,viewportHeight);if(offsets.get(channel)!==next){offsets.set(channel,next);changed?.(Object.fromEntries(offsets));}return true;
    },
    reset(token:symbol,channel:HomeChannelId){if(active===token){offsets.set(channel,0);changed?.(Object.fromEntries(offsets));}},
    deactivate(token:symbol){if(active===token)active=undefined;},
  };
}
export type HomeScrollMemory=ReturnType<typeof createHomeScrollMemory>;
/** Wait for both native measurements, clamp once, and ignore mount/programmatic events until the restoration frame completes. */
export function createHomeScrollActivation(memory:HomeScrollMemory,scope:string,channel:HomeChannelId,move:(y:number)=>void,schedule:(fn:()=>void)=>()=>void,retryGrowingContent=false){
  const {token,desired}=memory.activate(scope,channel);
  let viewport=0,content=-1,alive=true,restored=false,recording=false,cancel:(()=>void)|undefined;
  const restore=()=>{
    if(!alive||restored||viewport<=0||content<0)return;
    cancel?.();
    cancel=schedule(()=>{
      if(!alive||restored)return;
      const target=boundedHomeOffset(desired,content,viewport);
      restored=!retryGrowingContent||target>=desired;
      move(target);
      if(restored)cancel=schedule(()=>{if(alive)recording=true;});
    });
  };
  return {
    layout(height:number){if(Number.isFinite(height)&&height>0){viewport=height;restore();}},
    content(height:number){if(Number.isFinite(height)&&height>=0){content=height;restore();}},
    scroll(y:number){if(alive&&recording)memory.save(token,channel,y,content,viewport);},
    userScroll(y:number){if(!alive||viewport<=0||content<0)return;cancel?.();restored=true;recording=true;memory.save(token,channel,y,content,viewport);},
    returnToTop(){if(!alive)return;cancel?.();restored=true;recording=false;memory.reset(token,channel);move(0);cancel=schedule(()=>{if(alive)recording=true;});},
    dispose(){alive=false;cancel?.();memory.deactivate(token);},
  };
}
