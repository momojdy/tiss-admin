const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const base=path.join(__dirname,'../src/features/admin/lib');
function load(file){const m={exports:{}};new Function('module','exports',ts.transpileModule(fs.readFileSync(path.join(base,file),'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m,m.exports);return m.exports;}
const cms=load('wantissHomeContent.ts'),selection=load('homeChannelSelection.ts'),ids=selection.HOME_CHANNELS.map(c=>c.id);
test('2.7 legacy default, strict valid configurations and malformed fallback',()=>{
 assert.equal(cms.mergeHomeCopy({}).channel_order,ids.join(','));
 for(const raw of ['',null,[],42,'unknown','favs,favs','favs, forYou','forYou,','FORYOU']){
  assert.equal(cms.parseHomeChannelOrder(raw),null);assert.equal(cms.mergeHomeCopy({channel_order:raw}).channel_order,'forYou');
 }
 for(let mask=1;mask<128;mask++){const order=ids.filter((_,i)=>mask&(1<<i)).reverse();assert.deepEqual(cms.parseHomeChannelOrder(order.join(',')),order);assert.deepEqual(selection.visibleHomeChannels(order.join(',')).map(c=>c.id),order);}
});
test('2.7 all enabled subsets and all selected channels have deterministic fallback and disabled selection rejection',()=>{
 for(let mask=1;mask<128;mask++){const enabled=ids.filter((_,i)=>mask&(1<<i)).reverse(),order=enabled.join(',');
 for(const channel of ids){const state={scope:'a',channel};const fallback=enabled.includes('forYou')?'forYou':enabled[0];
 assert.equal(selection.effectiveHomeChannel(state,'a',order),enabled.includes(channel)?channel:fallback);
 assert.equal(selection.effectiveHomeChannel(state,'b',order),fallback);
 for(const candidate of ids){const next=selection.selectHomeChannel(state,'a',candidate,order);assert.equal(next.channel,enabled.includes(candidate)?candidate:channel);}
 }}
});
test('2.7 published configuration uses latest version without changing promo authority or labels',()=>{
 const records=[{content_key:'wantiss.home',version:1,payload:{channel_order:'favs,forYou'}},{content_key:'wantiss.home',version:2,payload:{channel_order:'categories,flash',tab_flash:'Translated'}}];
 const content=cms.buildMarketHomeContent(records,[],'11111111-1111-4111-8111-111111111111');
 assert.equal(content.copy.channel_order,'categories,flash');assert.equal(content.copy.tab_flash,'Translated');assert.deepEqual(content.eligibility,{teaser:false,banner:false,popup:false});
});
