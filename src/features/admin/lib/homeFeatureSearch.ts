/** Feature-name matching for future universal search results (founder requirement, recorded during 5.2).
 * A feature result is NOT a commercial listing. The caller must supply the currently server-authorized
 * feature IDs for the active context. No default release allowlist, routing, retrieval, or UI is wired here.
 */
import { CHANNEL_FEATURES, type ChannelFeature } from './homeChannelContract';

const LOGO_BASE='https://raw.githubusercontent.com/momojdy/tiss_icons_assets/refs/heads/main/';
type FeatureBrand=Readonly<{feature:ChannelFeature;label:string;file:string;aliases?:readonly string[]}>;
const BRANDS:readonly FeatureBrand[]=[
  {feature:'goodies',label:'Goodies',file:'Goodies.PNG'},
  {feature:'woulib',label:'Woulib',file:'Woulib.PNG'},
  {feature:'services',label:'Services',file:'Services.PNG'},
  {feature:'globiz',label:'Globiz',file:'Globiz.PNG'},
  {feature:'konsoliss',label:'Konsoliss',file:'Konsoliss.PNG'},
  {feature:'stayz',label:'Stays',file:'stays.PNG',aliases:['Stayz']},
  {feature:'flyz',label:'Flyz',file:'Flyz.PNG'},
  {feature:'habita',label:'Habita',file:'Habita.PNG'},
  {feature:'rideza',label:'Rideza',file:'Rideza%20.PNG'},
  {feature:'frenzies',label:'Frenzies',file:'Frenzies.PNG'},
  {feature:'artsLits',label:'Arts & Lits',file:'Arts_lits.PNG'},
  {feature:'streamz',label:'Streamz',file:'Streamz.PNG'},
  {feature:'gatherz',label:'Gatherz',file:'Gatherz.PNG'},
  {feature:'glowz',label:'Glowz',file:'Glowz.PNG'},
  {feature:'prezo',label:'Prezo',file:'Prezo%20.PNG'},
  {feature:'topup',label:'Top Up',file:'Topup.PNG'},
  {feature:'dealz',label:'Deals',file:'Deals.PNG',aliases:['Dealz']},
  {feature:'bidz',label:'Bidz',file:'Bidz.PNG'},
  {feature:'lutz',label:'Lutz',file:'Lutz.PNG'},
];
// More and Wallet are utilities; Sourcing+ has no verified current home brand asset/route.
// Do not invent a logo or conflate Lutz with the legacy Potssy workspace.
export type FeatureSearchResult=Readonly<{type:'feature';feature:ChannelFeature;title:string;logoUrl:string;target:Readonly<{type:'feature';feature:ChannelFeature}>}>;
const normalize=(s:string)=>s.normalize('NFKC').trim().toLowerCase().replace(/[\s&]+/g,'');
/** Search only known names/prefixes, filtered BEFORE ranking. A missing or malformed permission snapshot fails closed.
 * The input array is a structural boundary, not proof of authorization. Live server context/release
 * validation, published CMS brand overrides, UI, and action-time route checks belong to 3.2/3.7/3.9/5.11.
 */
export function matchHomeFeatureNames(query:unknown,allowedFeatures:unknown):readonly FeatureSearchResult[]{
  if(typeof query!=='string'||query.length>256||/[\u0000-\u001f\u007f-\u009f]/.test(query)||!Array.isArray(allowedFeatures)||allowedFeatures.length>CHANNEL_FEATURES.length)return [];
  const granted=Array.from(allowedFeatures);
  if(!granted.every(x=>CHANNEL_FEATURES.some(f=>x===f))||new Set(granted).size!==granted.length)return [];
  const q=normalize(query);if(!q)return [];
  const allowed=new Set(granted);
  return BRANDS.flatMap(b=>{
    if(!allowed.has(b.feature))return [];
    const names=[b.label,b.feature,...(b.aliases??[])].map(normalize);
    if(!names.some(n=>n.startsWith(q)))return [];
    const result:FeatureSearchResult={type:'feature',feature:b.feature,title:b.label,logoUrl:LOGO_BASE+b.file,target:{type:'feature',feature:b.feature}};
    return [{exact:names.some(n=>n===q),result}];
  }).sort((a,b)=>Number(b.exact)-Number(a.exact)).map(x=>x.result);
}
