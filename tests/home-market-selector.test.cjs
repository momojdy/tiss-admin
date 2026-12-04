// Phase 1.2: execute the actual presentational component with lightweight element stubs.
// Synthetic option names exist in this test only; they are not supported markets.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname,'..');
const sourcePath = path.join(root, 'src/features/admin/screens/content/MarketEntryNotice.tsx');
const source = fs.readFileSync(sourcePath,'utf8');
const scrollPositions=[];
let timerId=0;const timers=new Map();
const flushTimers=()=>{const work=[...timers.values()];timers.clear();work.forEach(fn=>fn());};
const cleanups=[];
const react = { createElement: (type, props, ...children) => ({type, props:props||{}, children}), useRef: value=>({current:value===null?{scrollTo:options=>scrollPositions.push(options)}:value}), useState: value=>[value,()=>{}], useLayoutEffect: fn=>{const cleanup=fn();if(cleanup)cleanups.push(cleanup);} };
const rn = Object.fromEntries(['ActivityIndicator','Modal','Pressable','ScrollView','Text','View'].map(name => [name,name]));
rn.Platform = {OS: 'web'};
rn.StyleSheet = {create: x=>x, hairlineWidth: 1};
rn.useWindowDimensions=()=>({height:800,width:390});
const wheelMod={exports:{}};
new Function('module','exports',ts.transpileModule(fs.readFileSync(path.join(path.dirname(sourcePath),'MarketWheel.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(wheelMod,wheelMod.exports);
const wheel=wheelMod.exports;
const mod = {exports:{}};
const output = ts.transpileModule(source,{fileName:sourcePath,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
new Function('require','module','exports','setTimeout','clearTimeout',output)(name=>{
  if (name==='react') return react;
  if (name==='react-native') return rn;
  if (name==='./MarketWheel') return wheel;
  throw Error('Unexpected dependency '+name);
},mod,mod.exports,fn=>{const id=++timerId;timers.set(id,fn);return id},id=>timers.delete(id));
const {MarketCountrySelector,MarketEntryNotice}=mod.exports;
const options=[{marketId:'test-market-a',countryCode:'AA',displayName:'Test country A'},{marketId:'test-market-b',countryCode:'BB',displayName:'Test country B'}];
function nodes(element) {
  if (Array.isArray(element)) return element.flatMap(nodes);
  if (element==null || typeof element!=='object') return [];
  return [element,...nodes(element.children)];
}
const render = props=>{while(cleanups.length)cleanups.pop()();timers.clear();scrollPositions.length=0;return MarketCountrySelector({visible:true,onClose:()=>{},...props});};
const rows = el=>nodes(el).filter(x=>x.type==='Pressable'&&x.props.accessibilityRole==='radio');
const hasText = (el,value)=>nodes(el).some(x=>x.type==='Text'&&x.children.includes(value));
test('default entry is unavailable, contains zero country rows and retains the old entry alias',()=>{
  assert.equal(MarketEntryNotice,MarketCountrySelector);
  const el=render({});
  assert.equal(rows(el).length,0);
  assert.ok(hasText(el,'Country selection is not available yet.'));
  assert.ok(hasText(el,'Shopping country'));
  assert.equal(el.type,'Modal');
  assert.equal(el.props.visible,true);
});
test('loading, error and verified empty result are distinct and never expose rows',()=>{
  for (const [data,label] of [
    [{status:'loading'},'Loading countries…'],
    [{status:'error'},"Couldn't load countries."],
    [{status:'ready',countries:[]},'No shopping countries available.'],
  ]) {
    const el=render({data});
    assert.equal(rows(el).length,0);
    assert.ok(hasText(el,label));
  }
});
test('only supplied options render, in supplied order, with no default selection',()=>{
  const el=render({data:{status:'ready',countries:options}});
  const r=rows(el);
  assert.deepEqual(r.map(x=>x.props.accessibilityLabel),options.map(x=>x.displayName));
  assert.deepEqual(r.map(x=>x.props.accessibilityState.checked),[false,false]);
  assert.ok(r.every(x=>x.props.disabled&&x.props.onPress===undefined));
  assert.ok(nodes(el).some(x=>x.type==='ScrollView'));
});
test('explicit selection is controlled by caller, press sends only supplied market identity',()=>{
  const calls=[];
  const data={status:'ready',countries:options};
  const el=render({data,selectedMarketId:'test-market-b',onCountryPress:id=>calls.push(id)});
  const r=rows(el);
  assert.deepEqual(r.map(x=>x.props.accessibilityState.checked),[false,true]);
  assert.deepEqual(r.map(x=>x.props['aria-checked']),[false,true]);
  assert.ok(r.every(x=>!x.props.disabled));
  r[0].props.onPress();
  const scroll=nodes(el).find(x=>x.type==='ScrollView');scroll.props.onScroll({nativeEvent:{contentOffset:{y:0}}});flushTimers();
  assert.deepEqual(calls,['test-market-a']);
  assert.deepEqual(r.map(x=>x.props.accessibilityState.checked),[false,true]);
  assert.deepEqual(r.map(x=>x.props['aria-checked']),[false,true]);
  assert.deepEqual(rows(render({data,selectedMarketId:'unknown'})).map(x=>x.props.accessibilityState.checked),[false,false]);
});
test('Close and native back delegate to onClose without a market write',()=>{
  let closed=0;
  const el=render({visible:false,onClose:()=>closed++});
  assert.equal(el.props.visible,false);
  nodes(el).find(x=>x.type==='Pressable'&&x.props.accessibilityRole==='button').props.onPress();
  el.props.onRequestClose();
  assert.equal(closed,2);
  assert.doesNotMatch(source,/supabase|AsyncStorage|expo-location|user_settings|requestPermissions|from ['"].*countries/i);
});

test('confirmation and cancellation are explicit and guarded by a valid visible selected row',()=>{
  const calls=[];
  const data={status:'ready',countries:options};
  const props={data,selectedMarketId:'test-market-b',onCountryPress:id=>calls.push(id),onClose:()=>calls.push('cancel'),onConfirm:()=>calls.push('confirm')};
  const getButton=(el,label)=>nodes(el).find(x=>x.type==='Pressable'&&x.props.accessibilityRole==='button'&&hasText(x,label));
  const el=render(props);
  rows(el)[0].props.onPress();
  nodes(el).find(x=>x.type==='ScrollView').props.onScroll({nativeEvent:{contentOffset:{y:0}}});flushTimers();
  assert.deepEqual(calls,['test-market-a']);
  getButton(el,'Cancel').props.onPress();
  getButton(el,'Confirm').props.onPress();
  el.props.onRequestClose();
  assert.deepEqual(calls,['test-market-a','cancel','confirm','cancel']);
  for (const overrides of [{visible:false},{selectedMarketId:'unknown'},{selectedMarketId:undefined},{data:{status:'loading'}},{data:{status:'error'}},{data:{status:'unavailable'}},{data:{status:'ready',countries:[]}}]) {
    const button=getButton(render({...props,...overrides}),'Confirm');
    assert.equal(button.props.disabled,true);
    assert.equal(button.props.onPress,undefined);
    assert.equal(button.props.accessibilityState.disabled,true);
  }
});

test('compact centered wheel has stationary pink band, no visible circles and native snapping',()=>{
  const calls=[];const data={status:'ready',countries:options};
  const el=render({data,selectedMarketId:'test-market-b',onCountryPress:id=>calls.push(id)});
  const scroll=nodes(el).find(x=>x.type==='ScrollView');
  assert.equal(scroll.props.snapToInterval,48);
  assert.equal(scroll.props.contentContainerStyle.paddingVertical,72);
  assert.ok(nodes(el).some(node=>Array.isArray(node.props?.style)&&node.props.style.some(style=>style?.height===192)));
  assert.ok(nodes(el).some(node=>node.props?.pointerEvents==='none'&&node.props.style?.[1]?.top===72));
  assert.equal(scroll.props.contentOffset,undefined);
  assert.deepEqual(scrollPositions.at(-1),{y:48,animated:false});
  assert.ok(nodes(el).some(n=>n.props?.pointerEvents==='none'&&n.props.style?.[0]?.backgroundColor==='rgba(191,0,142,0.08)'));
  assert.match(source,/maxWidth: 300/);
  assert.doesNotMatch(source,/radioDot|radioChecked|styles\.radio\b/);
  scroll.props.onScrollBeginDrag();
  for(let y=48;y>=0;y--)scroll.props.onScroll({nativeEvent:{contentOffset:{y}}});
  assert.deepEqual(calls,[]);
  scroll.props.onScrollEndDrag({nativeEvent:{contentOffset:{y:0}}});
  scroll.props.onMomentumScrollBegin();
  flushTimers();assert.deepEqual(calls,[]);
  scroll.props.onMomentumScrollEnd({nativeEvent:{contentOffset:{y:0}}});
  assert.deepEqual(calls,['test-market-a']);
  assert.equal(scrollPositions.length,1);
  assert.equal(wheel.marketWheelIndex(-999,5),0);
  assert.equal(wheel.marketWheelIndex(72,5),2);
  assert.equal(wheel.marketWheelIndex(999,5),4);
  assert.equal(wheel.marketWheelIndex(NaN,5),-1);
});
test('partial scroll uses one animated idle correction, commits only after settling',()=>{
  const calls=[];const el=render({data:{status:'ready',countries:options},selectedMarketId:'test-market-a',onCountryPress:id=>calls.push(id)});
  const scroll=nodes(el).find(x=>x.type==='ScrollView');
  scroll.props.onScrollBeginDrag();scroll.props.onScroll({nativeEvent:{contentOffset:{y:31}}});
  assert.deepEqual(calls,[]);
  scroll.props.onScrollEndDrag({nativeEvent:{contentOffset:{y:31}}});flushTimers();
  assert.deepEqual(scrollPositions.at(-1),{y:48,animated:true});
  assert.deepEqual(calls,[]);
  scroll.props.onScroll({nativeEvent:{contentOffset:{y:48}}});flushTimers();
  assert.deepEqual(calls,['test-market-b']);
  assert.equal(scrollPositions.length,2);
});
test('draft CMS copy renders all selector states and action labels',()=>{
  const copy={market_title:'Title override',market_loading:'Loading override',market_error:'Error override',market_unavailable:'Unavailable override',market_empty:'Empty override',market_cancel:'Cancel override',market_confirm:'Confirm override',market_close:'Close override'};
  for(const [data,key] of [[{status:'loading'},'market_loading'],[{status:'error'},'market_error'],[{status:'unavailable'},'market_unavailable'],[{status:'ready',countries:[]},'market_empty']]){
    const el=render({data,copy,onConfirm(){}});
    for(const k of ['market_title',key,'market_cancel','market_confirm'])assert.ok(hasText(el,copy[k]));
  }
  assert.ok(hasText(render({copy}),'Close override'));
});

test('confirm cannot commit during native drag or momentum even through a previously rendered callback',()=>{
  let confirmed=0;
  const el=render({data:{status:'ready',countries:options},selectedMarketId:'test-market-a',onCountryPress(){},onConfirm(){confirmed++}});
  const scroll=nodes(el).find(x=>x.type==='ScrollView');
  const confirm=nodes(el).find(x=>x.type==='Pressable'&&hasText(x,'Confirm')).props.onPress;
  scroll.props.onScrollBeginDrag();
  scroll.props.onScroll({nativeEvent:{contentOffset:{y:48}}});
  confirm();assert.equal(confirmed,0);
  scroll.props.onScrollEndDrag({nativeEvent:{contentOffset:{y:48}}});
  scroll.props.onMomentumScrollBegin();confirm();assert.equal(confirmed,0);
  scroll.props.onMomentumScrollEnd({nativeEvent:{contentOffset:{y:48}}});
  confirm();assert.equal(confirmed,1);
});
test('initial zero scroll with no platform event cannot trap later web wheel scrolling',()=>{
  const original=Date.now;let clock=1000;Date.now=()=>clock;
  try {
    const calls=[];
    const el=render({data:{status:'ready',countries:options},selectedMarketId:'test-market-a',onCountryPress:id=>calls.push(id)});
    const scroll=nodes(el).find(x=>x.type==='ScrollView');
    clock+=300;
    scroll.props.onScroll({nativeEvent:{contentOffset:{y:48}}});flushTimers();
    assert.deepEqual(calls,['test-market-b']);
  } finally {Date.now=original;}
});

test('web wheel input releases initial alignment without a native drag event',()=>{
  const calls=[];const el=render({data:{status:'ready',countries:options},selectedMarketId:'test-market-a',onCountryPress:id=>calls.push(id)});
  const scroll=nodes(el).find(x=>x.type==='ScrollView');
  scroll.props.onWheel();
  scroll.props.onScroll({nativeEvent:{contentOffset:{y:48}}});
  assert.deepEqual(calls,[]);
  flushTimers();
  assert.deepEqual(calls,['test-market-b']);
});

test('saving is visible and blocks confirmation, wheel, cancel and native back; errors are editable and retryable',()=>{
  let closes=0,confirms=0,retries=0;
  const props={data:{status:'ready',countries:options},selectedMarketId:'test-market-a',onCountryPress(){},onConfirm(){confirms++},onClose(){closes++}};
  const saving=render({...props,saveState:'saving'});
  assert.ok(hasText(saving,'Saving…'));
  assert.ok(rows(saving).every(row=>row.props.disabled));
  assert.equal(nodes(saving).find(x=>x.type==='ScrollView').props.scrollEnabled,false);
  nodes(saving).find(x=>x.type==='Modal').props.onRequestClose();
  nodes(saving).find(x=>x.type==='Pressable'&&hasText(x,'Cancel')).props.onPress();
  assert.equal(closes,0);assert.equal(confirms,0);
  const error=render({...props,saveState:'error',copy:{market_save_error:'Custom save failure'}});
  assert.ok(hasText(error,'Custom save failure'));assert.ok(rows(error).every(row=>!row.props.disabled));
  const failed=render({...props,data:{status:'error'},preferenceError:true,onRetry(){retries++},copy:{market_preference_error:'Custom load failure',market_retry:'Try again'}});
  assert.ok(hasText(failed,'Custom load failure'));
  nodes(failed).find(x=>x.type==='Pressable'&&hasText(x,'Try again')).props.onPress();assert.equal(retries,1);
  assert.equal(nodes(failed).find(x=>x.type==='Pressable'&&hasText(x,'Confirm')).props.disabled,true);
});
test('optional location action and all permission states use editable copy without device APIs',()=>{
  const data={status:'ready',countries:options}, calls=[];
  const copy={market_use_location:'Use location override',market_location_purpose:'Optional purpose override',market_locating:'Locating override',market_location_denied:'Denied override',market_location_unavailable:'Unavailable override',market_location_unsupported:'Unsupported override',market_location_found:'Found override'};
  const props={data,selectedMarketId:options[0].marketId,onCountryPress(){},onConfirm(){calls.push('confirm')},onUseLocation(){calls.push('location')},copy};
  const button=(el,label)=>nodes(el).find(x=>x.type==='Pressable'&&hasText(x,label));
  const idle=render(props);
  assert.ok(hasText(idle,copy.market_location_purpose));
  button(idle,copy.market_use_location).props.onPress();assert.deepEqual(calls,['location']);
  const busy=render({...props,locationState:'locating'});
  assert.equal(button(busy,copy.market_locating).props.disabled,true);
  assert.equal(button(busy,'Confirm').props.disabled,true);
  assert.equal(nodes(busy).find(x=>x.type==='ScrollView').props.scrollEnabled,false);
  for(const state of ['denied','unavailable','unsupported','found']){
    const el=render({...props,locationState:state});
    assert.ok(hasText(el,copy['market_location_'+state]));
    assert.equal(button(el,'Confirm').props.disabled,false);
  }
  assert.equal(button(render({...props,onUseLocation:undefined}),copy.market_use_location),undefined);
  assert.equal(button(render({...props,data:{status:'error'}}),copy.market_use_location),undefined);
});

test('short windows reserve room for location controls and a save failure without changing the normal wheel',()=>{
 const original=rn.useWindowDimensions;
 try {
  rn.useWindowDimensions=()=>({height:390,width:844});
  const el=render({data:{status:'ready',countries:options},selectedMarketId:'test-market-a',onCountryPress(){},onConfirm(){},onUseLocation(){},saveState:'error'});
  const scroll=nodes(el).find(x=>x.type==='ScrollView');assert.equal(scroll.props.contentContainerStyle.paddingVertical,0);
  assert.ok(nodes(el).some(n=>Array.isArray(n.props?.style)&&n.props.style.some(style=>style?.height===48)));
  assert.ok(hasText(el,"Couldn't confirm your saved country. Please try again."));
 } finally {rn.useWindowDimensions=original;}
});
