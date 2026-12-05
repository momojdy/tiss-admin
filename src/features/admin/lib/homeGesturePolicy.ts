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
/** A DOM-local pointer lifecycle for React Native Web. Unlike the global responder history,
 * it is recreated on each Home mount. The exact shared arbitration/settlement policy still
 * owns progress. Browser vertical pan is allowed; only a claimed horizontal drag is captured.
 */
export function attachHomeWebCarouselGesture(surface:HTMLElement,controller:ReturnType<typeof createHomeCarouselGesture>){
  const host=surface.ownerDocument.defaultView;
  if(!host)return ()=>controller.cancel();
  const previousTouchAction=surface.style.touchAction;
  surface.style.touchAction='pan-y';
  type Contact={id:number;x:number;y:number;lastX:number;lastAt:number;lastVelocity:number;claimed:boolean};
  let contact:Contact|null=null,suppressClick=false;
  const sample=(c:Contact,e:PointerEvent):HomeGestureSample=>{
    const dt=e.timeStamp-c.lastAt,delta=e.clientX-c.lastX;
    if(dt>0&&delta!==0)c.lastVelocity=delta/dt;
    else if(dt>120)c.lastVelocity=0;
    c.lastX=e.clientX;c.lastAt=e.timeStamp;
    return {dx:e.clientX-c.x,dy:e.clientY-c.y,vx:c.lastVelocity,numberActiveTouches:1};
  };
  const finish=(e?:PointerEvent)=>{
    const c=contact;if(!c)return;
    contact=null;
    if(c.claimed){suppressClick=true;if(e)controller.release(sample(c,e));else controller.terminate();}
    if(surface.hasPointerCapture?.(c.id))try{surface.releasePointerCapture(c.id);}catch{/* already released */}
  };
  const second=(e:PointerEvent)=>{if(contact&&contact.id!==e.pointerId){suppressClick=true;finish();}};
  const down=(e:PointerEvent)=>{
    if(e.isPrimary===false||(e.pointerType==='mouse'&&e.button!==0)||contact)return;
    suppressClick=false;controller.touchStart();
    contact={id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastAt:e.timeStamp,lastVelocity:0,claimed:false};
  };
  const move=(e:PointerEvent)=>{
    const c=contact;if(!c||c.id!==e.pointerId)return;
    const g=sample(c,e);
    if(!c.claimed&&controller.shouldClaim(g)){
      controller.begin();c.claimed=true;suppressClick=true;
      try{surface.setPointerCapture(e.pointerId);}catch{/* window listeners still own the active contact */}
    }
    if(c.claimed){if(e.cancelable)e.preventDefault();controller.move(g);}
  };
  const up=(e:PointerEvent)=>{if(contact?.id===e.pointerId)finish(e);};
  const cancel=(e:PointerEvent)=>{if(contact?.id===e.pointerId){suppressClick=true;finish();}};
  const lost=(e:PointerEvent)=>{if(e.target===surface&&contact?.id===e.pointerId)cancel(e);};
  const key=(e:KeyboardEvent)=>{if(!contact&&(e.key==='Enter'||e.key===' ')){suppressClick=false;controller.touchStart();}};
  const click=(e:MouseEvent)=>{
    if(e.detail===0&&!contact){suppressClick=false;controller.touchStart();}
    if(suppressClick||!controller.allowPress()){e.preventDefault();e.stopImmediatePropagation();suppressClick=false;controller.touchStart();}
  };
  surface.addEventListener('pointerdown',down,true);
  host.addEventListener('pointerdown',second,true);
  host.addEventListener('pointermove',move,{capture:true,passive:false});
  host.addEventListener('pointerup',up,true);host.addEventListener('pointercancel',cancel,true);
  surface.addEventListener('lostpointercapture',lost,true);
  surface.addEventListener('keydown',key,true);surface.addEventListener('click',click,true);
  return ()=>{
    const c=contact;contact=null;
    surface.removeEventListener('pointerdown',down,true);host.removeEventListener('pointerdown',second,true);
    host.removeEventListener('pointermove',move,true);host.removeEventListener('pointerup',up,true);host.removeEventListener('pointercancel',cancel,true);
    surface.removeEventListener('lostpointercapture',lost,true);surface.removeEventListener('keydown',key,true);surface.removeEventListener('click',click,true);
    if(c&&surface.hasPointerCapture?.(c.id))try{surface.releasePointerCapture(c.id);}catch{/* already released */}
    surface.style.touchAction=previousTouchAction;controller.cancel();
  };
}
