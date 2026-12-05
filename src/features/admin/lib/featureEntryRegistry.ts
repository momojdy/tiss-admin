/** Phase 4.24: server-owned compatibility navigation metadata, never source/action authorization.
 * The compiled baseline is a maximum compatibility boundary, not a local grant.
 * An absent, malformed, widened or unauthenticated registry cannot authorize a new Home shortcut entry.
 */
import type { ChannelFeature } from './homeChannelContract';
export const FEATURE_ENTRY_RPC='wantiss_feature_entry_registry_v1';
export type FeatureEntryPolicy='legacy_source'|'legacy_goodies'|'development_only'|'unavailable';
export const FEATURE_ENTRY_BASELINE={
  woulib:'legacy_source',
  konsoliss:'legacy_source',
  stayz:'legacy_source',
  flyz:'legacy_source',
  frenzies:'legacy_source',
  artsLits:'legacy_source',
  gatherz:'legacy_source',
  glowz:'legacy_source',
  prezo:'legacy_source',
  goodies:'legacy_goodies',
  services:'development_only',
  habita:'development_only',
  rideza:'development_only',
  bidz:'development_only',
  globiz:'unavailable',
  streamz:'unavailable',
  topup:'unavailable',
  dealz:'unavailable',
  lutz:'unavailable',
  sourcingPlus:'unavailable',
} as const satisfies Record<ChannelFeature,FeatureEntryPolicy>;
export type FeatureEntryRegistry=Readonly<Record<ChannelFeature,FeatureEntryPolicy>>;
const ids=Object.keys(FEATURE_ENTRY_BASELINE) as ChannelFeature[];
const own=(o:object,k:PropertyKey)=>Object.prototype.hasOwnProperty.call(o,k);
const object=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
const exact=(o:Record<string,unknown>,keys:string[])=>Object.keys(o).length===keys.length&&keys.every(k=>own(o,k));
export function decodeFeatureEntryRegistry(value:unknown):FeatureEntryRegistry|null{
  const o=object(value);
  if(!o||!exact(o,['v','policy','new_release','market_grant','entries'])||o.v!==1||o.policy!=='legacy_compatibility'||o.new_release!==false||o.market_grant!==false||!Array.isArray(o.entries)||o.entries.length!==ids.length)return null;
  const out:Partial<Record<ChannelFeature,FeatureEntryPolicy>>=Object.create(null);
  for(const raw of o.entries){
    const row=object(raw);
    if(!row||!exact(row,['feature','entry'])||typeof row.feature!=='string'||!own(FEATURE_ENTRY_BASELINE,row.feature))return null;
    const id=row.feature as ChannelFeature;
    if(own(out,id)||(row.entry!==FEATURE_ENTRY_BASELINE[id]&&row.entry!=='unavailable'))return null;
    out[id]=row.entry as FeatureEntryPolicy;
  }
  return ids.every(id=>own(out,id))?Object.freeze(out) as FeatureEntryRegistry:null;
}
/** Only a validated server response and local build guard allow compatibility navigation.
 * Goodies must additionally pass get_my_goodies_access_status. No market or release input exists.
 */
export function allowsFeatureEntry(registry:FeatureEntryRegistry|null,feature:unknown,development:boolean):boolean{
  if(!registry||typeof feature!=='string'||!own(FEATURE_ENTRY_BASELINE,feature)||!own(registry,feature))return false;
  const id=feature as ChannelFeature,policy=registry[id];
  return policy===FEATURE_ENTRY_BASELINE[id]&&(policy==='legacy_source'||policy==='legacy_goodies'||(policy==='development_only'&&development===true));
}
export type RegistrySession={userId:string;token:string};
export async function checkFeatureEntry(owner:string,feature:ChannelFeature,development:boolean,readSession:()=>Promise<RegistrySession|null>,readRegistry:(signal:AbortSignal)=>Promise<{data:unknown;error:unknown}>,signal:AbortSignal):Promise<boolean>{
  try{
    if(!owner||signal.aborted)return false;
    const before=await readSession();
    if(!before||before.userId!==owner||!before.token||signal.aborted)return false;
    const {data,error}=await readRegistry(signal);
    if(error||signal.aborted||!allowsFeatureEntry(decodeFeatureEntryRegistry(data),feature,development))return false;
    const after=await readSession();
    return !signal.aborted&&!!after&&after.userId===owner&&after.token===before.token;
  }catch{return false;}
}
