const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const dir=path.join(__dirname,'../src/features/admin/screens/content/konsolissPreview/cbm');
const runtime=fs.readdirSync(dir).filter(name=>/^payload\d+\.ts$/.test(name)).sort().map(name=>JSON.parse(fs.readFileSync(path.join(dir,name),'utf8').replace(/^export default /,'').trim().replace(/;$/,''))).join('');
const ctx={console,setTimeout,clearTimeout,performance,atob,window:{},document:{getElementById:()=>({}),addEventListener:()=>{}},requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{},matchMedia:()=>({matches:false})};
vm.createContext(ctx);
vm.runInContext(runtime.replace(/\bstart\(\);\s*\}\)\(\);\s*$/,'globalThis.api={P,THUMBS,HYBRID_DATA,ASSET_CREDITS,packingChoice,recommend,incremental,volumeS,SHOWCASE,fmtCbm,pack,state,tryPlace,orientations,cargoBytes,cartonEstimate,PRESETS,rowMenuPosition,compute,stopShowcase,snapshot:()=>({result,carton,S})};})();'),ctx);
const a=ctx.api;
assert(a);
function safe(r){
 const {S,result}=r;
 for(const c of result.placed){assert(c.x>=-.01&&c.y>=-.01&&c.z>=-.01);assert(c.x+c.sx<=S.x+.011&&c.y+c.sy<=S.y+.011&&c.z+c.sz<=S.z+.011);}
 for(let i=0;i<result.placed.length;i++)for(let j=0;j<i;j++){const c=result.placed[i],d=result.placed[j];assert(!(c.x<d.x+d.sx-.01&&c.x+c.sx>d.x+.01&&c.y<d.y+d.sy-.01&&c.y+c.sy>d.y+.01&&c.z<d.z+d.sz-.01&&c.z+c.sz>d.z+.01),'overlapping freight envelopes');}
}
test('173 catalog products and matching thumbnails; 50 original licensed indexed meshes',()=>{
 assert.equal(Object.keys(a.P).length,173);assert.equal(Object.keys(a.THUMBS).length,173);assert.equal(Object.keys(a.HYBRID_DATA).length,50);
 for(const [id,p] of Object.entries(a.P)){assert(a.THUMBS[id].startsWith('data:image/'));assert(p.w>0&&p.h>0&&p.d>0&&p.kg>=0);assert(!/food/i.test(p.cat));}
 for(const [id,model] of Object.entries(a.HYBRID_DATA)){assert(a.ASSET_CREDITS[id]);const bytes=a.cargoBytes(model.g);assert(bytes.length>0);for(const q of model.m){assert(q[0]>=0&&q[1]>q[0]&&q[1]+q[2]*2<=bytes.length);}}
});
test('empty starter state, multiple capacities and angles, three-second empty period',()=>{
 assert.equal(Object.keys(a.state.items).length,0);assert.equal(Object.keys(a.PRESETS.mini.items).length,0);assert.equal(a.PRESETS.mini.name,'Mixed products');assert(a.SHOWCASE.length>=6);
 assert.equal(new Set(a.SHOWCASE.map(v=>v.cbm)).size,a.SHOWCASE.length);
 assert.equal(new Set(a.SHOWCASE.map(v=>v.angle.join(','))).size,a.SHOWCASE.length);
 assert.match(runtime,/go\(\);\},3000\)/);
 let utilization=0,wellFilled=0;
 for(const v of a.SHOWCASE){for(const id of Object.keys(v.items))assert(a.P[id],id);assert(Object.keys(v.items).length>=5,'mixed products');const r=a.packingChoice(v.items,v.cbm,false);assert.equal(r.result.placed.length,Object.values(v.items).reduce((n,q)=>n+q,0),'all showcase products must fit');safe(r);assert(Math.abs(a.volumeS(r.S)-v.cbm*1e9)<1);const fill=r.result.vol/(v.cbm*1e9);assert(fill>=.75&&fill<=1,v.cbm+' CBM: '+fill);utilization+=fill;if(fill>=.8)wellFilled++;if(v.cbm===.02)assert.deepEqual([r.S.x,r.S.z,r.S.y],[400,250,200]);}
 assert(utilization/a.SHOWCASE.length>=.82);assert(wellFilled>=a.SHOWCASE.length-2);
 assert.match(runtime,/const SHOWCASE_LOADED_MS=8000/);
});
test('handbag rotates or adapts to 0.02 CBM without losing volume',()=>{
 const r=a.packingChoice({handbag:1},.02,false);assert.equal(r.result.placed.length,1);safe(r);assert(Math.abs(a.volumeS(r.S)-20e6)<1);
});
test('mixed products use supported, non-overlapping freight envelopes',()=>{
 const r=a.packingChoice({tshirt:2,jeans:1,car:2,perfume:1,charger:2},.02,false);assert.equal(r.result.placed.length,8);safe(r);
});
test('one additional product preserves all existing placements when space permits',()=>{
 const r=a.packingChoice({tshirt:1},.02,false);const old=r.result.placed[0];const next=a.incremental(r.result.placed,r.S,a.P.car,false);assert(next);assert.equal(next.placed.length,2);assert.deepEqual([next.placed[0].x,next.placed[0].y,next.placed[0].z,next.placed[0].m],[old.x,old.y,old.z,old.m]);safe({S:r.S,result:next});
});
test('recommendation is a tested volume and does not lose the original shipment',async()=>{
 const items={motorcycle:1,handbag:1};
 assert(a.packingChoice(items,.02,false).result.placed.length<2);
 const rec=await a.recommend(items,false,.02);assert(rec);assert(rec.cbm>.02);assert.equal(rec.result.placed.length,2);safe(rec);assert(Math.abs(a.volumeS(rec.S)-rec.cbm*1e9)<1);assert.equal(a.fmtCbm(.123),'0.123');
 const impossible=await a.recommend({motorcycle:200},false,.02);assert.equal(impossible,null);
});
test('fill does not sacrifice requested products in a fitting shipment',()=>{
 const r=a.packingChoice({tshirt:2,car:1,charger:1},.02,false,'auto',true),counts={};for(const c of r.result.placed)counts[c.p.id]=(counts[c.p.id]||0)+1;assert(counts.tshirt>=2&&counts.car>=1&&counts.charger>=1);safe(r);
});

test('carton estimate rejects fractional quantities and invalid dimensions',()=>{
 const e=a.cartonEstimate(['40','25','20','1']);assert(e);assert.equal(e.cbm,.02);assert(e.visualizable);
 assert.equal(a.cartonEstimate(['40','25','20','1.5']),null);
 assert.equal(a.cartonEstimate(['40junk','25','20','1']),null);
 assert.equal(a.cartonEstimate(['0','25','20','1']),null);
 assert.equal(a.cartonEstimate(['-1','25','20','1']),null);
 assert.equal(a.cartonEstimate(['40','25','20','0']),null);
 assert.equal(a.cartonEstimate(['40','25','20','9007199254740992']),null);
 assert.equal(a.cartonEstimate(['40,5','25','20','2']).cbm,.0405);
 const large=a.cartonEstimate(['40','25','20','4000']);assert.equal(large.cbm,80);assert.equal(large.visualizable,false);
});

test('selected underlined mix, compact thumbnails, fixed stage, and inline quantity controls remain scoped',()=>{
 const html=JSON.parse(fs.readFileSync(path.join(dir,'layout.ts'),'utf8').replace(/^export const layout = /,'').trim().replace(/;$/,''));
 assert.match(html,/\.fixed\{flex:none/);
 assert.match(html,/\.mixrail \.chip\[aria-pressed=true\]::after\{left:0;right:0;height:1\.5px/);
 assert.match(html,/#list \.thumb\{width:40px;height:40px;object-fit:contain/);
 assert.match(html,/#list \.thumb\{width:38px;height:38px/);
 assert.match(html,/class="sectionhead shipmenthead"><div class="shipment-heading"><h2>In this shipment<\/h2><div id="shipmentCount"/);
 assert.doesNotMatch(html,/<h[1-6]>Shipment mix<\/h[1-6]>|Swipe to browse|sample preview/i);
 assert.match(html,/id="presets" aria-label="Shipment mix"/);
 assert.doesNotMatch(html,/(?:border(?:-(?:top|bottom|left|right))?|outline):(?:[1-9]\d*(?:\.\d+)?)px/);
 assert.match(runtime,/choice=packingChoice\(next.items,showCbm,false\);showcaseCache.set\(i,choice\);\}S=choice.S;result=pack\(\{\},S,false\)/);
 assert.match(runtime,/S=choice.S;result=choice.result;renderCargoWarnings/);assert.match(runtime,/if\(showcase\)showcaseMetrics\(now\)/);
});
test('remove-all and max menu stays visible at the top and bottom of the scroll viewport',()=>{
 const bounds={left:0,right:343,top:370,bottom:680},box={width:132,height:78};
 for(const anchor of [{right:332,top:380,bottom:416},{right:332,top:640,bottom:676}]){
  const pos=a.rowMenuPosition(anchor,bounds,box);
  assert(pos.top>=bounds.top&&pos.top+box.height<=bounds.bottom);
  assert(pos.left>=bounds.left&&pos.left+box.width<=bounds.right);
 }
 assert(a.rowMenuPosition({right:332,top:640,bottom:676},bounds,box).top<640);
});
test('every catalog product can be placed in a tested feasible capacity',async()=>{
 for(const [id,p] of Object.entries(a.P)){
  const cbm=Math.max(.02,Math.ceil(p.w*p.h*p.d/1e6)/1000);
  let r=a.packingChoice({[id]:1},cbm,false);
  if(r.result.placed.length!==1)r=await a.recommend({[id]:1},false,cbm);
  assert(r&&r.result.placed.length===1,id+': '+p.name);
  safe(r);
 }
});

test('demonstration does not overwrite the customer-selected capacity',()=>{
 a.state.cbm=.02;
 a.stopShowcase();
 assert.equal(a.state.cbm,.02);
 assert.doesNotMatch(runtime,/state\.cbm=showCbm/);
});
test('master cartons never show occupied empty boxes or report the one-carton deficit as the whole shipment deficit',()=>{
 Object.assign(a.state,{items:{motorcycle:1},cbm:3,shape:'auto',fill:true,master:true,protect:false});
 a.compute();let snap=a.snapshot();assert.equal(snap.carton,null);assert(snap.result.placed.length>=1);assert(snap.result.placed.every(c=>c.p.id==='motorcycle'));safe(snap);
 Object.assign(a.state,{items:{tshirt:100},cbm:1,shape:'auto',fill:true,master:true,protect:false});
 a.compute();snap=a.snapshot();assert(snap.carton);assert(snap.result.placed.length>0);assert.equal(snap.result.unplaced.length,Math.max(0,100-snap.result.totals.tshirt));assert(snap.result.totals.tshirt>0);safe(snap);
});

test('flat is a preference, including when boots are added to an existing mix',()=>{
 for(const items of [{boots:1},{boots:1,socks:1,charger:1},{charger:1,socks:1,boots:1}]){
  const fit=a.packingChoice(items,.035,false,'flat');
  assert.equal(fit.result.unplaced.length,0);
  assert.equal(fit.result.placed.length,Object.keys(items).length);
  assert.notEqual(fit.label,'flat');
  assert(Math.abs(a.volumeS(fit.S)-35e6)<1);safe(fit);
  const boots=fit.result.placed.find(c=>c.p.id==='boots');
  assert.equal(boots.sy,a.P.boots.h);
 }
 assert.equal(a.packingChoice({boots:1},.05,false,'flat').label,'flat');
});
test('a real deficit never shrinks boots or drops the mix when recommending',async()=>{
 const items={socks:1,charger:1,boots:1};
 for(const shape of ['flat','tall','compact','auto']){
  assert.equal(a.packingChoice({boots:1},.002,false,shape).result.placed.length,0);
 }
 const fit=await a.recommend(items,false,.02);
 assert(fit.cbm>.026656&&fit.cbm<=.035);
 assert.equal(fit.result.placed.length,3);safe(fit);
 assert.equal(a.packingChoice({boots:1},.027,true,'flat').result.placed.length,0);
});
