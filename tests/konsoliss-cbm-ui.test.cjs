const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../src/features/admin/screens/content/konsolissPreview/cbm');
const literal=(name,prefix)=>JSON.parse(fs.readFileSync(path.join(dir,name),'utf8').replace(prefix,'').trim().replace(/;$/,''));
const html=literal('layout.ts',/^export const layout = /);
const runtime=fs.readdirSync(dir).filter(name=>/^payload\d+\.ts$/.test(name)).sort().map(name=>literal(name,/^export default /)).join('');

function harness(){
 const nodes={},timers=new Map(),messages=[],errors=[];let timerId=0,now=0;
 const descendants=n=>n.children.flatMap(c=>[c,...descendants(c)]);
 class Node{
  constructor(tag='div',id=''){Object.assign(this,{tag,id,children:[],dataset:{},style:{},attrs:{},classList:{toggle(){}},hidden:false,value:'',scrollTop:0,scrollLeft:0,clientWidth:390,clientHeight:240,width:128,height:128,isConnected:true});}
  set textContent(v){this.text=String(v);this.children=[];}get textContent(){return this.text||this.children.map(x=>x.textContent).join('');}
  append(...e){for(const v of e){v.parentElement=this;this.children.push(v);}}
  setAttribute(k,v){this.attrs[k]=String(v);}
  addEventListener(){}
  getBoundingClientRect(){if(this.id==='lower')return {top:370,bottom:720,left:0,right:390,width:390,height:350};if(this.className==='morebtn')return {top:650,bottom:686,left:350,right:374,width:24,height:36};if(this.className==='rowpanel')return {top:0,bottom:78,left:0,right:132,width:132,height:78};return {top:0,bottom:50,left:0,right:390,width:390,height:this.children.length*50};}
  querySelector(q){if(q.startsWith('#'))return nodes[q.slice(1)]||null;return descendants(this).find(n=>'.'+n.className===q)||null;}
  querySelectorAll(q){if(q.startsWith('#')){const id=q.match(/^#(\w+)/)?.[1];return (nodes[id]?.children||[]).filter(n=>!q.includes('[data-pid]')||n.dataset.pid);}if(q.startsWith('.'))return Object.values(nodes).flatMap(descendants).filter(n=>'.'+n.className===q);return [];}
 }
 function canvas(cv){const g=new Proxy({}, {get(o,k){if(k in o)return o[k];if(k==='getImageData'||k==='createImageData')return (x,y,w,h)=>{if(w===undefined){w=x;h=y;}return {data:new Uint8ClampedArray(w*h*4),width:w,height:h};};if(k==='createLinearGradient'||k==='createRadialGradient')return ()=>({addColorStop(){}});if(k==='measureText')return s=>({width:String(s).length*7});return ()=>{};},set(o,k,v){o[k]=v;return true;}});cv.getContext=type=>type==='webgl'?null:g;return cv;}
 for(const m of html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"[^>]*>/g)){const n=new Node(m[1],m[2]);if(m[1]==='canvas')canvas(n);nodes[m[2]]=n;n.hidden=/\shidden(?:[\s=>]|$)/.test(m[0]);const val=m[0].match(/\bvalue="([^"]+)"/);if(val)n.value=val[1];}
 function setTimer(fn,ms){timers.set(++timerId,{fn,when:now+ms});return timerId;}
 async function advance(ms){const end=now+ms;for(;;){const first=[...timers].sort((a,b)=>a[1].when-b[1].when)[0];if(!first||first[1].when>end)break;timers.delete(first[0]);now=first[1].when;first[1].fn();await new Promise(setImmediate);}now=end;ctx.tickShowcase?.();await new Promise(setImmediate);}
 const window={ReactNativeWebView:{postMessage:e=>messages.push(e)},addEventListener(){},parent:{}};
 const ctx={console:{...console,error:(...a)=>errors.push(a.join(' '))},performance:{now:()=>now},atob,window,document:{hidden:false,addEventListener(){},getElementById:id=>nodes[id],createElement:t=>t==='canvas'?canvas(new Node(t)):new Node(t)},setTimeout:setTimer,clearTimeout:i=>timers.delete(i),requestAnimationFrame:()=>1,cancelAnimationFrame(){},matchMedia:()=>({matches:false})};vm.createContext(ctx);vm.runInContext(runtime.replace(/\bstart\(\);\s*\}\)\(\);\s*$/,'globalThis.tickShowcase=()=>{if(showcase)showcaseMetrics(performance.now());};start();})();'),ctx);
 return {nodes,advance,messages,errors};
}

test('complete calculator interaction: changing showcase, true selection, fit recommendation, undo, controls and carton calculation',async()=>{
 const {nodes:n,advance,messages,errors}=harness();
 assert.deepEqual(messages,['ready'],errors.join('\n'));assert.equal(n.shipmentCount.textContent,'0 items');assert.equal(n.placed.textContent,'0');assert.equal(n.pl.textContent,'items shown');assert.equal(n.presets.children[0].textContent,'Mixed products');assert(!n.presets.children.some(x=>/Starter mix|Everyday mix|Everyday essentials/i.test(x.textContent)));assert(n.presets.children.some(x=>x.textContent==='Clothing'));
 await advance(2999);assert.equal(n.placed.textContent,'0');await advance(1);assert.equal(n.placed.textContent,'0');assert.match(n.advice.textContent,/battery/);await advance(600);assert(Number(n.placed.textContent)>0&&Number(n.placed.textContent)<12);await advance(3000);assert.equal(n.placed.textContent,'12');assert.equal(n.shipmentCount.textContent,'0 items');
 await advance(4400);assert.equal(n.placed.textContent,'0');assert.notEqual(n.capLabel.textContent,'0.02 CBM');await advance(3000);assert.equal(n.placed.textContent,'0');await advance(3500);assert.notEqual(n.placed.textContent,'0');
 n.addToggle.onclick();await advance(12);assert.equal(n.capLabel.textContent,'0.02 CBM');assert.equal(n.placed.textContent,'0 of 0');assert.equal(n.pl.textContent,'items placed');assert.equal(n.adder.hidden,false);
 n.q.oninput({target:{value:'leather handbag'}});const row=n.catalog.children.find(x=>x.dataset.pid==='handbag');assert(row);row.onclick();await advance(12);assert.equal(n.placed.textContent,'1 of 1');assert.equal(n.list.children.length,1);n.presets.children[0].onclick();assert.equal(n.shipmentCount.textContent,'1 item');assert.match(n.flash.textContent,/Clear your shipment/);
 let step=n.list.children[0].children[2];step.children[2].onclick();await advance(12);assert.equal(n.shipmentCount.textContent,'2 items');assert.notEqual(n.placed.textContent,'2 of 2');await advance(500);
 const rec=n.advice.children.find(x=>x.tag==='button');assert(rec&&!rec.disabled,rec?.textContent);assert.match(rec.textContent,/^Use [\d.]+ CBM$/);rec.onclick();assert.equal(n.placed.textContent,'2 of 2');
 step=n.list.children[0].children[2];const menu=step.children[3];menu.children[0].onclick({stopPropagation(){}});assert.equal(menu.children[1].hidden,false);menu.children[1].children[1].onclick();await advance(12);assert.equal(n.shipmentCount.textContent,'0 items');
 n.flash.children[0].onclick();await advance(12);assert.equal(n.shipmentCount.textContent,'2 items');
 n.explode.onclick({target:n.explode});assert.equal(n.explode.textContent,'Packed view');n.explode.onclick({target:n.explode});assert.equal(n.explode.textContent,'Unpack view');
 n.human.onclick({target:n.human});assert.equal(n.humanlabel.hidden,false);n.human.onclick({target:n.human});assert.equal(n.humanlabel.hidden,true);
 n.front.onclick();n.side.onclick();n.top.onclick();n.v3d.onclick();n.zin.onclick();n.zout.onclick();n.replay.onclick();
 n.clear.onclick();await advance(12);n.q.oninput({target:{value:'perfume, boxed'}});n.catalog.children.find(x=>x.dataset.pid==='perfume').onclick();await advance(12);assert.match(n.advice.textContent,/restricted cargo need approval/);
 n.custom.value='.123';n.apply.onclick();await advance(12);assert.equal(n.capLabel.textContent,'0.123 CBM');n.caps.children.find(x=>x.dataset.k===.02).onclick();await advance(12);assert.equal(n.custom.value,'');
 n.inL.value='40';n.inW.value='25';n.inH.value='20';n.inQ.value='2';n.inQ.oninput();assert.equal(n.est.textContent,'0.040 CBM');n.see.onclick();await advance(12);assert.equal(n.capLabel.textContent,'0.04 CBM');assert.equal(n.placed.textContent,'2 of 2');
 n.closePreview.onclick();assert.deepEqual(messages,['ready','close']);assert.equal(errors.length,0,errors.join('\n'));
});
