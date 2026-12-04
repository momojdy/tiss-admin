const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const file=path.join(__dirname,'../src/features/admin/screens/content/ShoppingMarketManager.tsx');
const ht={market_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',country_code:'HT',display_name:'Haïti',sort_order:10,is_listed:true};
const ca={market_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',country_code:'CA',display_name:'Canada',sort_order:20,is_listed:true};
function harness({drift=false,addDrift=false}={}){
 const states=[],refs=[],effects=[];let si,ri,ei,pending,rows=[ht,ca],writes=0,notifications=0;
 const react={useRef(v){const i=ri++;return refs[i]??(refs[i]={current:v})},useState(v){const i=si++;if(!(i in states))states[i]=v;return[states[i],n=>{states[i]=typeof n==='function'?n(states[i]):n}]},useEffect(fn,deps){const i=ei++,old=effects[i];if(!old||deps.some((v,j)=>v!==old.deps[j]))pending.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:fn()}})}};
 const catalogue={readMarketCountries(){},startMarketRead(_read,deliver){let active=true;deliver({status:'loading'});queueMicrotask(()=>{if(active)deliver({status:'ready',countries:rows.filter(r=>r.is_listed).map(r=>({marketId:r.market_id,countryCode:r.country_code,displayName:r.display_name}))})});return()=>{active=false}}};
 const admin={marketReferenceMatches:(query,codes)=>query.toLowerCase().includes('fra')&&!codes.includes('FR')?[{code:'FR',name:'France'}]:[],validMarketAddition:(code,label,codes=[])=>!!label.trim()&&!codes.includes(code),readAdminMarkets:async()=>rows,updateAdminMarket:async(_client,before,name,listed)=>{writes++;const next={...before,display_name:name,is_listed:listed};rows=rows.map(r=>r.market_id===before.market_id?{...next,display_name:drift?'Another admin name':name}:r);return next},addShoppingMarket:async()=>{writes++;const row={market_id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',country_code:'FR',display_name:'France',sort_order:30,is_listed:!addDrift};rows=[...rows,row];return row.market_id}};
 const m={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText)(name=>{
  if(name==='react')return react;if(name==='react/jsx-runtime')return{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})};
  if(name==='react-native')return{TextInput:'TextInput',View:'View'};if(name==='../../lib/supabase')return{supabase:{}};
  if(name==='../../state/access')return{session:{userId:'fixture-super-admin',role:'super_admin',status:'active'}};
  if(name==='../../theme/ThemeContext')return{useTheme:()=>({c:{}})};
  if(name==='../../ui/Card')return{Section:'Section'};if(name==='../../ui/Controls')return{OutlineBtn:'OutlineBtn'};if(name==='../../ui/Txt')return{Txt:'Txt'};
  if(name==='./MarketCatalogue')return catalogue;if(name==='./MarketAdminCatalogue')return admin;throw Error(name);
 },m,m.exports);
 const render=()=>{si=ri=ei=0;pending=[];const el=m.exports.ShoppingMarketManager({canPublish:true,onCatalogueChanged(){notifications++}});pending.forEach(fn=>fn());return el};
 return{render,settle:async()=>{render();await new Promise(setImmediate);return render()},get writes(){return writes},get notifications(){return notifications},unmount(){effects.forEach(e=>e.cleanup?.())}};
}
function nodes(el){if(Array.isArray(el))return el.flatMap(nodes);if(!el||typeof el!=='object')return[];return[el,...nodes(el.props?.children)]}
const button=(el,label)=>nodes(el).find(n=>n.type==='OutlineBtn'&&n.props.children===label);
test('explicit reload recovers a concurrent-edit readback mismatch using fresh authoritative rows',async()=>{
 const h=harness({drift:true});let el=await h.settle();button(el,'Manage').props.onPress();el=await h.settle();
 nodes(el).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel==='Market display name').props.onChangeText('My reviewed name');el=await h.settle();button(el,'Review market change').props.onPress();el=await h.settle();await button(el,'Confirm market change').props.onPress();el=await h.settle();
 assert.equal(h.writes,1);assert.ok(nodes(el).some(n=>n.props?.children==='Change acknowledged but readback differs. Reload before retrying.'));
 assert.equal(button(el,'Manage').props.disabled,true);button(el,'Reload live catalogue').props.onPress();el=await h.settle();
 assert.equal(button(el,'Manage').props.disabled,false,'Reload must release the obsolete verification gate after reading current state');
 button(el,'Manage').props.onPress();el=await h.settle();assert.equal(nodes(el).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel==='Market display name').props.value,'Another admin name');assert.equal(h.writes,1);assert.ok(h.notifications>0);h.unmount();
});


test('reload resolves an acknowledged addition that another admin has already unlisted, without another write',async()=>{
 const h=harness({addDrift:true});let el=await h.settle();
 nodes(el).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel==='Search country reference').props.onChangeText('France');el=await h.settle();button(el,'France (FR)').props.onPress();el=await h.settle();button(el,'Review addition').props.onPress();el=await h.settle();await button(el,'Add to live catalogue').props.onPress();el=await h.settle();
 assert.equal(h.writes,1);assert.ok(nodes(el).some(n=>n.props?.children==='The addition was acknowledged but not found in the list. Reload before retrying.'));
 button(el,'Reload live catalogue').props.onPress();el=await h.settle();
 const manages=nodes(el).filter(n=>n.type==='OutlineBtn'&&n.props.children==='Manage');assert.equal(manages.length,3);assert.ok(manages.every(n=>!n.props.disabled));
 nodes(el).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel==='Search country reference').props.onChangeText('France');el=await h.settle();assert.equal(button(el,'France (FR)'),undefined);assert.equal(h.writes,1);h.unmount();
});
