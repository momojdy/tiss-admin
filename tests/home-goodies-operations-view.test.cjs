const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const base=path.join(__dirname,'../src/features/admin'),tick=()=>new Promise(setImmediate);
function harness(value='attention',permission=true){
 let index=0,queued=[],clock=Date.now();const slots=[],effects=[],owner={userId:'staff'},calls=[];
 const react={useState(v){const i=index++;if(!slots[i])slots[i]={value:v};return [slots[i].value,n=>slots[i].value=typeof n==='function'?n(slots[i].value):n]},useEffect(fn,deps){const i=index++,old=effects[i];if(!old||deps.some((v,j)=>v!==old.deps[j]))queued.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:fn()}})}};
 const at=new Date(clock).toISOString(),until=new Date(clock+30000).toISOString();
 const status={v:1,enabledAdapters:2,queuedRefs:0,candidates:2,verifiedMedia:1,markets:[]};
 const operations=value===null?null:{v:1,state:value,failedRuns:value==='attention'?1:0,dirtyRefs:0,dirtyScopes:0,staleCandidates:value==='attention'?1:0,scopeViolations:0,lastSuccessAt:at,serverTime:at,validUntil:until};
 const modules=new Map();const compile=(file,req,extra={})=>{const m={exports:{}};new Function('require','module','exports',...Object.keys(extra),ts.transpileModule(fs.readFileSync(path.join(base,file),'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText)(req,m,m.exports,...Object.values(extra));return m.exports;};
 const req=name=>{
  if(name==='../../ui/Txt')return {Txt:'Text'};if(name==='../../theme/ThemeContext')return {useTheme:()=>({c:{ink:'#161a17',mut:'#7b7d76',or:'#d1481d'}})};
  if(name==='react')return react;if(name==='react/jsx-runtime')return {jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})};
  if(name==='react-native')return {ActivityIndicator:'Spinner',Text:'Text',View:'View',Pressable:'Pressable',AppState:{currentState:'active'}};
  if(name==='../../state/access')return {session:owner,hasServerPermission:()=>permission};
  if(name==='../../lib/supabase')return {supabase:{rpc(name){calls.push(name);return {abortSignal:async()=>({data:name==='wantiss_goodies_discovery_admin_v1'?status:operations,error:null})}}}};
  const file='lib/'+name.split('/').pop()+'.ts';if(!modules.has(file))modules.set(file,compile(file,req));return modules.get(file);
 };
 const View=compile('screens/goodies/GoodiesDiscoveryStatus.tsx',req,{Date:class extends Date{static now(){return clock}},setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},AbortController}).GoodiesDiscoveryStatus;
 const render=()=>{index=0;queued=[];const out=View();queued.forEach(fn=>fn());return out};
 return {calls,render,settle:async()=>{render();await tick();return render()},expire(){clock+=30001},unmount(){effects.forEach(e=>e?.cleanup?.())}};
}
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x&&typeof x==='object'?[x,...nodes(x.props?.children)]:[];
const text=x=>Array.isArray(x)?x.map(text).join(''):typeof x==='string'||typeof x==='number'?String(x):x&&typeof x==='object'?text(x.props?.children):'';
test('6.1 real staff status component delivers a worker fault as an accessible alert',async()=>{
 const h=harness(),view=await h.settle();assert.match(text(view),/Pilot worker: needs attention · 1 failed runs · 1 stale candidates/);assert.ok(nodes(view).some(n=>n.props?.accessibilityRole==='alert'));assert.equal(h.calls.length,2);h.unmount();
});
test('6.1 staff status distinguishes deliberate pause and closure and hides expired health claims',async()=>{
 for(const state of ['healthy','paused','closed']){const h=harness(state);assert.match(text(await h.settle()),new RegExp('Pilot worker: '+state));h.expire();assert.match(text(h.render()),/Pilot worker: unavailable/);h.unmount()}
});
test('6.1 malformed operations response preserves catalogue status and never claims worker health',async()=>{
 const h=harness(null),view=await h.settle();assert.match(text(view),/Candidates2/);assert.match(text(view),/Pilot worker: unavailable/);h.unmount();
});
test('6.1 staff status sends no operations or catalogue read without existing permission',async()=>{
 const h=harness('healthy',false);assert.equal(await h.settle(),null);assert.equal(h.calls.length,0);h.unmount();
});
