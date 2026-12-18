const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const base=path.join(__dirname,'../src/features/admin'),tick=()=>new Promise(setImmediate);
function compile(file,requireFn,extra={}){const m={exports:{}};new Function('require','module','exports',...Object.keys(extra),ts.transpileModule(fs.readFileSync(path.join(base,file),'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText)(requireFn,m,m.exports,...Object.values(extra));return m.exports;}
const cms=compile('lib/wantissHomeContent.ts',()=>{throw Error('Unexpected CMS dependency')});
function harness(){
 const slots=[],effects=[];let index,queued=[],queryError=null,rows=[],writes=0,publishes=0,saveResult,readback,loadResult,publishResult,publishSignal;
 const timers=new Map();let timerId=0;
 const react={useState(value){const i=index++;if(!slots[i])slots[i]={value:typeof value==='function'?value():value};return[slots[i].value,next=>slots[i].value=typeof next==='function'?next(slots[i].value):next]},useRef(value){const i=index++;return slots[i]??(slots[i]={current:value})},useCallback(fn,deps){const i=index++;if(!slots[i]||deps.some((v,j)=>v!==slots[i].deps[j]))slots[i]={deps,value:fn};return slots[i].value},useEffect(fn,deps){const i=index++,old=effects[i];if(!old||!deps||deps.some((v,j)=>v!==old.deps[j]))queued.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:fn()}})}};
 const client={from(){const q={select(){return q},eq(){return q},in(){return q},order(){return q},limit(){return q},abortSignal(){return q},then(resolve,reject){return (loadResult??Promise.resolve({data:rows,error:queryError})).then(resolve,reject)},maybeSingle:async()=>({data:readback,error:null})};return q},storage:{from:()=>({createSignedUrls:async()=>({data:[]})})}};
 const backend={listCmsAssets:async()=>[],saveCmsVersion:async({payload})=>{writes++;const value=saveResult?await saveResult:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';readback??={id:value,content_key:'wantiss.home',locale:'en',version:1,status:'draft',payload};return value},publishCmsVersion:async(_id,signal)=>{publishes++;publishSignal=signal;if(publishResult)await publishResult;}};
 const modules=new Map();const load=(name)=>{
  if(name==='react')return react;if(name==='react/jsx-runtime')return{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})};
  if(name==='react-native')return{View:'View',TextInput:'TextInput',Image:'Image'};
  if(name==='expo-image-picker'||name==='expo-document-picker')return{};
  if(name==='../../lib/supabase')return{supabase:client};if(name==='../../lib/adminBackend')return backend;
  if(name==='../../lib/wantissHomeContent')return cms;if(name==='../../theme/ThemeContext')return{useTheme:()=>({c:{}})};
  if(name==='../../ui/Card')return{Card:'Card',Section:'Section'};if(name==='../../ui/Controls')return{OutlineBtn:'OutlineBtn'};if(name==='../../ui/Txt')return{Txt:'Txt'};
  if(name==='../../lib/wantissCms')return{fetchPublishedWantissContent:async()=>({content:[],assets:[]})};
  if(name==='./MarketCatalogue')return{readMarketCountries(){},startMarketRead(_read,deliver){deliver({status:'ready',countries:[]});return()=>{}}};
  if(name==='./MarketEntryNotice')return{MarketCountrySelector:'Selector'};if(name==='./MarketPersistencePreview')return{MarketPersistencePreview:'Persistence'};
  if(name==='./ShoppingMarketManager')return{ShoppingMarketManager:'Manager'};if(name==='./PhoneFrame')return{PhoneFrame:'Phone'};if(name==='./HomePagePreview')return{HomePagePreview:'Preview'};
  if(name==='./FeatureEntryRegistryPanel')return {FeatureEntryRegistryPanel:'FeatureEntryRegistryPanel'};
  if(name==='./ShoppingGuideEditor')return {ShoppingGuideEditor:'ShoppingGuideEditor'};
  if(name.startsWith('../../lib/')){const file='lib/'+name.slice('../../lib/'.length)+'.ts';if(!modules.has(file))modules.set(file,compile(file,load,{setTimeout:(fn)=>{const id=++timerId;timers.set(id,fn);return id},clearTimeout:id=>timers.delete(id)}));return modules.get(file)}
  throw Error(name);
 };
 const component=compile('screens/content/HomePageEditor.tsx',load);
 const render=()=>{index=0;queued=[];const el=component.HomePageEditor({canEdit:true,canPublish:true});queued.forEach(fn=>fn());return el};
 return{render,settle:async()=>{render();await tick();return render()},expire(){const callbacks=[...timers.values()];timers.clear();callbacks.forEach(fn=>fn())},stallLoad(p){loadResult=p},failLoad(){queryError={code:'TEMPORARY'}},recoverLoad(){queryError=null},deferSave(p){saveResult=p},mismatch(){readback={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',content_key:'wantiss.home',locale:'en',version:1,status:'draft',payload:{channel_order:'flash'}}},get writes(){return writes},deferPublish(p){publishResult=p},get publishSignal(){return publishSignal},get publishes(){return publishes},unmount(){effects.forEach(e=>e?.cleanup?.())}};
}
function nodes(el){if(Array.isArray(el))return el.flatMap(nodes);if(!el||typeof el!=='object')return[];return[el,...nodes(el.props?.children)]}
const button=(el,label)=>nodes(el).find(n=>n.type==='OutlineBtn'&&n.props.children===label);
test('failed initial Home read cannot be treated as an empty CMS or enable channel writes; reload recovers',async()=>{const h=harness();h.failLoad();let el=await h.settle();assert.equal(button(el,'Save private draft').props.disabled,true);assert.ok(!nodes(el).some(n=>typeof n.props?.children==='string'&&n.props.children.startsWith('Nothing published yet')));h.recoverLoad();button(el,'Reload').props.onPress();el=await h.settle();assert.equal(button(el,'Save private draft').props.disabled,false);h.unmount()});
test('Home save is single-flight even before a render commits busy state',async()=>{const h=harness();let finish;h.deferSave(new Promise(resolve=>finish=resolve));let el=await h.settle();const save=button(el,'Save private draft').props.onPress;save();save();await tick();assert.equal(h.writes,1);finish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');await tick();h.unmount()});
test('acknowledged Home draft with mismatched channel order is not accepted as saved',async()=>{const h=harness();let el=await h.settle();h.mismatch();button(el,'Save private draft').props.onPress();el=await h.settle();assert.ok(!nodes(el).some(n=>typeof n.props?.children==='string'&&n.props.children.startsWith('Home page saved as draft')));assert.equal(button(el,'Publish page').props.disabled,true);h.unmount()});

test('stalled Home load releases loading, rejects late success and recovers only after fresh reload',async()=>{const h=harness();let finish;h.stallLoad(new Promise(resolve=>finish=resolve));let el=await h.settle();h.expire();el=await h.settle();assert.equal(button(el,'Reload').props.disabled,false);assert.equal(button(el,'Save private draft').props.disabled,true);finish({data:[],error:null});el=await h.settle();assert.equal(button(el,'Save private draft').props.disabled,true);h.stallLoad(null);button(el,'Reload').props.onPress();el=await h.settle();assert.equal(button(el,'Save private draft').props.disabled,false);h.unmount()});
test('uncertain timed-out Home save cannot accept late success or automatically write again',async()=>{const h=harness();let finish;h.deferSave(new Promise(resolve=>finish=resolve));let el=await h.settle();button(el,'Save private draft').props.onPress();await tick();h.expire();el=await h.settle();assert.equal(h.writes,1);assert.equal(button(el,'Reload').props.disabled,false);assert.equal(button(el,'Save private draft').props.disabled,true);finish('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');el=await h.settle();assert.equal(button(el,'Publish page').props.disabled,true);assert.equal(h.writes,1);h.unmount()});
test('Home publication is also single-flight and unmount cancels its UI lifecycle',async()=>{const h=harness();let finish;h.deferPublish(new Promise(resolve=>finish=resolve));let el=await h.settle();button(el,'Save private draft').props.onPress();el=await h.settle();const publish=button(el,'Publish page');assert.equal(publish.props.disabled,false);publish.props.onPress();publish.props.onPress();await tick();assert.equal(h.publishes,1);h.unmount();assert.equal(h.publishSignal.aborted,true);finish();await tick()});

test('Home editor request cancels before transport and its real deadline ignores a non-cooperative late result',async()=>{
 const {homeEditorRequest}=compile('lib/homeEditorRequest.ts',()=>{throw Error('unexpected dependency')});
 let calls=0;const controller=new AbortController();controller.abort();await assert.rejects(homeEditorRequest(controller.signal,async()=>{calls++}));assert.equal(calls,0);
 let finish,signal;const result=homeEditorRequest(new AbortController().signal,s=>{signal=s;return new Promise(resolve=>finish=resolve)},5);await assert.rejects(result,/Reload/);assert.equal(signal.aborted,true);finish('late');await tick();
});
