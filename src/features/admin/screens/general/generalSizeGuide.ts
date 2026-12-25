/** Explicit seller/supplier size data only. No inferred body or shoe measurements. */
export type GeneralSizeRow={size:string;lengthMm:number}|{size:string;height:[number,number];weight:[number,number]};
export type GeneralSizeGuide={kind:'shoe'|'garment';rows:GeneralSizeRow[]};
export function readGeneralSizeGuide(description:string,sizes:readonly string[]):GeneralSizeGuide|null{
 const sizeKey=(value:string)=>value.trim().toUpperCase().replace(/\.$/,'').replace(/^(X{2,8})L$/,(_,xs:string)=>xs.length+'XL');
 const allowed=new Map<string,string>();
 for(const value of sizes){const key=sizeKey(value);if(allowed.has(key)&&allowed.get(key)!==value)return null;allowed.set(key,value);}
 const line=description.split(/\r?\n/).find(v=>/^Supplier size chart — (shoe internal length \(mm\)|height\/weight \(cm\/kg\)):/i.test(v));
 if(!line)return null;
 const kind=line.includes('shoe internal length')?'shoe':'garment';
 const rows:GeneralSizeRow[]=[];const seen=new Set<string>();
 for(const item of line.slice(line.indexOf(':')+1).trim().replace(/\.$/,'').split(';')){
  const m=kind==='shoe'?item.trim().match(/^([^=]+)=(\d{2,3})$/):item.trim().match(/^([^=]+)=(\d{2,3})[–-](\d{2,3})\/(\d{2,3}(?:\.\d{1,2})?)[–-](\d{2,3}(?:\.\d{1,2})?)$/);
  if(!m)return null;
  const size=allowed.get(sizeKey(m[1]));if(!size||seen.has(size))return null;
  seen.add(size);
  if(kind==='shoe'){
   const lengthMm=Number(m[2]);if(lengthMm<100||lengthMm>400)return null;
   rows.push({size,lengthMm});
  }else{
   const [h1,h2,w1,w2]=m.slice(2).map(Number);
   if(h1<50||h2>250||h1>h2||w1<10||w2>300||w1>w2)return null;
   rows.push({size,height:[h1,h2],weight:[w1,w2]});
  }
 }
 return rows.length>1?{kind,rows}:null;
}
/** Match only a supplied chart row, not a made-up fit estimate. */
export function matchGeneralSize(guide:GeneralSizeGuide,available:readonly string[],first:number,second?:number):string|null{
 if(!Number.isFinite(first)||first<=0)return null;
 const matches=guide.rows.filter(row=>available.includes(row.size)&&('lengthMm'in row?row.lengthMm===first:
  Number.isFinite(second)&&first>=row.height[0]&&first<=row.height[1]&&second!>=row.weight[0]&&second!<=row.weight[1]));
 return matches.length===1?matches[0].size:null;
}

/** A supplier measurement table is garment dimensions, never a body-size recommendation.
 * Recognize only documented column names and numbers; reject ambiguous/mixed product scopes.
 */
export const garmentColumns=['length','chest','half chest','shoulder','shoulder width','sleeve','sleeve length','sleeve opening','armhole','shirt length','shorts length','waist','hip','half hip','leg opening','inseam','front rise','back rise','front rise including waist','back rise including waist','half thigh','thigh','center back length','front length','back length'] as const;
export type GarmentColumn=typeof garmentColumns[number];
export type GeneralGarmentTable={unit?:'cm'|'unlabelled';scope?:'featured';tolerance?:string;part:'garment'|'top'|'shorts';columns:GarmentColumn[];rows:{size:string;measurements:number[]}[]};
const canonicalSize=(v:string)=>v.trim().toUpperCase().replace(/\.$/,'').replace(/^(X{2,8})L$/,(_,xs:string)=>xs.length+'XL');
export function readGeneralGarmentTables(source:string,sizes?:readonly string[]):GeneralGarmentTable[]{
 // Never generalize the main item's chart to a distinct garment or promotional SKU.
 if(/\b(?:separate (?:plain-white|supplier|200g|purple)|different pair|other designs|shorts only|polo only)\b/i.test(source))return [];
 const allowed=sizes?new Map(sizes.map(s=>[canonicalSize(s),s])):undefined;
 if(allowed&&allowed.size!==sizes!.length)return [];
 const result:GeneralGarmentTable[]=[];
 for(const line of source.split(/\r?\n/)){
  const match=line.match(/^Supplier (?:(top|shorts) )?(?:garment )?measurements \(cm; ([^)]+)\): (.+)$/i);
  if(!match)continue;
  const columns=match[2].split('/').map(v=>v.trim().toLowerCase());
  if(!columns.length||columns.length>10||columns.some(v=>!garmentColumns.includes(v as GarmentColumn))||new Set(columns).size!==columns.length)continue;
  const table=match[3].split(/\.\s/)[0].replace(/\.$/,'');
  const rows:GeneralGarmentTable['rows']=[];
  const seen=new Set<string>();
  let valid=true;
  for(const item of table.split(';')){
   const row=item.trim().match(/^([A-Za-z0-9.-]+) ([0-9]+(?:\.\d+)?(?:\/[0-9]+(?:\.\d+)?)+)$/);
   if(!row){valid=false;break;}
   const key=canonicalSize(row[1]),size=allowed?allowed.get(key):row[1];
   const values=row[2].split('/').map(Number);
   if(!size||seen.has(key)||values.length!==columns.length||values.some(v=>!Number.isFinite(v)||v<=0||v>1000)){valid=false;break;}
   seen.add(key);rows.push({size,measurements:values});
  }
  if(valid&&rows.length>=2)result.push({part:(match[1]?.toLowerCase()??'garment') as GeneralGarmentTable['part'],columns:columns as GarmentColumn[],rows});
 }
 return result;
}

/** Validate the private source-evidence RPC's public projection. Only actual listed
 * size labels can appear; a partial supplier chart is not a size recommendation.
 * Unknown units are preserved, never interpreted as centimetres. */
export function readVerifiedGarmentTables(evidence:unknown,sizes:readonly string[]):GeneralGarmentTable[]{
 if(!Array.isArray(evidence)||evidence.length>12)return [];
 const allowed=new Map(sizes.map(v=>[canonicalSize(v),v]));
 if(allowed.size!==sizes.length)return [];
 const result:GeneralGarmentTable[]=[];
 for(const t of evidence){
  if(!t||typeof t!=='object'||t.scope!=='featured'||!['cm','unlabelled'].includes(t.unit)||!['garment','top','shorts'].includes(t.part))continue;
  if(!Array.isArray(t.columns)||t.columns.length<1||t.columns.length>10||t.columns.some((c:GarmentColumn)=>!garmentColumns.includes(c))||new Set(t.columns).size!==t.columns.length)continue;
  if(!Array.isArray(t.rows)||t.rows.length>40)continue;
  const seen=new Set<string>(),rows:GeneralGarmentTable['rows']=[];let valid=true;
  for(const r of t.rows){
   if(!r||typeof r.size!=='string'||!Array.isArray(r.measurements)||r.measurements.length!==t.columns.length||r.measurements.some((v:unknown)=>typeof v!=='number'||!Number.isFinite(v)||v<=0||v>1000)){valid=false;break;}
   const key=canonicalSize(r.size);if(seen.has(key)){valid=false;break;}seen.add(key);
   const size=allowed.get(key);if(size)rows.push({size,measurements:r.measurements});
  }
  if(valid&&rows.length>=2)result.push({part:t.part,scope:'featured',unit:t.unit,columns:t.columns,rows,tolerance:typeof t.tolerance==='string'&&/^\d+(?:[–-]\d+)?$/.test(t.tolerance)&&t.unit==='cm'?t.tolerance:undefined});
 }
 return result;
}
