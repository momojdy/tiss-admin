// Public operational measurements use the same six decimal places as warehouse pieces.
export function parseCbm(value:unknown):number {
  if(typeof value!=='number' && (typeof value!=='string'||!/^\d+(?:\.\d{1,6}0*)?$/.test(value)))return NaN;
  const n=Number(value);
  if(!Number.isFinite(n)||n<0||n>9999999.999)return NaN;
  const normalized=Math.round(n*1e6)/1e6;
  if(n>0&&normalized===0)return NaN;
  return Math.abs(n-normalized)<=Number.EPSILON*Math.max(1,n)*2?normalized:NaN;
}
export function parseCbmInput(raw:string):number{
 const v=raw.trim().replace(',','.');
 return parseCbm(v.startsWith('.')?'0'+v:v);
}
