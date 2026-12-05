'use strict';
// Phase 5.3 DESIGN MODEL ONLY. No database, live data, application import, authorization or production worker.
// Run: node docs/homepage/phase5_3_index_model.cjs
function verifyDiscoveryDesign(){
  // Executable abstract model only. Synthetic values, no real source adapter, SQL, network or production authorization.
  let n=0;const names=[];const assert=(ok,message)=>{if(!ok)throw new Error(message);};
  const test=(name,fn)=>{fn();names.push(name);};
  const fresh=()=>`opaque-${++n}`;
  function engine(){
    const sources=new Map(),work=new Map(),candidates=new Map(),scopes=new Map(),admitted=new Set(['goodies']);
    const epoch=s=>scopes.get(s)??'initial';
    const invalidate=key=>{const token=fresh();work.set(key,{token,dirty:true,lease:null});candidates.delete(key);return token;};
    const sourceWrite=(key,row)=>{if(row===null)sources.delete(key);else sources.set(key,{...row});invalidate(key);};
    const scopeWrite=scope=>scopes.set(scope,fresh());
    const claim=key=>{const w=work.get(key);if(!w||!w.dirty||w.lease)return null;w.lease=fresh();return {key,token:w.token,lease:w.lease};};
    const snapshot=job=>{const row=sources.get(job.key);return {...job,outcome:row?'found':'absent',row:row?{...row}:null,epochs:row?[[row.scope,epoch(row.scope)]]:[]};};
    const complete=result=>{
      const w=work.get(result.key);
      if(!w||w.token!==result.token||w.lease!==result.lease)return false;
      if(result.outcome==='error'||result.epochs.some(([s,v])=>epoch(s)!==v)){w.lease=null;return false;}
      if(result.outcome==='found'&&result.row?.eligible&&admitted.has(result.row.feature)){
        candidates.set(result.key,{token:w.token,scope:result.row.scope,epochs:result.epochs,revision:result.row.revision});
      }else candidates.delete(result.key);
      w.dirty=false;w.lease=null;return true;
    };
    const expire=key=>{const w=work.get(key);if(w?.dirty)w.lease=null;};
    const retire=key=>{const w=work.get(key);if(w&&!w.dirty&&!w.lease&&!candidates.has(key)&&!sources.has(key)){work.delete(key);return true;}return false;};
    const eligible=(key,ctx)=>{
      const row=sources.get(key),w=work.get(key),c=candidates.get(key);
      return !!(ctx.authorized&&ctx.released&&row&&row.eligible&&admitted.has(row.feature)&&row.market===ctx.market&&w&&!w.dirty&&c&&c.token===w.token&&c.revision===row.revision&&c.epochs.every(([s,v])=>epoch(s)===v));
    };
    return {sources,work,candidates,admitted,sourceWrite,scopeWrite,claim,snapshot,complete,expire,retire,eligible,invalidate};
  }
  const ref='goodies:product:synthetic',row={feature:'goodies',scope:'merchant-synthetic',market:'HT-fixture',eligible:true,revision:'r1'};
  const ctx={authorized:true,released:true,market:'HT-fixture'};
  const project=(e,k=ref)=>{const j=e.claim(k);assert(j,'expected claim');return e.complete(e.snapshot(j));};
  const ready=()=>{const e=engine();e.sourceWrite(ref,row);assert(project(e),'initial projection');assert(e.eligible(ref,ctx),'initial eligibility');return e;};
  test('publication is absent until current candidate committed',()=>{const e=engine();e.sourceWrite(ref,row);assert(!e.eligible(ref,ctx),'not yet projected');assert(project(e),'commit');assert(e.eligible(ref,ctx),'eligible');});
  test('duplicate event rereads current source and preserves one identity',()=>{const e=ready();e.invalidate(ref);assert(project(e),'retry');assert(e.candidates.size===1,'duplicate');});
  test('update invalidates previous work and stale worker completion fails',()=>{const e=engine();e.sourceWrite(ref,row);const old=e.snapshot(e.claim(ref));e.sourceWrite(ref,{...row,revision:'r2'});assert(!e.complete(old),'stale result');assert(project(e),'fresh projection');assert(e.candidates.get(ref).revision==='r2','current revision');});
  test('deletion cannot be undone by old publication',()=>{const e=engine();e.sourceWrite(ref,row);const old=e.snapshot(e.claim(ref));e.sourceWrite(ref,null);assert(!e.complete(old),'old result');assert(project(e),'absence acknowledged');assert(!e.candidates.has(ref)&&!e.eligible(ref,ctx),'deleted');});
  test('delist and republish require distinct generations',()=>{const e=ready();e.sourceWrite(ref,{...row,eligible:false,revision:'r2'});assert(!e.eligible(ref,ctx),'hidden');assert(project(e),'delist complete');e.sourceWrite(ref,{...row,revision:'r3'});assert(!e.eligible(ref,ctx),'republish pending');assert(project(e)&&e.eligible(ref,ctx),'fresh publication');});
  test('source failure is not an authoritative absence or successful acknowledgement',()=>{const e=engine();e.sourceWrite(ref,row);const j=e.snapshot(e.claim(ref));assert(!e.complete({...j,outcome:'error'}),'failure rejected');assert(e.work.get(ref).dirty,'retry remains');assert(project(e),'retry success');});
  test('expired lease cannot acknowledge replacement claim',()=>{const e=engine();e.sourceWrite(ref,row);const old=e.snapshot(e.claim(ref));e.expire(ref);const next=e.snapshot(e.claim(ref));assert(!e.complete(old),'old lease');assert(e.complete(next),'new lease');});
  test('merchant scope revision hides current candidate without fanout',()=>{const e=ready();e.scopeWrite(row.scope);assert(!e.eligible(ref,ctx),'scope mismatch');e.invalidate(ref);assert(project(e)&&e.eligible(ref,ctx),'reconciled');});
  test('scope change between worker read and finalize rejects old projection',()=>{const e=engine();e.sourceWrite(ref,row);const old=e.snapshot(e.claim(ref));e.scopeWrite(row.scope);assert(!e.complete(old),'scope mismatch');assert(project(e),'fresh scope');});
  test('cleanup and same reference recreation cannot resurrect old claim',()=>{const e=engine();e.sourceWrite(ref,row);const old=e.snapshot(e.claim(ref));e.sourceWrite(ref,null);assert(project(e)&&e.retire(ref),'retired');e.sourceWrite(ref,{...row,revision:'r4'});assert(!e.complete(old),'old incarnation');assert(project(e)&&e.eligible(ref,ctx),'recreated');});
  test('current market, account authorization, release and source truth checked before exposure',()=>{const e=ready();for(const c of [{...ctx,market:'US-fixture'},{...ctx,authorized:false},{...ctx,released:false}])assert(!e.eligible(ref,c),'context gate');e.sources.set(ref,{...row,eligible:false});assert(!e.eligible(ref,ctx),'source truth even without event');});
  test('unadmitted feature cannot create a visible candidate even with an available source',()=>{const e=engine();e.sourceWrite('unknown-source',{...row,feature:'bidz'});assert(project(e,'unknown-source'),'acknowledged');assert(!e.candidates.has('unknown-source'),'gated');});
  test('source revision drift is detected even when invalidation missed',()=>{const e=ready();e.sources.set(ref,{...row,revision:'r2'});assert(!e.eligible(ref,ctx),'revision drift');});
  return names;
}
const passed=verifyDiscoveryDesign();for(const name of passed)console.log('PASS '+name);console.log(passed.length+' design-model cases passed');
