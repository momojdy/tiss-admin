import catalog from './stayzLabelCatalog.json';
export const STAYZ_CONTENT_KEY = 'stayz.content';
export const STAYZ_LABEL_CATALOG = catalog;
export type StayzLabels = Record<string,string>;
const allowed = new Map(catalog.map(label=>[label.key,label.kind]));
export function parseStayzLabels(payload:unknown):StayzLabels {
 const source=(payload as {labels?:unknown}|null)?.labels;
 if(!source||typeof source!=='object'||Array.isArray(source))return {};
 const result:StayzLabels={};
 for(const [key,value] of Object.entries(source)) {
  const kind=allowed.get(key);
  if(!kind||typeof value!=='string'||value.length>2000)continue;
  if(!value.trim()&&!['text','sub','body'].includes(kind))continue;
  result[key]=value;
 }
 return result;
}
export const serializeStayzLabels = (labels:StayzLabels) => JSON.stringify(Object.fromEntries(Object.keys(labels).sort().map(key=>[key,labels[key]])));
