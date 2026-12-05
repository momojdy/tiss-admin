/** Phase 4.2–4.19: existing Home entry wiring only, not release or commerce authorization.
 * Goodies retains its own 4.1 access preflight. More belongs to 4.20 / Phase 15.
 * Canonical identity is independent of CMS display copy, shopping market and vendor activation.
 */
import type { ChannelFeature } from './homeChannelContract';
export type ShortcutBoundary = 'existing' | 'development' | 'missing';
type Definition = Readonly<{feature:ChannelFeature;label:string;slug:string;boundary:ShortcutBoundary;package:number}>;
export const HOME_FEATURE_SHORTCUTS = [
  {feature:'woulib',label:'Woulib',slug:'woulib',boundary:'existing',package:2},
  {feature:'services',label:'Services',slug:'services',boundary:'development',package:3},
  {feature:'globiz',label:'Globiz',slug:'globiz',boundary:'missing',package:4},
  {feature:'konsoliss',label:'Konsoliss',slug:'konsoliss',boundary:'existing',package:5},
  {feature:'stayz',label:'Stays',slug:'stays',boundary:'existing',package:6},
  {feature:'flyz',label:'Flyz',slug:'flyz',boundary:'existing',package:7},
  {feature:'habita',label:'Habita',slug:'habita',boundary:'development',package:8},
  {feature:'rideza',label:'Rideza',slug:'rideza',boundary:'development',package:9},
  {feature:'frenzies',label:'Frenzies',slug:'frenzies',boundary:'existing',package:10},
  {feature:'artsLits',label:'Arts & Lits',slug:'arts_lits',boundary:'existing',package:11},
  {feature:'streamz',label:'Streamz',slug:'streamz',boundary:'missing',package:12},
  {feature:'gatherz',label:'Gatherz',slug:'gatherz',boundary:'existing',package:13},
  {feature:'glowz',label:'Glowz',slug:'glowz',boundary:'existing',package:14},
  {feature:'prezo',label:'Prezo',slug:'prezo',boundary:'existing',package:15},
  {feature:'topup',label:'Top Up',slug:'top_up',boundary:'missing',package:16},
  {feature:'dealz',label:'Deals',slug:'deals',boundary:'missing',package:17},
  {feature:'bidz',label:'Bidz',slug:'bidz',boundary:'development',package:18},
  {feature:'lutz',label:'Lutz',slug:'lutz',boundary:'missing',package:19},
] as const satisfies readonly Definition[];
export type HomeFeatureShortcut = typeof HOME_FEATURE_SHORTCUTS[number];
export type HomeShortcutId = HomeFeatureShortcut['feature'];
export type HomeShortcutCallbacks = Partial<Record<HomeShortcutId,()=>void>>;
export function shortcutByLabel(label: unknown): HomeFeatureShortcut | undefined {
  return HOME_FEATURE_SHORTCUTS.find(entry=>entry.label===label);
}
export function shortcutBySlug(slug: unknown): HomeFeatureShortcut | undefined {
  return HOME_FEATURE_SHORTCUTS.find(entry=>entry.slug===slug);
}
export function shortcutMayOpen(entry:HomeFeatureShortcut, development:boolean, callback:unknown):boolean {
  return entry.boundary!=='missing' && (entry.boundary!=='development'||development===true) && typeof callback==='function';
}
export function dispatchHomeFeatureShortcut(label:unknown,development:boolean,callbacks:HomeShortcutCallbacks,onUnavailable:(entry:HomeFeatureShortcut)=>void,requestEntry?:(entry:HomeFeatureShortcut,onOpen:()=>void)=>void):'ignored'|'opened'|'unavailable'|'pending' {
  const entry=shortcutByLabel(label);
  if(!entry)return 'ignored';
  const callback=callbacks[entry.feature];
  if(shortcutMayOpen(entry,development,callback)){
    try{if(requestEntry){requestEntry(entry,callback!);return 'pending';}callback!();return 'opened';}catch{/* Keep Home available if host routing throws. */}
  }
  onUnavailable(entry);
  return 'unavailable';
}
