const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const base=path.join(__dirname,'../src/features/admin/lib');
function load(file,req=()=>{throw Error('unexpected import')}){const m={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(path.join(base,file),'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(req,m,m.exports);return m.exports;}
const c=load('homeGesturePolicy.ts'),g=(dx,dy=0,vx=0,numberActiveTouches=1)=>({dx,dy,vx,numberActiveTouches});
function fixture(width=390,start=0){let value=start;const locks=[],targets=[],writes=[];let stops=0;const gesture=c.createHomeCarouselGesture({read:()=>value,write:v=>{value=v;writes.push(v)},stop:()=>stops++,lock:v=>locks.push(v),settle:v=>{targets.push(v);value=v},width:()=>width});return {gesture,locks,targets,writes,get value(){return value},get stops(){return stops}};}
test('2.8 axis arbitration rejects taps, vertical and diagonal scrolling, multi-touch and invalid coordinates',()=>{
 for(const sample of [g(0),g(6),g(5,100),g(60,60),g(60,55),g(100,0,0,2),g(NaN),g(20,Infinity)])assert.equal(c.claimsHomeCarousel(sample),false);
 for(const sample of [g(7),g(-8),g(-100,20),g(100,-20)])assert.equal(c.claimsHomeCarousel(sample),true);
});
test('2.8 slow deliberate swipes open and close on 320–768pt viewports; taps do not lock',()=>{
 for(const width of [320,375,390,430,768]){const f=fixture(width),h=f.gesture;assert.equal(h.allowPress(),true);assert.deepEqual(f.locks,[]);h.begin();h.move(g(-100));assert.ok(f.value>0&&f.value<1);assert.equal(h.allowPress(),false);h.release(g(-100));assert.equal(f.value,1);assert.deepEqual(f.locks,[true,false]);assert.equal(h.allowPress(),false);h.touchStart();assert.equal(h.allowPress(),true);h.begin();h.move(g(100));h.release(g(100));assert.equal(f.value,0);assert.deepEqual(f.targets,[1,0]);}
});
test('2.8 velocity, direction reversal and clamp use final net displacement instead of accumulated drift',()=>{
 const f=fixture(),h=f.gesture;h.begin();h.move(g(-1000));assert.equal(f.value,1);h.move(g(-20));assert.ok(f.value<.1);h.release(g(-20,0,.7));assert.equal(f.value,0);h.touchStart();h.begin();h.move(g(-12));h.release(g(-12,0,-.6));assert.equal(f.value,1);h.touchStart();h.begin();h.move(g(12));h.release(g(12,0,.6));assert.equal(f.value,0);
});
test('2.8 termination, second finger, duplicate grant/release and cleanup cannot strand vertical scroll lock',()=>{
 const f=fixture(),h=f.gesture;h.begin();h.begin();h.move(g(-50));h.move(g(-50,0,0,2));h.release(g(-100));assert.deepEqual(f.locks,[true,false]);assert.equal(f.targets.length,1);
 h.touchStart();h.begin();h.move(g(-200));h.terminate();assert.deepEqual(f.locks,[true,false,true,false]);h.begin();h.cancel();h.move(g(-100));h.release(g(-100));assert.equal(f.locks.at(-1),false);assert.equal(f.targets.length,2);h.dispose();assert.equal(h.shouldClaim(g(-100)),false);h.begin();assert.equal(f.locks.at(-1),false);
});
test('2.8 shared responder wires real grant/move/release/termination and cleans lock without animation',()=>{
 const f=fixture(),cleanups=[];let config;const frames=new Map();let sequence=0;
 const react={useRef:v=>({current:v}),useMemo:fn=>fn(),useEffect:fn=>cleanups.push(fn())};
 const priorRAF=global.requestAnimationFrame,priorCAF=global.cancelAnimationFrame;global.requestAnimationFrame=fn=>{const id=++sequence;frames.set(id,fn);return id};global.cancelAnimationFrame=id=>frames.delete(id);
 const {useHomeCarouselGesture}=load('useHomeCarouselGesture.ts',name=>name==='react'?react:name==='react-native'?{PanResponder:{create:x=>{config=x;return{panHandlers:x}}}}:name==='./homeGesturePolicy'?c:undefined);
 let progress=0;const locks=[],targets=[];const p={setValue:v=>progress=v,stopAnimation:()=>{}};
 const h=useHomeCarouselGesture(p,320,()=>progress,v=>locks.push(v),v=>targets.push(v));
 assert.equal(config.onStartShouldSetPanResponder(),false);assert.equal(config.onMoveShouldSetPanResponder(null,g(3,40)),false);assert.equal(config.onMoveShouldSetPanResponder(null,g(-100)),true);
 config.onPanResponderGrant();config.onPanResponderMove(null,g(-100));assert.equal(h.allowPress(),false);assert.equal(config.onPanResponderTerminationRequest(),true);config.onPanResponderRelease(null,g(-100));assert.deepEqual(targets,[1]);assert.equal(h.allowPress(),false);for(const fn of frames.values())fn();frames.clear();assert.equal(h.allowPress(),true);config.onStartShouldSetPanResponder();config.onPanResponderGrant();cleanups.forEach(fn=>fn());assert.equal(locks.at(-1),false);assert.deepEqual(targets,[1]);assert.equal(frames.size,0);global.requestAnimationFrame=priorRAF;global.cancelAnimationFrame=priorCAF;
});
