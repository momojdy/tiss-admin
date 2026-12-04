const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const base=path.join(__dirname,'../src/features/admin/lib');
const modules=new Map();
function load(file){if(modules.has(file))return modules.get(file);const m={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(path.join(base,file+'.ts'),'utf8'),{fileName:file+'.ts',compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>load(name.replace(/^\.\//,'')),m,m.exports);modules.set(file,m.exports);return m.exports;}
const c=load('homeChannelContent'),channels=load('homeChannelSelection').HOME_CHANNELS;
const ctx={scope:'buyer-a:1',marketId:'market-a',contextRevision:'server-revision'};
const tick=()=>new Promise(setImmediate);
const decode=x=>x&&typeof x==='object'&&Object.keys(x).length===2?{type:x.type,entryId:x.entryId}:null;
function response(req,entries=[],patch={}){return {v:1,channel:req.channel,contextRevision:req.contextRevision,requestId:'request-1',generation:'generation-1',serverTime:new Date(Date.now()-100).toISOString(),validUntil:new Date(Date.now()+60000).toISOString(),entries,nextCursor:null,hasMore:false,coverage:'complete',...patch};}
function fixture(){const reads=[];const sources=Object.fromEntries(channels.map(({id})=>[id,{decodeEntry:decode,read:(req,signal)=>new Promise((resolve,reject)=>reads.push({id,req,signal,resolve,reject}))}]));return {reads,sources};}
test('2.3 all seven channels have independent read plans; absent context or source remains pending',()=>{const f=fixture();for(const {id} of channels){const p=c.planChannelRead(id,ctx,f.sources);assert.equal(p.source,f.sources[id]);assert.equal(p.request.channel,id);assert.equal(p.request.contextRevision,ctx.contextRevision);assert.equal(p.request.limit,20);assert.equal(c.planChannelRead(id,ctx,c.NO_CHANNEL_SOURCES),null);assert.equal(c.initialChannelResource(id,null).status,'pending');for(const field of ['scope','marketId','contextRevision'])assert.equal(c.planChannelRead(id,{...ctx,[field]:undefined},f.sources),null);}assert.equal(f.reads.length,0);});
test('2.3 all seven sources can resolve independently without substituting another channel',async()=>{const f=fixture(),states={};for(const {id} of channels){states[id]=[];c.startChannelRead(c.planChannelRead(id,ctx,f.sources),x=>states[id].push(x));}assert.equal(f.reads.length,7);for(const x of [...f.reads].reverse())x.resolve(response(x.req,[{type:x.id==='categories'?'category':'listing',entryId:x.id}]));await tick();for(const {id} of channels){assert.deepEqual(states[id].map(x=>x.status),['initialLoading','ready']);assert.equal(states[id][1].page.entries[0].entryId,id);}});
test('2.3 cancellation rejects late A/B/A, account and market responses even when source ignores abort',async()=>{const f=fixture(),seen=[];const start=(id,context)=>c.startChannelRead(c.planChannelRead(id,context,f.sources),r=>seen.push(r));const a=start('favs',ctx);a();const b=start('flash',ctx);b();const aa=start('favs',ctx);aa();const other={scope:'buyer-b:2',marketId:'market-b',contextRevision:'rev-b'};const x=start('favs',other);for(const r of f.reads.slice(0,3)) {assert.equal(r.signal.aborted,true);r.resolve(response(r.req,[{type:'listing',entryId:'old'}]));}await tick();assert.equal(seen.filter(s=>s.status==='ready').length,0);f.reads[3].resolve(response(f.reads[3].req,[{type:'listing',entryId:'new'}]));await tick();assert.equal(seen.at(-1).contextRevision,'rev-b');assert.equal(seen.at(-1).page.entries[0].entryId,'new');x();});
test('2.3 malformed envelopes, wrong context and failed entry decoders never publish data',async()=>{for(const patch of [{channel:'flash'},{contextRevision:'wrong'},{entries:[{type:'listing',entryId:'x',private:'x'}]}]){const f=fixture(),seen=[];c.startChannelRead(c.planChannelRead('forYou',ctx,f.sources),r=>seen.push(r));f.reads[0].resolve(response(f.reads[0].req,[],patch));await tick();assert.equal(seen.at(-1).status,'errorEmpty');assert.equal(seen.at(-1).error.retryable,false);assert.equal('page' in seen.at(-1),false);}});
test('2.3 empty, partial and advancing empty pages are distinct; no retry or fake fallback',async()=>{for(const [patch,status] of [[{},'empty'],[{coverage:'partial',unavailableFeatures:['goodies']},'partial'],[{nextCursor:'next',hasMore:true},'ready']]){const f=fixture(),seen=[];c.startChannelRead(c.planChannelRead('forYou',ctx,f.sources),r=>seen.push(r));f.reads[0].resolve(response(f.reads[0].req,[],patch));await tick();assert.equal(seen.at(-1).status,status);assert.equal(f.reads.length,1);}});
test('2.3 timeout aborts, late completion ignored, typed authorization failure is unavailable',async()=>{const f=fixture(),seen=[];c.startChannelRead(c.planChannelRead('forYou',ctx,f.sources),r=>seen.push(r),5);await new Promise(r=>setTimeout(r,25));assert.equal(f.reads[0].signal.aborted,true);assert.equal(seen.at(-1).status,'errorEmpty');assert.equal(seen.at(-1).error.retryable,true);f.reads[0].resolve(response(f.reads[0].req));await tick();assert.equal(seen.length,2);c.startChannelRead(c.planChannelRead('flash',ctx,f.sources),r=>seen.push(r));f.reads[1].reject({code:'FORBIDDEN',requestId:'req',retryable:false});await tick();assert.equal(seen.at(-1).status,'unavailable');assert.equal(seen.at(-1).error.code,'FORBIDDEN');});

test('2.5 actual hook invalidates visible state before cleanup, reads only selected channels and reuses fresh pages on revisit',async()=>{
 const f=fixture(),slots=[],effects=[];let index=0,queued=[],appListener;
 const realCache=load('homeChannelCache');let now=realCache.channelClock(),timerId=0;const timers=new Map();
 const testCache={...realCache,channelClock:()=>now,channelRemaining:entry=>realCache.channelRemaining(entry,now),makeChannelCacheEntry:(resource,started)=>realCache.makeChannelCacheEntry(resource,started,now),createChannelCache(){const cache=realCache.createChannelCache();return {...cache,peek:plan=>cache.peek(plan,now),get:plan=>cache.get(plan,now),put:(plan,entry)=>cache.put(plan,entry,now)}}};
 const schedule=(fn,ms)=>{const id=++timerId;timers.set(id,{fn,due:now.mono+ms});return id;};const cancel=id=>timers.delete(id);
 const advance=ms=>{now={wall:now.wall+ms,mono:now.mono+ms};for(const [id,t] of [...timers])if(t.due<=now.mono){timers.delete(id);t.fn();}};
 const equal=(a,b)=>!!a&&a.length===b.length&&a.every((x,i)=>Object.is(x,b[i]));
 const react={
  useMemo(fn,deps){const i=index++;if(!slots[i]||!equal(slots[i].deps,deps))slots[i]={deps,value:fn()};return slots[i].value;},
  useState(initial){const i=index++;if(!slots[i])slots[i]={value:typeof initial==='function'?initial():initial};return [slots[i].value,next=>{slots[i].value=typeof next==='function'?next(slots[i].value):next;}];},
  useRef(v){const i=index++;if(!slots[i])slots[i]={current:v};return slots[i];},
  useLayoutEffect(fn,deps){react.useEffect(fn,deps);},
  useEffect(fn,deps){const i=index++;if(!deps||!equal(effects[i]?.deps,deps))queued.push(()=>{effects[i]?.cleanup?.();effects[i]={deps,cleanup:fn()};});}
 };
 const m={exports:{}},file='useChannelContent.ts';
 const code=ts.transpileModule(fs.readFileSync(path.join(base,file),'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('require','module','exports','setTimeout','clearTimeout',code)(name=>name==='./homeChannelCache'?testCache:name==='react'?react:name==='react-native'?{AppState:{currentState:'active',addEventListener:(_event,fn)=>{appListener=fn;return {remove(){appListener=undefined}}}}}:load(name.replace(/^\.\//,'')),m,m.exports,schedule,cancel);
 const {useChannelContent}=m.exports;
 const control=(id,context=ctx,sources=f.sources)=>{index=0;return useChannelContent(id,context,sources);};
 const render=(...args)=>control(...args).resource;
 const commit=()=>{const next=queued;queued=[];next.forEach(fn=>fn());};
 assert.equal(render('forYou').status,'initialLoading');commit();
 assert.equal(f.reads.length,1);
 f.reads[0].resolve(response(f.reads[0].req,[{type:'listing',entryId:'for-you'}]));await tick();
 assert.equal(render('forYou').page.entries[0].entryId,'for-you');commit();
 assert.equal(f.reads.length,1);
 const switched=render('flash');assert.equal(switched.channel,'flash');assert.equal(switched.status,'initialLoading');assert.equal('page' in switched,false);commit();
 assert.equal(f.reads.length,2);assert.equal(f.reads[1].id,'flash');
 assert.equal(render('forYou').page.entries[0].entryId,'for-you');commit();
 assert.equal(f.reads[1].signal.aborted,true);assert.equal(f.reads.length,2);
 f.reads[1].resolve(response(f.reads[1].req,[{type:'listing',entryId:'stale-flash'}]));await tick();
 assert.equal(render('forYou').page.entries[0].entryId,'for-you');commit();
 assert.equal(f.reads.length,2);
 const changed={...ctx,marketId:'market-b',contextRevision:'server-revision-b'};
 assert.equal(render('forYou',changed).status,'initialLoading');commit();assert.equal(f.reads.length,3);
 const pending=render('forYou',{});assert.equal(pending.status,'pending');assert.equal('page' in pending,false);commit();assert.equal(f.reads[2].signal.aborted,true);
 f.reads[2].resolve(response(f.reads[2].req,[{type:'listing',entryId:'old-market'}]));await tick();
 assert.equal(render('forYou',{}).status,'pending');commit();assert.equal(f.reads.length,3);
 assert.equal(render('live',ctx,c.NO_CHANNEL_SOURCES).status,'pending');commit();assert.equal(f.reads.length,3);
 // Returning to the original context after loss must read again, not resurrect the old hit.
 assert.equal(render('forYou').status,'initialLoading');commit();assert.equal(f.reads.length,4);
 f.reads[3].resolve(response(f.reads[3].req,[{type:'listing',entryId:'fresh'}]));await tick();
 assert.equal(render('forYou').status,'ready');commit();
 assert.equal(render('forYou',{...ctx,offline:true}).status,'pending');commit();
 assert.equal(render('forYou').status,'initialLoading');commit();assert.equal(f.reads.length,5);
 f.reads[4].resolve(response(f.reads[4].req,[{type:'listing',entryId:'online'}]));await tick();
 assert.equal(render('forYou').status,'ready');commit();
 appListener('background');assert.equal(render('forYou').status,'pending');commit();
 appListener('active');assert.equal(render('forYou').status,'initialLoading');commit();assert.equal(f.reads.length,6);
 f.reads[5].resolve(response(f.reads[5].req,[{type:'listing',entryId:'valid-until-expiry'}]));await tick();
 assert.equal(render('forYou').status,'ready');commit();
 advance(60001);assert.equal(render('forYou').status,'initialLoading');commit();assert.equal(f.reads.length,7);
 // Receive a fresh page for the advanced clock; another channel gets a hard security error.
 const currentResponse=(req,id)=>response(req,[{type:'listing',entryId:id}],{serverTime:new Date(now.wall).toISOString(),validUntil:new Date(now.wall+30000).toISOString()});
 f.reads[6].resolve(currentResponse(f.reads[6].req,'new-page'));await tick();assert.equal(render('forYou').status,'ready');commit();
 assert.equal(render('flash').status,'initialLoading');commit();assert.equal(f.reads.length,8);
 f.reads[7].reject({code:'FORBIDDEN',requestId:'revoked',retryable:false});await tick();
 assert.equal(render('flash').status,'unavailable');commit();
 assert.equal(render('forYou').status,'initialLoading');commit();assert.equal(f.reads.length,9);
 f.reads[8].resolve(currentResponse(f.reads[8].req,'refreshable'));await tick();
 let ctl=control('forYou');commit();assert.equal(ctl.resource.status,'ready');assert.equal(typeof ctl.refresh,'function');
 ctl.refresh();ctl.refresh();assert.equal(render('forYou').status,'refreshing');commit();assert.equal(f.reads.length,10);
 f.reads[9].reject({code:'RATE_LIMITED',requestId:'limited',retryable:true,retryAfterSeconds:3});await tick();
 ctl=control('forYou');commit();assert.equal(ctl.resource.status,'errorWithData');assert.equal(ctl.retryBlocked,true);assert.equal(ctl.resource.page.entries[0].entryId,'refreshable');
 ctl.retry();commit();assert.equal(f.reads.length,10);
 // Switching away and back must not circumvent the current channel's server cooldown.
 assert.equal(render('flash').status,'initialLoading');commit();assert.equal(f.reads.length,11);
 render('forYou');commit();assert.equal(f.reads[10].signal.aborted,true);assert.equal(f.reads.length,11);
 ctl=control('forYou');commit();assert.equal(ctl.resource.status,'errorEmpty');assert.equal(ctl.retryBlocked,true);
 advance(3001);ctl=control('forYou');commit();assert.equal(ctl.retryBlocked,false);ctl.retry();ctl.retry();
 assert.equal(render('forYou').status,'initialLoading');commit();assert.equal(f.reads.length,12);
 f.reads[11].resolve(currentResponse(f.reads[11].req,'after-retry'));await tick();
 ctl=control('forYou');commit();assert.equal(ctl.resource.status,'ready');ctl.refresh();render('forYou');commit();assert.equal(f.reads.length,13);
 f.reads[12].reject({code:'TEMPORARY_FAILURE',requestId:'typed',retryable:true});await tick();ctl=control('forYou');commit();assert.equal(ctl.resource.status,'errorWithData');
 advance(30001);ctl=control('forYou');commit();assert.equal(ctl.resource.status,'errorEmpty');assert.equal('page' in ctl.resource,false);assert.equal(f.reads.length,13);
 ctl.retry();render('forYou');commit();assert.equal(f.reads.length,14);
 f.reads[13].resolve(currentResponse(f.reads[13].req,'allowed'));await tick();ctl=control('forYou');commit();ctl.refresh();render('forYou');commit();assert.equal(f.reads.length,15);
 f.reads[14].reject({code:'AUTH_REQUIRED',requestId:'signed-out',retryable:false});await tick();
 ctl=control('forYou');commit();assert.equal(ctl.resource.status,'unavailable');assert.equal('page' in ctl.resource,false);assert.equal(ctl.retry,undefined);
 const old=ctl;assert.equal(render('live').status,'initialLoading');commit();assert.equal(f.reads.length,16);
 old.retry?.();effects.forEach(x=>x?.cleanup?.());assert.equal(f.reads[15].signal.aborted,true);assert.equal(timers.size,0);assert.equal(appListener,undefined);
});
