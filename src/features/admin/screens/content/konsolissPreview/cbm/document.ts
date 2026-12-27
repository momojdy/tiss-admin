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
export function calculatorCacheKey(t:CalculatorTheme,copy:KonsolissCopy,locale:string) {
  const signature=JSON.stringify([payload.length,layout.length,locale,t.bg,t.ac,t.tx,t.mu,t.bd,t.inp,t.tint,t.gr,Object.keys(copy).filter(k=>k.startsWith('calc.')).sort().map(k=>[k,copy[k]])]);
  let hash=2166136261;
  for(let i=0;i<signature.length;i++)hash=Math.imul(hash^signature.charCodeAt(i),16777619);
  return 'konsoliss-cbm-v20261228b-'+(hash>>>0).toString(16)+'.html';
}
export const minimumDocumentBytes=payload.length+layout.length;

export function calculatorDocument(t:CalculatorTheme,copy:KonsolissCopy,locale:string) {
  const dark=t.bg.toLowerCase()!=='#fffbd4';
  const style=`<style>
  html,body{background:${color(t.bg,'#FFFBD4')}}
  #konsolissFull{--bg:${color(t.bg,'#FFFBD4')};--red:${color(t.ac,'#A90E02')};--ink:${color(t.tx,'#2B1210')};--sub:${color(t.mu,'#7a5a52')};--line:${color(t.bd,'rgba(169,14,2,.12)')};--in:${color(t.inp,'#fff9c2')};--soft:${color(t.tint,'rgba(169,14,2,.1)')}}
  #konsolissFull .ok{color:${color(t.gr,'#1E8E3E')}}
  #konsolissFull .q,#konsolissFull .f input,#konsolissFull .step input{background:var(--in);color:var(--ink);border-width:.5px}
  #konsolissFull .step input{background:transparent}
  ${dark?'#konsolissFull #view{background:radial-gradient(ellipse at 50% 28%,#2a201e,#17100f 75%)} #konsolissFull .seg,#konsolissFull #zoom button,#konsolissFull .caps .chip:not([aria-pressed=true]),#konsolissFull .actions button[aria-pressed=true],#konsolissFull .step>button,#konsolissFull .bar{background:var(--soft)} #konsolissFull .dim{background:#241a18} #konsolissFull .thumb{background:#29201e}':''}
  </style>`;
  let html=layout.replace('<html>','<html lang="'+esc(locale)+'">').replace('</style>','</style>'+style);
  html=html.replace('<b>CBM calculator</b>','<b>'+esc(copy['calc.heading']||'CBM calculator')+'</b>');
  for (const [id,key,label] of [['inL','calc.length','Length'],['inW','calc.width','Width'],['inH','calc.height','Height'],['inQ','calc.quantity','Quantity']]) {
    html=html.replace('>'+label+'<input id="'+id+'"','>'+esc(copy[key]||label)+'<input id="'+id+'"');
  }
  // Translate only literal text/attributes, before the runtime is appended. Never inject markup from CMS.
  for(const [key,source] of Object.entries(CALCULATOR_COPY_DEFAULTS)){
    if(!copy[key])continue;
    html=html.replaceAll('>'+source+'<','>'+esc(copy[key])+'<')
      .replaceAll('>'+source+'</','>'+esc(copy[key])+'</')
      .replaceAll('placeholder="'+source+'"','placeholder="'+esc(copy[key])+'"');
  }
  const localized=Object.fromEntries(Object.keys(CALCULATOR_COPY_DEFAULTS).map(k=>[k,copy[k]||CALCULATOR_COPY_DEFAULTS[k]]));
  // Navigation is limited to a close action and explicitly tapped HTTPS source references.
  const bridge=`window.__KONSOLISS_EMBEDDED__=true;
  window.__KONSOLISS_CBM_COPY__=${JSON.stringify(localized).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026')};
  document.addEventListener('click',function(e){const a=e.target.closest('a[href]');if(!a)return;const url=a.href;if(!/^https:\\/\\//i.test(url))return;e.preventDefault();if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify({link:url}));else if(window.parent!==window)window.parent.postMessage({link:url},'*');});
  `;
  return html+'<script>'+bridge+payload+'</script></div></body></html>';
}
