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
const cleanups=[];
const react = { createElement: (type, props, ...children) => ({type, props:props||{}, children}), useRef: value=>({current:value===null?{scrollTo:options=>scrollPositions.push(options)}:value}), useLayoutEffect: fn=>{const cleanup=fn();if(cleanup)cleanups.push(cleanup);} };
const rn = Object.fromEntries(['ActivityIndicator','Modal','Pressable','ScrollView','Text','View'].map(name => [name,name]));
rn.StyleSheet = {create: x=>x, hairlineWidth: 1};
rn.useWindowDimensions=()=>({height:800,width:390});
const wheelMod={exports:{}};
new Function('module','exports',ts.transpileModule(fs.readFileSync(path.join(path.dirname(sourcePath),'MarketWheel.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(wheelMod,wheelMod.exports);
const wheel=wheelMod.exports;
const mod = {exports:{}};
const output = ts.transpileModule(source,{fileName:sourcePath,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
new Function('require','module','exports',output)(name=>{
  if (name==='react') return react;
  if (name==='react-native') return rn;
  if (name==='./MarketWheel') return wheel;
  throw Error('Unexpected dependency '+name);
},mod,mod.exports);
const {MarketCountrySelector,MarketEntryNotice}=mod.exports;
const options=[{marketId:'test-market-a',countryCode:'AA',displayName:'Test country A'},{marketId:'test-market-b',countryCode:'BB',displayName:'Test country B'}];
function nodes(element) {
  if (Array.isArray(element)) return element.flatMap(nodes);
  if (element==null || typeof element!=='object') return [];
  return [element,...nodes(element.children)];
}
const render = props=>{while(cleanups.length)cleanups.pop()();scrollPositions.length=0;return MarketCountrySelector({visible:true,onClose:()=>{},...props});};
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
  assert.ok(r.every(x=>!x.props.disabled));
  r[0].props.onPress();
  assert.deepEqual(calls,['test-market-a']);
  assert.deepEqual(r.map(x=>x.props.accessibilityState.checked),[false,true]);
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

test('centered wheel uses pink selection, fixed snap geometry and scrolls to draft without visible radio circles',()=>{
  const calls=[];
  const data={status:'ready',countries:options};
  const el=render({data,selectedMarketId:'test-market-b',onCountryPress:id=>calls.push(id)});
  const scroll=nodes(el).find(x=>x.type==='ScrollView');
  assert.equal(scroll.props.snapToInterval,48);
  assert.equal(scroll.props.contentContainerStyle.paddingVertical,96);
  assert.equal(scroll.props.contentOffset,undefined); // no prop-driven resets while rolling
  assert.deepEqual(scrollPositions.at(-1),{y:48,animated:false});
  assert.equal(rows(el)[1].props.style[1].backgroundColor,'rgba(191,0,142,0.08)');
  assert.match(source,/backgroundColor: 'rgba\(255,255,255,0\.92\)'/);
  assert.doesNotMatch(source,/radioDot|radioChecked|styles\.radio\b/);
  scroll.props.onScrollBeginDrag();
  scroll.props.onScroll({nativeEvent:{contentOffset:{y:0}}});
  assert.deepEqual(calls,['test-market-a']);
  rows(el)[1].props.onPress();
  assert.deepEqual(calls,['test-market-a','test-market-b']);
  assert.equal(wheel.marketWheelIndex(-999,5),0);
  assert.equal(wheel.marketWheelIndex(72,5),2);
  assert.equal(wheel.marketWheelIndex(999,5),4);
  assert.equal(wheel.marketWheelIndex(NaN,5),-1);
});

test('wheel idle fallback snaps a partial scroll to the nearest centered row',async()=>{
  const calls=[];
  const el=render({data:{status:'ready',countries:options},selectedMarketId:'test-market-a',onCountryPress:id=>calls.push(id)});
  const scroll=nodes(el).find(x=>x.type==='ScrollView');
  scroll.props.onScrollBeginDrag();
  scroll.props.onScroll({nativeEvent:{contentOffset:{y:31}}});
  assert.deepEqual(calls,['test-market-b']);
  scroll.props.onScrollEndDrag({nativeEvent:{contentOffset:{y:31}}});
  await new Promise(resolve=>setTimeout(resolve,210));
  assert.deepEqual(scrollPositions.at(-1),{y:48,animated:false});
  while(cleanups.length)cleanups.pop()();
});
