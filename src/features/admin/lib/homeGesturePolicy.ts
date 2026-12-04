/** Shared horizontal shortcut-gesture policy. Values are logical points, velocity is points/ms. */
export type HomeGestureSample=Readonly<{dx:number;dy:number;vx:number;numberActiveTouches?:number}>;
const clamp=(v:number)=>Math.min(1,Math.max(0,Number.isFinite(v)?v:0));
export function claimsHomeCarousel(g:HomeGestureSample){
  return (g.numberActiveTouches??1)===1&&Number.isFinite(g.dx)&&Number.isFinite(g.dy)&&Math.abs(g.dx)>6&&Math.abs(g.dx)>Math.abs(g.dy)*1.2;
}
export function homeCarouselDistance(width:number){return Math.max(120,(Number.isFinite(width)&&width>0?width:390)*0.78);}
export function homeCarouselProgress(start:number,dx:number,width:number){return clamp(clamp(start)-(Number.isFinite(dx)?dx:0)/homeCarouselDistance(width));}
export function homeCarouselTarget(progress:number,g:HomeGestureSample,width:number):0|1{
  const distance=Math.max(32,Math.min(100,homeCarouselDistance(width)*0.28));
  if(Number.isFinite(g.vx)&&Math.abs(g.vx)>0.2&&Math.abs(g.dx)>6&&Math.sign(g.dx)===Math.sign(g.vx))return g.vx<0?1:0;
  if(Number.isFinite(g.dx)&&Math.abs(g.dx)>=distance)return g.dx<0?1:0;
  return clamp(progress)>=0.5?1:0;
}
/** A tap never acquires the lock. Only the granted one-finger horizontal drag may mutate progress. */
export function createHomeCarouselGesture(io:{read:()=>number;write:(value:number)=>void;stop:()=>void;lock:(active:boolean)=>void;settle:(target:0|1)=>void;width:()=>number}){
  let active=false,blocked=false,start=0,disposed=false;
  const finish=(g?:HomeGestureSample)=>{
    if(!active)return;
    active=false;io.lock(false);
    io.settle(g?homeCarouselTarget(io.read(),g,io.width()):clamp(io.read())>=0.5?1:0);
  };
  return {
    shouldClaim(g:HomeGestureSample){return !disposed&&!active&&claimsHomeCarousel(g);},
    begin(){if(disposed||active)return;io.stop();start=clamp(io.read());active=true;blocked=true;io.lock(true);},
    move(g:HomeGestureSample){if(disposed||!active)return;if((g.numberActiveTouches??1)>1){finish();return;}io.write(homeCarouselProgress(start,g.dx,io.width()));},
    release(g:HomeGestureSample){if(!disposed)finish(g);},
    terminate(){if(!disposed)finish();},
    // New touch clears the previous drag's tap suppression. Accessibility activation is not a drag.
    touchStart(){if(!active)blocked=false;},
    allowPress(){return !disposed&&!active&&!blocked;},
    cancel(){active=false;blocked=false;io.lock(false);},
    dispose(){if(disposed)return;disposed=true;active=false;blocked=false;io.lock(false);},
  };
}
