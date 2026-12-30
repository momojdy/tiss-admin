const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const admin=fs.existsSync(path.join(root,'src/features/admin/screens/content/konsolissPreview'));
const screen=path.join(root,admin?'src/features/admin/screens/content/konsolissPreview':'src/screens/Konsoliss');
const read=n=>fs.readFileSync(path.join(screen,n),'utf8');
const {parseSnapshot,parsePackages,fixtureKonso,fixturePackages,filterContainers,occupancy,isUuid,summaryFromHome,summariesAgree,fixtureSpaceBreakdown}=require(path.join(screen,'konso/model.ts'));
const {konsoCopy,konsolissLocaleDefaults,KONSOLISS_LOCALES}=require(path.join(screen,'cms/catalog.ts'));
const sql=fs.readFileSync(path.join(root,'supabase/migrations/20261228101531_konsoliss_konso_owner_projection_and_schedules.sql'),'utf8');
test('sample containers are local, consistent and never valid live RPC identifiers',()=>{
 assert.equal(filterContainers(fixtureKonso,'active').length,2);
 assert.equal(filterContainers(fixtureKonso,'completed').length,1);
 const a=filterContainers(fixtureKonso,'active');
 assert.ok(a.every(c=>!isUuid(c.id)&&c.order_ids.every(o=>!isUuid(o))));
 assert.equal(a.reduce((n,c)=>n+c.my_allocated_cbm,0),fixtureKonso.summary.allocated_cbm);
 assert.ok(Math.abs(a.reduce((n,c)=>n+c.my_loaded_cbm,0)-fixtureKonso.summary.loaded_cbm)<.0001);
 assert.equal(occupancy(a[0]).percent,80);
 assert.equal(fixturePackages(a[0]).length,12);
 const refs=fixtureKonso.containers.flatMap(c=>fixturePackages(c).map(p=>p.id));
 assert.equal(new Set(refs).size,refs.length);
 for(const c of fixtureKonso.containers){const items=fixturePackages(c);assert.equal(items.length,c.package_count);assert.ok(Math.abs(items.reduce((n,p)=>n+p.cbm,0)-c.my_allocated_cbm)<.0005);assert.ok(Math.abs(items.filter(p=>p.state==='loaded').reduce((n,p)=>n+p.cbm,0)-c.my_loaded_cbm)<.0005);}
 assert.ok(summariesAgree(summaryFromHome({reservedCbm:3,allocatedCbm:2.5,loadedCbm:2.15}),fixtureKonso.summary));
 assert.equal(summaryFromHome(null),null);
 assert.equal(summaryFromHome({reservedCbm:1,allocatedCbm:2,loadedCbm:.5}),null);
 assert.ok(Math.abs(fixtureSpaceBreakdown.sent-fixtureKonso.summary.allocated_cbm-fixtureSpaceBreakdown.warehouseOrTransit)<.0005);
 
 assert.throws(()=>parseSnapshot(fixtureKonso));assert.throws(()=>parsePackages(fixturePackages(a[0])));
});
test('live model accepts verified empty state and rejects contradictory or invalid amounts',()=>{
 const empty={summary:{purchased_cbm:0,allocated_cbm:0,loaded_cbm:0,unassigned_cbm:0},containers:[],unassigned:[],offers:[],allocation_reconciled:true};
 assert.deepEqual(parseSnapshot(empty),empty);assert.deepEqual(parsePackages([]),[]);
 assert.throws(()=>parseSnapshot({...empty,summary:{purchased_cbm:1,allocated_cbm:.5,loaded_cbm:.6,unassigned_cbm:.5}}));
 const c={...fixtureKonso.containers[0],id:'00000000-0000-4000-8000-000000000001',order_ids:[]};
 assert.equal(parseSnapshot({...empty,containers:[c]}).containers[0].id,c.id);
 assert.throws(()=>parseSnapshot({...empty,containers:[{...c,loaded_cbm:100}]}));
 assert.throws(()=>parseSnapshot({...empty,containers:[{...c,my_loaded_cbm:3,my_allocated_cbm:2}]}));
});
test('all Konso CMS keys match the deployed SQL validator, including placeholders in every locale',()=>{
 const latest=fs.readFileSync(path.join(root,'supabase/migrations/20261230054935_konsoliss_refund_policy_copy.sql'),'utf8');
 const labels=JSON.parse(latest.match(/declare required_labels jsonb := '(.*?)'::jsonb/s)[1].replaceAll("''","'"));
 const server=Object.fromEntries(Object.entries(labels).filter(([key])=>key.startsWith('konso.')));
 assert.deepEqual(konsoCopy('en'),server);
 const slots=s=>[...s.matchAll(/\{([a-zA-Z][a-zA-Z0-9]*)\}/g)].map(x=>x[1]).sort();
 for(const l of KONSOLISS_LOCALES)for(const [k,v] of Object.entries(server)){const text=konsolissLocaleDefaults(l)[k];assert.ok(text?.trim(),l+' '+k);assert.deepEqual(slots(text),slots(v));}
});
test('live contract is owner-scoped; schedule publishing cannot enable checkout; preview is inert',()=>{
 assert.match(sql,/actor uuid:=auth.uid\(\)/);assert.match(sql,/p.customer_id=actor/);assert.match(sql,/revoke all on private.konsoliss_konso_schedules from public,anon,authenticated/);
 assert.match(sql,/SCHEDULE_CHANGED/);assert.match(sql,/r.service_verified and r.requests_enabled/);
 assert.doesNotMatch(sql,/update public.konsoliss_booking_routes|checkout_enabled\s*=/i);
 const home=read('konsolissHomeScreen.tsx'),ui=read('konso/KonsoScreen.tsx');
 assert.ok(/k===2\)\{[^}]*setShState\('konso'\)/.test(home),'dock selects Konso');assert.match(ui,/if\(illustrative\)\{[\s\S]*onAction\(\{\.\.\.action,preview:true,container:selected/);
 assert.match(home,/if\(previewOnly\)\{setNotice\(copy\['konso.previewOnly'\]\);return;\}[^]*sendKonsolissSupport/);
 assert.match(home,/homeSummary=\{konsoHomeSummary\}/);
 assert.match(ui,/onSpaceDetails\?\.\(illustrative\)/);
 assert.match(ui,/testID=\{'konso-package-'\+p.id\}/);
 assert.match(ui,/setTracking\(true\)/);
 
 if(admin){assert.doesNotMatch(home,/from '\.\/konso\/api'/);assert.match(home,/fixtureOnly previewAllowed/);const m=JSON.parse(read('source-manifest.json'));for(const n of ['konso/model.ts','konso/KonsoScreen.tsx','konso/KonsoLoadItemsFixture.tsx','cms/catalog.ts','konsolissHomeScreen.tsx'])assert.equal(m.generated[n],crypto.createHash('sha256').update(read(n)).digest('hex'));}
 else{assert.match(home,/api=\{konsoApi\}/);assert.match(read('konso/api.ts'),/await ownerMatches\(owner\)/);}
});
