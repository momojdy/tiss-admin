// Phase 1.3: compile real adapter and test a synthetic read-only transport.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const src=fs.readFileSync(path.join(__dirname,'..','src/features/admin/screens/content/MarketCatalogue.ts'),'utf8');
const out=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const mod={exports:{}};
new Function('require','module','exports',out)(name=>{throw Error('Unexpected runtime dependency '+name)},mod,mod.exports);
const {parseMarketCountries,readMarketCountries,startMarketRead}=mod.exports;
const A={market_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',country_code:'AA',display_name:'Test country A'};
const B={market_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',country_code:'BB',display_name:'Test country B'};
const turn=()=>new Promise(resolve=>setImmediate(resolve));
test('valid ordered catalogue and empty list map without default or invented rows',()=>{
  assert.deepEqual(parseMarketCountries([B,A]),[B,A].map(x=>({marketId:x.market_id,countryCode:x.country_code,displayName:x.display_name})));
  assert.deepEqual(parseMarketCountries([]),[]);
});
test('malformed, duplicate, oversized and null catalogues fail closed',()=>{
  for(const value of [null,{},[null],[{}],[{...A,market_id:'wrong'}],[{...A,country_code:'aa'}],[{...A,display_name:''}],[{...A,display_name:' padded '}],[{...A,display_name:'x'.repeat(101)}],[A,A],[A,{...B,country_code:A.country_code}],[A,{...B,market_id:A.market_id.toUpperCase()}],Array(251).fill(A)]) assert.throws(()=>parseMarketCountries(value));
});
function mock(data,error=null){
  const calls=[];const query={};
  for(const name of ['from','select','eq','order','limit'])query[name]=(...args)=>{calls.push([name,...args]);return query;};
  query.abortSignal=signal=>{calls.push(['abortSignal',signal]);return Promise.resolve({data,error});};
  return {client:query,calls};
}
test('read selects only listed catalogue columns in backend order with bounded limit and abort signal',async()=>{
  const {client,calls}=mock([A,B]);const signal=new AbortController().signal;
  assert.deepEqual(await readMarketCountries(client,signal),{status:'ready',countries:parseMarketCountries([A,B])});
  assert.deepEqual(calls,[['from','wantiss_shopping_markets'],['select','market_id,country_code,display_name'],['eq','is_listed',true],['order','sort_order',{ascending:true}],['order','country_code',{ascending:true}],['limit',251],['abortSignal',signal]]);
});
test('backend errors and aborted reads reject instead of falling back',async()=>{
  const controller=new AbortController();
  await assert.rejects(readMarketCountries(mock(null,{message:'denied'}).client,controller.signal));
  await assert.rejects(readMarketCountries(mock(null).client,controller.signal));
  controller.abort();
  await assert.rejects(readMarketCountries(mock([A]).client,controller.signal));
});
test('successful open reports loading then ready, empty result is not an error',async()=>{
  const states=[];const stop=startMarketRead(async()=>({status:'ready',countries:[]}),v=>states.push(v));
  await turn();assert.deepEqual(states,[{status:'loading'},{status:'ready',countries:[]}]);stop();
});
test('closing outstanding read aborts it and suppresses late results',async()=>{
  const states=[];let resolve;let seen;
  const stop=startMarketRead(signal=>{seen=signal;return new Promise(r=>resolve=r)},v=>states.push(v));
  await turn();stop();assert.equal(seen.aborted,true);
  resolve({status:'ready',countries:parseMarketCountries([A])});await turn();
  assert.deepEqual(states,[{status:'loading'}]);
});
test('immediate close prevents transport, reopening uses independent fresh read',async()=>{
  const first=[];let calls=0;
  const stop=startMarketRead(async()=>{calls++;return {status:'ready',countries:[]}},v=>first.push(v));
  stop();await turn();assert.equal(calls,0);
  const next=[];const close=startMarketRead(async()=>{calls++;return {status:'ready',countries:parseMarketCountries([B])}},v=>next.push(v));
  await turn();assert.equal(calls,1);assert.deepEqual(next,[{status:'loading'},{status:'ready',countries:parseMarketCountries([B])}]);close();
});
test('transport rejection or timeout yields safe error and ignores late success',async()=>{
  const fail=[];const stop=startMarketRead(async()=>{throw Error('network')},v=>fail.push(v));
  await turn();assert.deepEqual(fail,[{status:'loading'},{status:'error'}]);stop();
  let resolve;let signal;const states=[];
  const timed=new Promise(done=>{
    const close=startMarketRead(s=>{signal=s;return new Promise(r=>resolve=r)},v=>{states.push(v);if(v.status==='error')done(close)},5);
  });
  const close=await timed;assert.equal(signal.aborted,true);
  resolve({status:'ready',countries:[]});await turn();
  assert.deepEqual(states,[{status:'loading'},{status:'error'}]);close();
});


test('catalogue accepts the same 100 Unicode character limit as the database and admin',()=>{
 const label='🌎'.repeat(100);
 assert.equal(parseMarketCountries([{...A,display_name:label}])[0].displayName,label);
 assert.throws(()=>parseMarketCountries([{...A,display_name:label+'x'}]));
});
