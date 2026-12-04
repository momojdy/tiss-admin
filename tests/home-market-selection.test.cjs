// Phase 1.4: test the actual compiled selection state machine and lifecycle boundaries.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const src=fs.readFileSync(path.join(__dirname,'..','src/features/admin/screens/content/MarketSelection.ts'),'utf8');
const out=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const mod={exports:{}};
new Function('require','module','exports',out)(()=>{throw Error('Unexpected runtime dependency')},mod,mod.exports);
const {DEFAULT_SHOPPING_COUNTRY,INITIAL_MARKET_SELECTION,openMarketSelection,applyMarketCatalogue,chooseMarket,selectedMarket,closeMarketSelection,confirmMarketSelection}=mod.exports;
const Haiti={marketId:'test-haiti',countryCode:'HT',displayName:'Haïti'};
const Canada={marketId:'test-canada',countryCode:'CA',displayName:'Canada'};
const others=[{marketId:'test-do',countryCode:'DO',displayName:'Dominican Republic'},{marketId:'test-ph',countryCode:'PH',displayName:'Philippines'},{marketId:'test-us',countryCode:'US',displayName:'USA'}];
const all=[Canada,...others,Haiti]; // default is by country code, not order
const ready=(countries=all)=>({status:'ready',countries});
function opened(state=INITIAL_MARKET_SELECTION,data=ready()){
  const next=openMarketSelection(state);
  return applyMarketCatalogue(next,next.generation,data);
}
test('approved default Haiti resolves from the listed server row, not array order or a fake ID',()=>{
  assert.equal(DEFAULT_SHOPPING_COUNTRY,'HT');
  const state=opened();
  assert.equal(state.draftMarketId,Haiti.marketId);
  assert.equal(state.confirmedMarketId,undefined);
  assert.deepEqual(selectedMarket(state),Haiti);
});
test('without a listed Haiti there is no implicit alternative or fake option',()=>{
  for(const data of [ready([Canada]),ready([]),{status:'error'},{status:'loading'},{status:'unavailable'}]){
    const state=opened(INITIAL_MARKET_SELECTION,data);
    assert.equal(selectedMarket(state),undefined);
    assert.equal(confirmMarketSelection(state,state.generation),state);
  }
});
test('every approved option can be drafted but only confirm commits it',()=>{
  for(const country of all){
    const initial=opened();
    const draft=chooseMarket(initial,initial.generation,country.marketId);
    assert.equal(draft.confirmedMarketId,undefined);
    assert.deepEqual(selectedMarket(draft),country);
    const confirmed=confirmMarketSelection(draft,draft.generation);
    assert.equal(confirmed.open,false);
    assert.equal(confirmed.draftMarketId,undefined);
    assert.equal(confirmed.confirmedMarketId,country.marketId);
    assert.equal(opened(confirmed).draftMarketId,country.marketId);
  }
});
test('cancel and native back discard draft and keep last confirmed choice',()=>{
  const initial=opened();
  const confirmed=confirmMarketSelection(chooseMarket(initial,initial.generation,Canada.marketId),initial.generation);
  const reopened=opened(confirmed);
  const draft=chooseMarket(reopened,reopened.generation,Haiti.marketId);
  const closed=closeMarketSelection(draft,draft.generation);
  assert.equal(closed.confirmedMarketId,Canada.marketId);
  assert.equal(closed.draftMarketId,undefined);
  assert.equal(opened(closed).draftMarketId,Canada.marketId);
});
test('delisted previous selection never silently reverts to default',()=>{
  const first=opened();
  const confirmed=confirmMarketSelection(chooseMarket(first,first.generation,Canada.marketId),first.generation);
  const state=opened(confirmed,ready([Haiti]));
  assert.equal(state.confirmedMarketId,Canada.marketId);
  assert.equal(state.draftMarketId,Haiti.marketId);
  assert.equal(closeMarketSelection(state,state.generation).confirmedMarketId,Canada.marketId);
  const noFallback=opened(confirmed,ready(others));
  assert.equal(noFallback.draftMarketId,undefined);
  assert.equal(confirmMarketSelection(noFallback,noFallback.generation),noFallback);
  const chosen=state;
  assert.equal(confirmMarketSelection(chosen,chosen.generation).confirmedMarketId,Haiti.marketId);
});
test('unknown IDs, duplicate confirms, closed entries and stale generations do nothing',()=>{
  const initial=opened();
  assert.equal(chooseMarket(initial,initial.generation,'unknown'),initial);
  const confirmed=confirmMarketSelection(initial,initial.generation);
  assert.equal(confirmMarketSelection(confirmed,initial.generation),confirmed);
  assert.equal(chooseMarket(confirmed,initial.generation,Canada.marketId),confirmed);
  const next=opened(confirmed);
  for(const action of [s=>chooseMarket(s,initial.generation,Canada.marketId),s=>confirmMarketSelection(s,initial.generation),s=>closeMarketSelection(s,initial.generation),s=>applyMarketCatalogue(s,initial.generation,ready([Canada]))])assert.equal(action(next),next);
});
test('fresh mount starts independent of an earlier mounted entry',()=>{
  const first=opened();
  const confirmed=confirmMarketSelection(chooseMarket(first,first.generation,Canada.marketId),first.generation);
  assert.equal(opened(confirmed).draftMarketId,Canada.marketId);
  assert.equal(opened(INITIAL_MARKET_SELECTION).draftMarketId,Haiti.marketId);
  assert.doesNotMatch(src,/supabase|AsyncStorage|user_settings|expo-location|localStorage|sessionStorage/);
});

test('connected selector callbacks apply draft, confirm, cancel, external close and fresh reopen',()=>{
  // Execute the real wrapper using a minimal synchronous hook harness. This is a
  // contract test, not a React Native renderer or device screenshot.
  const refs=[],states=[],callbacks=[],effects=[];
  let ri=0,si=0,ci=0,ei=0,pending=[],rendered,visible=false,closes=0,loginMarket;
  const confirmedIds=[];
  const react={
    createElement:(type,props)=>({type,props}),
    useRef(value){const index=ri++;return refs[index]??(refs[index]={current:value});},
    useState(value){const index=si++;if(!(index in states))states[index]=value;return [states[index],next=>{states[index]=next}];},
    useCallback(fn){const index=ci++;return callbacks[index]??(callbacks[index]=fn);},
    useLayoutEffect(fn,deps){const index=ei++;const old=effects[index];if(!old||deps.some((v,i)=>v!==old.deps[i]))pending.push(()=>{old?.cleanup?.();effects[index]={deps,cleanup:fn()}});},
  };
  const reads=[];
  const transport={
    readMarketCountries:()=>{throw Error('stub should not make a network request')},
    startMarketRead(_read,deliver){const request={deliver,cancelled:false};reads.push(request);deliver({status:'loading'});return ()=>{request.cancelled=true};},
  };
  const source=fs.readFileSync(path.join(__dirname,'..','src/features/admin/screens/content/ConnectedMarketEntry.tsx'),'utf8');
  const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
  const wrapper={exports:{}};
  const selector=()=>null;
  new Function('require','module','exports',output)(name=>{
    if(name==='react')return react;
    if(name==='../../lib/supabase')return {supabase:{}};
    if(name==='./MarketEntryNotice')return {MarketCountrySelector:selector};
    if(name==='./MarketCatalogue')return transport;
    if(name==='./MarketSelection')return mod.exports;
    throw Error('Unexpected '+name);
  },wrapper,wrapper.exports);
  const onClose=()=>{closes++;visible=false};
  const render=()=>{ri=si=ci=ei=0;pending=[];rendered=wrapper.exports.ConnectedMarketEntry({visible,onClose,loginMarket,onMarketConfirmed:id=>confirmedIds.push(id)});const work=pending;pending=[];work.forEach(fn=>fn());return rendered.props;};
  const settle=()=>{render();return render();};
  assert.equal(settle().visible,false);
  assert.equal(reads.length,0);
  visible=true;
  assert.equal(settle().data.status,'loading');
  assert.equal(reads.length,1);
  reads[0].deliver(ready());
  let props=settle();
  assert.equal(props.selectedMarketId,Haiti.marketId);
  props.onCountryPress(Canada.marketId);
  props=settle();
  assert.equal(props.selectedMarketId,Canada.marketId);
  const oldConfirm=props.onConfirm;
  props.onConfirm();oldConfirm();
  assert.equal(closes,1);
  assert.equal(settle().visible,false);
  assert.equal(reads[0].cancelled,true);
  visible=true;
  settle();
  reads[1].deliver(ready());
  props=settle();
  assert.equal(props.selectedMarketId,Canada.marketId);
  oldConfirm();
  assert.equal(closes,1);
  props.onCountryPress(Haiti.marketId);
  settle().onClose();
  assert.equal(closes,2);
  settle();
  visible=true;
  settle();
  reads[2].deliver(ready());
  assert.equal(settle().selectedMarketId,Canada.marketId);
  settle().onCountryPress(Haiti.marketId);
  // Admin switches into edit mode or host closes without pressing Cancel.
  visible=false;
  assert.equal(settle().visible,false);
  assert.equal(reads[2].cancelled,true);
  visible=true;
  assert.equal(settle().data.status,'loading');
  reads[2].deliver(ready([Haiti])); // stale callback despite cancellation
  assert.equal(settle().data.status,'loading');
  reads[3].deliver(ready());
  assert.equal(settle().selectedMarketId,Canada.marketId);
  visible=false;
  settle();
  assert.equal(reads[3].cancelled,true);
  loginMarket={status:'loading'};visible=true;assert.equal(settle().data.status,'loading');assert.equal(reads.length,4);
  loginMarket={status:'ready',detectedCountryCode:'PH'};settle();assert.equal(reads.length,5);reads[4].deliver(ready());
  assert.equal(settle().selectedMarketId,others[1].marketId);
  settle().onConfirm();settle();assert.equal(confirmedIds.at(-1),others[1].marketId);
});

test('login country selects any of the five approved markets; other or missing location falls back to listed Haiti',()=>{
  const {resolveDefaultMarket}=mod.exports;
  for(const country of all) assert.deepEqual(resolveDefaultMarket(all,country.countryCode),country);
  for(const code of [undefined,'FR','ZZ','ht']) assert.deepEqual(resolveDefaultMarket(all,code),Haiti);
  assert.equal(resolveDefaultMarket([Canada],'FR'),undefined);
  const state=openMarketSelection(INITIAL_MARKET_SELECTION);
  assert.equal(applyMarketCatalogue(state,state.generation,ready(),'CA').draftMarketId,Canada.marketId);
  const committed=confirmMarketSelection(applyMarketCatalogue(state,state.generation,ready(),'CA'),state.generation);
  const openedAgain=openMarketSelection(committed);
  assert.equal(applyMarketCatalogue(openedAgain,openedAgain.generation,ready(),'HT').draftMarketId,Canada.marketId);
});

test('account save waits for acknowledgment, keeps draft after failure and ignores abandoned operations',async()=>{
  const refs=[],states=[],effects=[],callbacks=[],reads=[],saves=[],locations=[];
  let ri,si,ei,ci,pending,visible=true,closes=0,loginMarket={status:'ready',scope:'owner-a',confirmedMarketId:Haiti.marketId};
  const react={
    createElement:(type,props)=>({type,props}),
    useRef(v){const i=ri++;return refs[i]??(refs[i]={current:v})},
    useState(v){const i=si++;if(!(i in states))states[i]=v;return [states[i],n=>{states[i]=typeof n==='function'?n(states[i]):n}]},
    useCallback(fn){const i=ci++;return callbacks[i]??(callbacks[i]=fn)},
    useLayoutEffect(fn,deps){const i=ei++,old=effects[i];if(!old||deps.some((v,j)=>v!==old.deps[j]))pending.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:fn()}})},
  };
  const wrapper={exports:{}},source=fs.readFileSync(path.join(__dirname,'..','src/features/admin/screens/content/ConnectedMarketEntry.tsx'),'utf8');
  new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText)(name=>{
    if(name==='react')return react;
    if(name==='../../lib/supabase')return {supabase:{}};
    if(name==='./MarketEntryNotice')return {MarketCountrySelector:()=>null};
    if(name==='./MarketSelection')return mod.exports;
    if(name==='./MarketCatalogue')return {readMarketCountries(){},startMarketRead(_read,deliver){reads.push(deliver);deliver({status:'loading'});return()=>{}}};
    throw Error(name);
  },wrapper,wrapper.exports);
  const render=()=>{ri=si=ei=ci=0;pending=[];const el=wrapper.exports.ConnectedMarketEntry({visible,loginMarket,onClose(){closes++;visible=false},onLocateCountry:signal=>new Promise(resolve=>locations.push({signal,resolve})),onMarketConfirmed:(id,signal)=>new Promise((resolve,reject)=>saves.push({id,signal,resolve,reject}))});pending.forEach(fn=>fn());return el.props};
  const settle=()=>{render();return render()},tick=()=>new Promise(setImmediate);
  settle();reads[0](ready());let p=settle();p.onCountryPress(Canada.marketId);p=settle();p.onConfirm();p.onConfirm();
  p=settle();assert.equal(p.saveState,'saving');assert.equal(saves.length,1);assert.equal(closes,0);
  p.onClose();p.onCountryPress(Haiti.marketId);assert.equal(settle().selectedMarketId,Canada.marketId);assert.equal(closes,0);
  saves[0].reject(Error('private'));await tick();p=settle();assert.equal(p.saveState,'error');assert.equal(p.selectedMarketId,Canada.marketId);assert.equal(closes,0);
  p.onConfirm();assert.equal(saves.length,2);
  // Host publishes the acknowledged choice before the promise continuation renders.
  loginMarket={...loginMarket,confirmedMarketId:Canada.marketId};settle();assert.equal(reads.length,1);
  saves[1].resolve();await tick();assert.equal(closes,1);assert.equal(settle().visible,false);
  visible=true;settle();reads[1](ready());p=settle();assert.equal(p.selectedMarketId,Canada.marketId);p.onCountryPress(Haiti.marketId);settle().onConfirm();
  visible=false;settle();assert.equal(saves[2].signal.aborted,true);
  loginMarket={status:'ready',scope:'owner-b'};visible=true;settle();reads[2](ready());assert.equal(settle().selectedMarketId,Haiti.marketId);
  saves[2].resolve();await tick();assert.equal(closes,1);assert.equal(settle().visible,true);
  let locationProps=settle();locationProps.onUseLocation();locationProps.onUseLocation();assert.equal(locations.length,1);
  assert.equal(settle().locationState,'locating');settle().onConfirm();assert.equal(saves.length,3);
  locations[0].resolve({status:'found',countryCode:'CA'});await tick();assert.equal(settle().selectedMarketId,Canada.marketId);assert.equal(settle().locationState,'found');assert.equal(saves.length,3);
  settle().onUseLocation();locations[1].resolve({status:'found',countryCode:'ZZ'});await tick();assert.equal(settle().selectedMarketId,Canada.marketId);assert.equal(settle().locationState,'unsupported');
  settle().onUseLocation();locations[2].resolve({status:'denied'});await tick();assert.equal(settle().selectedMarketId,Canada.marketId);assert.equal(settle().locationState,'denied');
  settle().onUseLocation();settle().onClose();assert.equal(locations[3].signal.aborted,true);locations[3].resolve({status:'found',countryCode:'PH'});await tick();assert.equal(saves.length,3);
});
