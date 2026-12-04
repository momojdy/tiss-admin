const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const base=path.join(__dirname,'../src/features/admin/lib');
const react={createElement:(type,props,...children)=>({type,props:props||{},children})};
const rn={View:'View',Text:'Text',Pressable:'Pressable',ActivityIndicator:'ActivityIndicator',Animated:{View:'Animated.View'}};
const modules=new Map();
function load(file){if(modules.has(file))return modules.get(file);const m={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(path.join(base,file),'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText)(name=>{if(name==='react')return react;if(name==='react-native')return rn;return load(name.replace(/^\.\//,'')+'.ts');},m,m.exports);modules.set(file,m.exports);return m.exports;}
const state=load('homeStatePresentation.ts'),ui=load('HomeStateSurface.tsx'),cms=load('wantissHomeContent.ts');
const nodes=e=>Array.isArray(e)?e.flatMap(nodes):e&&typeof e==='object'?[e,...nodes(e.children)]:[];
const strings=e=>Array.isArray(e)?e.flatMap(strings):typeof e==='string'?[e]:e&&typeof e==='object'?strings(e.children):[];
const copy=cms.DEFAULT_HOME_COPY;
const pending={channel:'forYou',status:'pending',copyKey:'channel_content_pending'};
test('Home visual states and every user-facing text field round-trip through shared CMS copy',()=>{
 assert.equal(state.HOME_VISUAL_STATES.length,14);
 for(const key of state.HOME_STATE_FIELDS){assert.equal(copy[key],state.HOME_STATE_DEFAULTS[key],key);assert.equal(cms.mergeHomeCopy({[key]:'Edited '+key})[key],'Edited '+key);}
 assert.deepEqual(state.HOME_DECORATION_COLUMNS.map(col=>col.map(x=>x.height)),[[190,250,200],[250,190,240]]);
 assert.deepEqual(state.HOME_DECORATION_COLUMNS.map(col=>col.map(x=>x.color)),[['#FCEFD9','#F6E4E8','#FCEFD9'],['#F6E4E8','#FCEFD9','#F6E4E8']]);
});
test('actual visual state selection distinguishes pending, market/CMS loading or errors, offline and expired data',()=>{
 for(const [context,expected] of [[{},'pending'],[{marketStatus:'loading'},'initialLoading'],[{marketStatus:'error'},'errorEmpty'],[{marketStatus:'ready'},'unavailable'],[{marketStatus:'ready',marketId:'x',presentationStatus:'loading'},'initialLoading'],[{marketStatus:'ready',marketId:'x',presentationStatus:'error'},'errorEmpty'],[{offline:true,marketStatus:'error'},'offline'],[{marketStatus:'ready',marketId:'x',presentationStatus:'ready'},'pending']])assert.equal(state.selectHomeVisualState(pending,context),expected);
 for(const status of ['idle','initialLoading','empty','partial','ready','refreshing','loadingMore','errorWithData','errorEmpty','unavailable']){
  const resource={channel:'forYou',status,...(state.canShowHomeResults(status)?{page:{validUntil:'2999-01-01T00:00:00Z'}}:{})};
  assert.equal(state.selectHomeVisualState(resource),status);
  if('page' in resource)assert.equal(state.selectHomeVisualState({...resource,page:{validUntil:'2000-01-01T00:00:00Z'}}),'stale');
 }
});
test('every one of fourteen designs renders editable state copy; only authorized content may occupy populated layout',()=>{
 const supplied=react.createElement('VerifiedContent',{},'VERIFIED_CONTENT');
 for(const name of state.HOME_VISUAL_STATES){
  const e=ui.HomeStateSurface({state:name,copy,channelLabel:'For you',children:supplied});
  const all=nodes(e),words=strings(e);
  assert.equal(words.includes('VERIFIED_CONTENT'),state.canShowHomeResults(name),name);
  const keys=state.stateCopyKeys(name);
  if(keys.title)assert.ok(words.includes(copy[keys.title]),name);
  if(keys.message)assert.ok(words.includes(copy[keys.message]),name);
  assert.equal(all.some(n=>n.type==='ActivityIndicator'),['initialLoading','refreshing','loadingMore'].includes(name),name);
  if(!state.canShowHomeResults(name)){
    assert.equal(all.filter(n=>n.props.style?.height&&[190,200,240,250].includes(n.props.style.height)).length,6,name);
    const backdrop=all.find(n=>n.props.importantForAccessibility==='no-hide-descendants');assert.equal(backdrop.props.pointerEvents,'none');
  }
  assert.equal(all.filter(n=>n.type==='Pressable').length,0);
 }
 for(const name of ['ready','refreshing','loadingMore','partial','errorWithData']){
  const e=ui.HomeStateSurface({state:name,copy,channelLabel:'For you'});const expected={ready:'channel_content_pending',refreshing:'home_state_loading_message',loadingMore:'home_state_loading_message',partial:'home_state_partial_message',errorWithData:'home_state_error_message'};
  assert.ok(strings(e).includes(copy[expected[name]]));
 }
});
test('recovery controls exist only when a callback is supplied, and invoke the intended action',()=>{
 for(const name of ['errorEmpty','unavailable','empty','permissionDenied','stale']){
  let invoked=0;const e=ui.HomeStateSurface({state:name,copy,channelLabel:'For you',action:{label:'Recover',onPress:()=>invoked++}});
  const buttons=nodes(e).filter(n=>n.type==='Pressable');assert.equal(buttons.length,1);assert.equal(buttons[0].props.accessibilityRole,'button');buttons[0].props.onPress();assert.equal(invoked,1);
 }
});
test('neutral promo layout retains two teasers and four banner slots without offer text, images or redemption actions',()=>{
 const p={interpolate:options=>options.outputRange[0]};
 const a=ui.HomeNeutralTeaser({p,copy}),b=ui.HomeNeutralBanner({copy});
 assert.equal(a.props.style.height,156);
 assert.equal(nodes(b).filter(n=>n.props.style?.height===90).length,4);
 assert.equal(nodes([a,b]).filter(n=>n.type==='Pressable'||n.type==='Image').length,0);
 assert.doesNotMatch(strings([a,b]).join(' '),/\$\d|\d+%|voucher|discount|claim|off\b/i);
 for(const field of state.HOME_STATE_FIELDS.filter(k=>k.startsWith('home_neutral_')))assert.ok(strings([a,b]).includes(copy[field]),field);
});
test('state overlay uses normal flow for larger text rather than fixed/clipped message height',()=>{
 const e=ui.HomeStateSurface({state:'empty',copy:{...copy,home_state_empty_message:'Long '.repeat(100)},channelLabel:'For you'});
 const all=nodes(e);const header=all.find(n=>n.props.accessibilityRole==='header');assert.ok(header);assert.equal(header.props.numberOfLines,undefined);
 const overlay=all.find(n=>n.props.style?.minHeight===300);assert.ok(overlay);assert.equal(overlay.props.style.position,undefined);assert.equal(overlay.props.style.height,undefined);
});

test('retry cooldown is visibly and accessibly disabled; absent renderer retains truthful error or loading copy',()=>{const e=ui.HomeStateSurface({state:'errorEmpty',copy,channelLabel:'For you',action:{label:copy.home_state_retry,onPress:()=>{},disabled:true}});const button=nodes(e).find(n=>n.type==='Pressable');assert.equal(button.props.disabled,true);assert.deepEqual(button.props.accessibilityState,{disabled:true});});
