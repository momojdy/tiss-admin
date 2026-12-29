import {layout} from './layout';
import {payload} from './payload';
import type {KonsolissCopy} from '../cms/catalog';
import {CALCULATOR_COPY_DEFAULTS} from './copy';

export type CalculatorTheme = {bg:string; tx:string; mu:string; ac:string; tint:string; card:string; bd:string; gr:string; inp:string};
export type CalculatorProps = { t:CalculatorTheme; copy:KonsolissCopy; locale:string; onClose:()=>void; fallback:()=>React.ReactNode; previewHeight?:number; onSelectCopy?:(key:string)=>void };

const esc = (s:unknown) => String(s??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const color = (s:string, fallback:string) => /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s]+\))$/i.test(s) ? s : fallback;

// A session keeps its initial document inputs. Unrelated CMS updates must not
// reset a customer's shipment; current content is picked up on the next open.
let bundleSignature:string|undefined;
const hashText=(source:string,hash=2166136261)=>{for(let i=0;i<source.length;i++)hash=Math.imul(hash^source.charCodeAt(i),16777619);return hash>>>0;};
function bundleKey(){return bundleSignature??=(hashText(layout,hashText(payload))).toString(16);}
export function calculatorCacheKey(t:CalculatorTheme,copy:KonsolissCopy,locale:string) {
  const signature=JSON.stringify([bundleKey(),locale,t.bg,t.ac,t.tx,t.mu,t.bd,t.inp,t.tint,t.gr,Object.keys(copy).filter(k=>k.startsWith('calc.')||k==='common.close').sort().map(k=>[k,copy[k]])]);
  return 'konsoliss-cbm-v20261228c-'+hashText(signature).toString(16)+'.html';
}
export const minimumDocumentBytes=payload.length+layout.length;

export function calculatorDocument(t:CalculatorTheme,copy:KonsolissCopy,locale:string) {
  const dark=t.bg.toLowerCase()!=='#fffbd4';
  const style=`<style>
  html,body{background:${color(t.bg,'#FFFBD4')}}
  #konsolissFull{--bg:${color(t.bg,'#FFFBD4')};--red:${color(t.ac,'#A90E02')};--ink:${color(t.tx,'#2B1210')};--sub:${color(t.mu,'#7a5a52')};--line:${color(t.bd,'rgba(169,14,2,.12)')};--in:${color(t.inp,'#fff9c2')};--soft:${color(t.tint,'rgba(169,14,2,.1)')}}
  #konsolissFull .header{margin-bottom:6px}
  #konsolissFull .header+ .capacityStripe{height:20px;background:var(--red);margin:0 -12px 6px}
  #konsolissFull .fitDialog{color:var(--ink);background:var(--bg);border:none;border-radius:18px;padding:22px 18px 18px;width:min(315px,88vw);max-height:88vh;overflow:auto;box-shadow:0 12px 44px #0003}
  #konsolissFull .fitDialog::backdrop{background:rgba(20,10,8,.45)}
  #konsolissFull .fitDialog p{font-size:14px;line-height:1.55;margin:4px 28px 18px 0;overflow-wrap:anywhere}
  #konsolissFull .fitClose{position:absolute;right:3px;top:3px;width:44px;height:44px;color:var(--red);font-size:23px;background:transparent}
  #konsolissFull .fitDialog .primary{width:100%;min-height:44px}
  #konsolissFull .ok{color:${color(t.gr,'#1E8E3E')}}
  #konsolissFull .q,#konsolissFull .f input,#konsolissFull .step input{background:var(--in);color:var(--ink);border-width:.5px}
  #konsolissFull .step input{background:transparent}
  ${dark?'#konsolissFull #view{background:radial-gradient(ellipse at 50% 28%,#2a201e,#17100f 75%)} #konsolissFull .seg,#konsolissFull #zoom button,#konsolissFull .caps .chip:not([aria-pressed=true]),#konsolissFull .actions button[aria-pressed=true],#konsolissFull .step>button,#konsolissFull .bar{background:var(--soft)} #konsolissFull .dim{background:#241a18} #konsolissFull .thumb{background:#29201e}':''}
  </style>`;
  let html=layout.replace('<div class="chips caps"', '<div class="capacityStripe" aria-hidden="true"></div><div class="chips caps"').replace('<html>','<html lang="'+esc(locale)+'">').replace('</style>','</style>'+style);
  // One pass over the original literals: CMS copy is escaped and never re-translated.
  // Callback replacements also preserve literal dollar signs in administrator copy.
  const labels=new Map(Object.entries(CALCULATOR_COPY_DEFAULTS).map(([key,source])=>[source,copy[key]||source]));
  for(const [key,source] of [['heading','CBM calculator'],['length','Length'],['width','Width'],['height','Height'],['quantity','Quantity']])labels.set(source,copy['calc.'+key]||source);
  html=html.replace(/>([^<>]+)(?=<)/g,(whole,source)=>labels.has(source)?'>'+esc(labels.get(source)):whole)
    .replace(/placeholder="([^"]*)"/g,(whole,source)=>labels.has(source)?'placeholder="'+esc(labels.get(source))+'"':whole);
  const localized=Object.fromEntries(Object.keys(CALCULATOR_COPY_DEFAULTS).map(k=>[k,copy[k]||CALCULATOR_COPY_DEFAULTS[k]]));
  localized['calc.close']=copy['common.close']||'Close';
  // Navigation is limited to a close action and explicitly tapped HTTPS source references.
  const bridge=`window.__KONSOLISS_EMBEDDED__=true;
  window.__KONSOLISS_CBM_COPY__=${JSON.stringify(localized).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026')};
  document.addEventListener('click',function(e){const a=e.target.closest('a[href]');if(!a)return;const url=a.href;if(!/^https:\\/\\//i.test(url))return;e.preventDefault();if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify({link:url}));else if(window.parent!==window)window.parent.postMessage({link:url},'*');});
  `;
  return html+'<script>'+bridge+payload+'</script></div></body></html>';
}
