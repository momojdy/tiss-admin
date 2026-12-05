const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const base=path.join(__dirname,'../src/features/admin'),market='30000000-0000-4000-8000-000000000001',id='10000000-0000-4000-8000-000000000001';
const tick=()=>new Promise(setImmediate);
const compile=(file,req,extra={})=>{const m={exports:{}};new Function('require','module','exports',...Object.keys(extra),ts.transpileModule(fs.readFileSync(path.join(base,file),'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText)(req,m,m.exports,...Object.values(extra));return m.exports;};
function page(now){const at=new Date(now).toISOString(),until=new Date(now+5000).toISOString(),ref={feature:'goodies',kind:'product',sourceId:id};return {v:1,channel:'forYou',requestId:'fixture',contextRevision:'a'.repeat(64),generation:'70000000-0000-4000-8000-000000000101',serverTime:at,validUntil:until,entries:[{type:'listing',entryId:JSON.stringify(['goodies','product',id]),listing:{ref,sourceRevision:'b'.repeat(64),title:'Source fixture',categoryIds:[],merchant:{publicId:'original-store',displayName:'Source merchant'},media:[],price:{kind:'exact',amount:{minor:'100',currency:'USD',exponent:2},unit:'item',observedAt:at,indicative:false},availability:'available',marketIds:[market],sourceUpdatedAt:at,observedAt:at,validUntil:until,target:{type:'listing',ref}}}],nextCursor:null,hasMore:false,coverage:'partial'};}
function harness(){
 let clock=Date.now(),index=0,queued=[],allowed=true,next,marketId=market,enabled=true;const slots=[],effects=[],timers=new Map(),listeners=[],calls=[];let timerId=0;
 const owner={userId:'staff-fixture'},DateClock=class extends Date{static now(){return clock}};
 const react={useState(value){const i=index++;if(!slots[i])slots[i]={value:typeof value==='function'?value():value};return [slots[i].value,n=>slots[i].value=typeof n==='function'?n(slots[i].value):n]},useEffect(fn,deps){const i=index++,old=effects[i];if(!old||deps.some((v,j)=>v!==old.deps[j]))queued.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:fn()}})}};
 const client={rpc(name,args){return {abortSignal(signal){calls.push({name,args,signal});return next??Promise.resolve({data:page(clock),error:null})}}}};
 const modules=new Map(),req=name=>{
  if(name==='react')return react;if(name==='react-native')return {AppState:{currentState:'active',addEventListener(_,fn){listeners.push(fn);return {remove(){}}}}};
  if(name==='../state/access')return {session:owner,hasServerPermission:()=>allowed};if(name==='./supabase')return {supabase:client};
  const file='lib/'+name.slice(2)+'.ts';if(!modules.has(file))modules.set(file,compile(file,req,{Date:DateClock,performance:{now:()=>clock}}));return modules.get(file);
 };
 const hook=compile('lib/useGoodiesEditorPreview.ts',req,{setTimeout:(fn,ms)=>{const n=++timerId;timers.set(n,{at:clock+ms,fn});return n},clearTimeout:n=>timers.delete(n)}).useGoodiesEditorPreview;
 const render=()=>{index=0;queued=[];const out=hook(marketId,enabled);queued.forEach(fn=>fn());return out};
 return {render,calls,now:()=>clock,nextTimerIn:()=>Math.min(...[...timers.values()].map(t=>t.at-clock)),settle:async()=>{render();await tick();return render()},defer(p){next=p},advance(ms){clock+=ms;const due=[...timers].filter(([,v])=>v.at<=clock);for(const [n,t] of due){timers.delete(n);t.fn()}},background(){listeners.forEach(fn=>fn('background'))},revoke(){allowed=false},owner(id){owner.userId=id},market(id){marketId=id},disable(){enabled=false},unmount(){effects.forEach(e=>e?.cleanup?.())}};
}
test('6.1 editor hook reads its own server projection and keeps expiry fail-closed during a stalled refresh',async()=>{
 const h=harness();const ready=await h.settle();assert.equal(ready.resource.status,'partial');assert.equal(ready.resource.page.entries.length,1);assert.equal(h.calls[0].name,'wantiss_goodies_discovery_editor_v1');
 h.defer(new Promise(()=>{}));h.advance(4800);assert.ok('page' in h.render().resource);h.advance(250);assert.equal('page' in h.render().resource,false);h.unmount();
});
test('6.1 editor renews early enough to keep valid cards visible through repeated mobile response latency',async()=>{
 const h=harness();await h.settle();
 for(const latency of [700,1200,1800,2000,1200,700]){
  let resolve;h.defer(new Promise(r=>resolve=r));h.advance(h.nextTimerIn());
  const before=h.calls.length;assert.ok('page' in h.render().resource);assert.equal(h.calls.length,before+1);
  const started=h.now();h.advance(latency);
  assert.ok('page' in h.render().resource,'existing authorized cards must remain visible while a normal renewal is pending');
  resolve({data:page(started),error:null});await tick();
  const renewed=h.render();assert.equal(renewed.resource.status,'partial');assert.equal(renewed.resource.page.entries.length,1);
 }
 h.unmount();
});
test('6.1 renewal replaces withdrawn content instead of retaining an old card until its former expiry',async()=>{
 const h=harness();await h.settle();
 h.defer(Promise.resolve({data:{...page(h.now()),entries:[]},error:null}));h.advance(h.nextTimerIn());
 const updated=await h.settle();assert.equal(updated.resource.status,'empty');assert.equal(updated.resource.page.entries.length,0);h.unmount();
});
test('6.1 editor hook aborts old market reads and ignores a non-cooperative late reply',async()=>{
 const h=harness();let resolve;h.defer(new Promise(r=>resolve=r));h.render();h.market('30000000-0000-4000-8000-000000000002');h.render();assert.equal(h.calls[0].signal.aborted,true);
 resolve({data:page(Date.now()),error:null});await tick();assert.equal('page' in h.render().resource,false);h.unmount();
});
test('6.1 editor initial read has a real deadline even when the transport ignores cancellation',()=>{
 const h=harness();h.defer(new Promise(()=>{}));h.render();h.advance(10001);const result=h.render();assert.equal(result.resource.status,'errorEmpty');assert.equal(result.busy,false);h.unmount();
});
test('6.1 editor projection is cleared on staff change, permission loss and background',async()=>{
 for(const change of [h=>h.owner('another-staff'),h=>h.revoke(),h=>h.background()]){const h=harness();await h.settle();change(h);assert.equal('page' in h.render().resource,false);h.unmount()}
});
test('6.1 actual phone preview uses shared real cards and current draft labels; never inserts decorative results',()=>{
 const modules=new Map(),actual=n=>{if(!modules.has(n))modules.set(n,compile('lib/'+n+'.ts',name=>actual(name.slice(2))));return modules.get(n)};
 const cms=actual('wantissHomeContent'),resource={channel:'forYou',contextRevision:'a'.repeat(64),status:'partial',page:page(Date.now())},Cards=()=>null,Surface=()=>null;
 const refresh=()=>{},react={useState:v=>[typeof v==='function'?v():v,()=>{}],useEffect(){},useRef:v=>({current:v})};let current=resource;
 const req=name=>{
  if(name==='react')return react;if(name==='react/jsx-runtime')return {jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})};
  if(name==='react-native')return {View:'View',Text:'Text',Image:'Image',Pressable:'Pressable',ScrollView:'ScrollView',Animated:{Value:class{interpolate(){return 0}}}};
  if(name==='react-native-svg')return {default:'Svg',Path:'Path'};
  if(name==='../../lib/useChannelContent')return {useChannelContent:()=>({resource:{channel:'forYou',status:'pending',copyKey:'channel_content_pending'}})};
  if(name==='../../lib/useGoodiesEditorPreview')return {useGoodiesEditorPreview:()=>({resource:current,refresh,busy:false})};
  if(name==='../../lib/GoodiesDiscoveryCards')return {GoodiesDiscoveryCards:Cards};
  if(name==='../../lib/HomeStateSurface')return {HomeStateSurface:Surface,HomeNeutralBanner:'NeutralBanner',HomeNeutralTeaser:'NeutralTeaser'};
  if(['../../lib/wantissHomeContent','../../lib/homeStatePresentation','../../lib/homeChannelSelection','../../lib/homeScrollMemory'].includes(name))return actual(name.split('/').pop());
  if(name==='./HomeCategoryCarousel')return {CategoryCarousel:'Carousel',TEASER_H:110};if(name==='./ConnectedMarketEntry')return {ConnectedMarketEntry:'Market'};
  if(name==='../../lib/HomeCarouselStage')return {HomeCarouselStage:Stage};
  if(name==='../../lib/HomeChannelScrollView')return {HomeChannelScrollView:'Scroll'};if(name==='../../lib/HomeSearchInput')return {HomeSearchInput:'Search'};
  if(name==='../../lib/HomeSloganCarousel')return {HomeSloganCarousel:'SloganCarousel'};
  if(name==='../../lib/useHomeSloganStyle')return {useHomeSloganStyle:()=>({fontFamily:'Montserrat_400Regular_Italic',fontSize:15,fontWeight:'400'})};
  if(name==='../../lib/GoodiesShortcutNotice')return {GoodiesShortcutNotice:'ShortcutNotice'};
  if(name==='../../lib/HomeFeatureShortcutNotice')return {HomeFeatureShortcutNotice:'FeatureNotice'};
  if(name==='../../lib/HomeCategoryIcon')return {HomeCategoryIcon:'CategoryIcon'};
  if(name==='../../lib/homeFeatureShortcuts')return actual('homeFeatureShortcuts');
  throw Error(name);
 };
 const Stage=compile('lib/HomeCarouselStage.tsx',name=>name==='./homeCarouselContract'?actual('homeCarouselContract'):req(name)).HomeCarouselStage;
 const Preview=compile('screens/content/HomePagePreview.tsx',req).HomePagePreview,copy={...cms.DEFAULT_HOME_COPY,home_discovery_refresh:'Draft refresh label'};
 const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x&&typeof x==='object'?[x,...nodes(x.props?.children)]:[];
 const tree=Preview({copy,previewMarketId:market}),card=nodes(tree).find(n=>n.type===Cards);assert.ok(card);assert.equal(card.props.copy.home_discovery_refresh,'Draft refresh label');assert.equal(card.props.entries[0].listing.title,'Source fixture');assert.equal(card.props.onOpen,undefined);assert.equal(card.props.onRefresh,refresh);
 const stage=nodes(tree).find(n=>n.type===Stage);assert.ok(stage);const rendered=Stage(stage.props);assert.equal(rendered.props.style.height,244);assert.ok(!nodes(rendered).some(n=>n.type===Cards),'discovery cards remain outside fixed stage');
 current={channel:'forYou',contextRevision:'a'.repeat(64),status:'errorEmpty',error:{code:'CURSOR_EXPIRED',retryable:false,requestId:'fixture'}};
 assert.equal(nodes(Preview({copy,previewMarketId:market,previewState:'ready'})).some(n=>n.type===Cards),false);
});
