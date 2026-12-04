// Exercise actual compiled admin catalogue client; no real mutation in CI.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const rpcClient=handler=>({rpc(...args){const pending=Promise.resolve().then(()=>handler(...args));pending.abortSignal=()=>pending;return pending}});
const root=path.resolve(__dirname,'..'),base=path.join(root,'src/features/admin/screens/content/');
function load(file,req){
  const m={exports:{}};const out=ts.transpileModule(fs.readFileSync(path.join(base,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function('require','module','exports',out)(req,m,m.exports);return m.exports;
}
const reference=load('MarketCountryReference.ts',()=>{throw Error('Unexpected import')});
const {marketReferenceMatches,validMarketAddition,addShoppingMarket}=load('MarketAdminCatalogue.ts',name=>{assert.equal(name,'./MarketCountryReference');return reference});
test('reference is searchable and excludes listed countries, not a market list',()=>{
  assert.equal(reference.COUNTRIES.length,248);
  assert.equal(marketReferenceMatches('',[]).length,0);
  assert.ok(marketReferenceMatches('France',[]).some(x=>x.code==='FR'));
  assert.ok(!marketReferenceMatches('France',['FR']).some(x=>x.code==='FR'));
  assert.ok(!validMarketAddition('HT','Haïti',['HT']));
  for(const [code,label] of [['ZZ','X'],['FR',' '],['FR','x'.repeat(101)],['FR','a\nb']])assert.equal(validMarketAddition(code,label,[]),false);
  assert.equal(validMarketAddition('FR','France',[]),true);
});
test('add uses only guarded RPC, validated code/name, and confirmed UUID response',async()=>{
  const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',calls=[];
  const client=rpcClient(async(name,args)=>{calls.push([name,args]);return {data:id,error:null}});
  assert.equal(await addShoppingMarket(client,'FR',' France '),id);
  assert.deepEqual(calls,[['wantiss_admin_add_shopping_market',{p_country_code:'FR',p_display_name:'France'}]]);
  await assert.rejects(addShoppingMarket(client,'ZZ','X'));assert.equal(calls.length,1);
  for(const [code,match] of [['42501',/Super Admin/],['23505',/already exists/],['22023',/rejected/],['other',/Reload/]])await assert.rejects(addShoppingMarket(rpcClient(async()=>({error:{code}})),'FR','France'),match);
  await assert.rejects(addShoppingMarket(rpcClient(async()=>({data:null,error:null})),'FR','France'),/Reload/);
});
test('editor represents all shopping selector copy/states and explicit addition review',()=>{
  const editor=fs.readFileSync(path.join(base,'HomePageEditor.tsx'),'utf8'),manager=fs.readFileSync(path.join(base,'ShoppingMarketManager.tsx'),'utf8');
  for(const key of ['market_title','market_loading','market_error','market_unavailable','market_empty','market_cancel','market_close','market_confirm','market_saving','market_save_error','market_preference_error','market_retry'])assert.ok(editor.includes("f('"+key+"'"));
  for(const state of ["status:'loading'","status:'ready',countries:[]","status:'error'","status:'unavailable'","Live selection · tap pin"])assert.ok(editor.includes(state));
  assert.ok(editor.includes('<ShoppingMarketManager canPublish={canPublish}'));
  assert.ok(manager.includes("session.role === 'super_admin'"));
  assert.ok(manager.includes('!valid || !review || locked.current'));
  assert.ok(manager.includes('Add to live catalogue'));
  assert.ok(manager.includes('country.marketId === expectedId.current'));
  const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261204190104_wantiss_admin_add_shopping_market.sql'),'utf8');
  assert.match(migration,/security invoker set search_path = ''/i);
  assert.match(migration,/s\.role='super_admin'/);
  assert.match(migration,/lock table public\.wantiss_shopping_markets in share row exclusive mode/);
  assert.match(migration,/shopping_market_added/);
  assert.match(migration,/revoke all on function public\.wantiss_admin_add_shopping_market\(text,text\) from public,anon,authenticated,service_role/);
});


test('persistence specimens use live catalogue and actual shared selector without a customer writer',()=>{
 const preview=fs.readFileSync(path.join(base,'MarketPersistencePreview.tsx'),'utf8'),editor=fs.readFileSync(path.join(base,'HomePageEditor.tsx'),'utf8');
 for(const scenario of ['saving','save-error','preference-error'])assert.ok(editor.includes("setMarketPersistence('"+scenario+"')"));
 assert.match(preview,/readMarketCountries\(supabase, signal\)/);assert.match(preview,/<MarketCountrySelector/);assert.match(preview,/setTimeout\(onClose, 2000\)/);
 assert.doesNotMatch(preview,/savePreferredMarket|wantiss_shopping_preferences|\.upsert\(/);
});

test('location permission copy and six simulated states are editable without a staff location request',()=>{
 const editor=fs.readFileSync(path.join(base,'HomePageEditor.tsx'),'utf8');
 const preview=fs.readFileSync(path.join(base,'HomePagePreview.tsx'),'utf8');
 for(const key of ['market_use_location','market_location_purpose','market_locating','market_location_denied','market_location_unavailable','market_location_unsupported','market_location_found'])assert.ok(editor.includes("f('"+key+"'"));
 assert.ok(editor.includes("['idle','locating','denied','unavailable','unsupported','found']"));
 assert.ok(preview.includes('previewCountryCode'));
 assert.doesNotMatch(editor+preview,/expo-location|requestForegroundPermissionsAsync|requestBackgroundPermissionsAsync/);
});


test('full admin catalogue validates listed/unlisted rows, rejects duplicates and uses guarded RPC with expected snapshot',async()=>{
 const {parseAdminMarkets,readAdminMarkets,updateAdminMarket}=load('MarketAdminCatalogue.ts',()=>reference);
 const first={market_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',country_code:'HT',display_name:'Haïti',sort_order:10,is_listed:true};
 const second={market_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',country_code:'CA',display_name:'Canada',sort_order:20,is_listed:false};
 assert.deepEqual(parseAdminMarkets([second,first]),[first,second]);
 assert.throws(()=>parseAdminMarkets([first,first]));
 assert.throws(()=>parseAdminMarkets([{...first,is_listed:'true'}]));
 const calls=[],signal=new AbortController().signal;
 assert.deepEqual(await readAdminMarkets({rpc:name=>{calls.push(name);return {abortSignal:s=>{assert.equal(s.aborted,false);return Promise.resolve({data:[second,first]})}}}},signal),[first,second]);
 const expected={...first,display_name:'Haiti',is_listed:false,sort_order:20};
 const client=rpcClient(async(name,args)=>{calls.push([name,args]);return {data:expected}});
 assert.deepEqual(await updateAdminMarket(client,first,'Haiti',false,second),expected);
 assert.deepEqual(calls[1],['wantiss_admin_update_shopping_market',{p_market_id:first.market_id,p_expected:first,p_display_name:'Haiti',p_is_listed:false,p_swap_with:second.market_id,p_expected_swap:second}]);
 await assert.rejects(updateAdminMarket(rpcClient(async()=>({error:{code:'40001'}})),first,'Haiti',false),/Reload/);
 await assert.rejects(updateAdminMarket(rpcClient(async()=>({error:{code:'42501'}})),first,'Haiti',false),/Super Admin/);
 await assert.rejects(updateAdminMarket(rpcClient(async()=>({data:first})),first,'Haiti',false),/Reload/);
});
test('management has explicit review, server readback, immutable identity and existing editor refresh',()=>{
 const manager=fs.readFileSync(path.join(base,'ShoppingMarketManager.tsx'),'utf8'),editor=fs.readFileSync(path.join(base,'HomePageEditor.tsx'),'utf8');
 for(const marker of ['Review market change','Confirm market change','Move up','Move down','Unlisted','expectedEdit.current','onCatalogueChanged?.()'])assert.ok(manager.includes(marker));
 assert.ok(editor.includes('onCatalogueChanged={()=>reloadCatalogue(v=>v+1)}'));
 assert.doesNotMatch(manager,/\.delete\(|\.upsert\(|\.update\(/);
});
