// Public operational measurements use the same six decimal places as warehouse pieces.
export function parseCbm(value:unknown):number {
  if(typeof value!=='number' && (typeof value!=='string'||!/^\d+(?:\.\d{1,6}0*)?$/.test(value)))return NaN;
  const n=Number(value);
  if(!Number.isFinite(n)||n<0||n>9999999.999)return NaN;
  const normalized=Math.round(n*1e6)/1e6;
  if(n>0&&normalized===0)return NaN;
  return Math.abs(n-normalized)<=Number.EPSILON*Math.max(68,n)*2?normalized:NaN;
}
export function parseCbmInput(raw:string):number{
 const v=raw.trim().replace(',','.');
 return parseCbm(v.startsWith('.')?'0'+v:v);
}

/** Parse decimal staff input as whole units at the requested scale. Never round a quote. */
function scaledAmount(raw:string,places:number,limit:number):number|null {
 const value=raw.trim().replace(',','.');
 if(!/^(?:\d+|\d*\.\d+)$/.test(value))return null;
 const [whole,part='']=value.split('.');
 if(part.length>places)return null;
 const units=Number(whole+part.padEnd(places,'0'));
 return Number.isSafeInteger(units)&&units>=1&&units<=limit?units:null;
}
export const quoteCents=(raw:string,maxCents:number)=>scaledAmount(raw,2,maxCents);
export function storageRateCents(raw:string,current?:number):number|null {
 if(!raw.trim())return typeof current==='number'&&current>=.01&&current<=100000?current:null;
 const units=scaledAmount(raw,4,10000000);
 return units===null?null:units/100;
}
export function warehouseUsd(cents:unknown,locale:string,rate=false):string {
 if(typeof cents!=='number'||!Number.isFinite(cents)||cents<0||
   (rate?cents<.01||cents>100000:!Number.isSafeInteger(cents)))return '—';
 return 'USD '+(cents/100).toLocaleString(locale,{minimumFractionDigits:2,maximumFractionDigits:rate?Math.max(4,(String(cents).split('.')[1]?.length??0)+2):2,useGrouping:false});
}
export const validServiceCents=(amount:unknown):amount is number=>
 typeof amount==='number'&&Number.isSafeInteger(amount)&&amount>=1&&amount<=1000000;
export function warehouseReturnTotal(row?:{service_cents:number|null;shipping_cents:number|null;return_mode:string|null}):number|null {
 if(!row)return null;
 const {service_cents:fee,shipping_cents:shipping,return_mode:mode}=row;
 if(fee===null||shipping===null||!Number.isSafeInteger(fee)||!Number.isSafeInteger(shipping)||fee<=0||
   shipping<0||shipping>10000000||!Number.isSafeInteger(fee+shipping))return null;
 if(mode==='customer_courier')return shipping===0?fee:null;
 return mode==='arranged'&&shipping>0?fee+shipping:null;
}

/** The shared wallet returns a non-negative numeric balance with scale two. */
export function walletBalanceCents(value:unknown):number|null {
 if(typeof value!=='string'&&typeof value!=='number')return null;
 const raw=String(value);
 if(!/^\d+(?:\.\d{1,2})?$/.test(raw))return null;
 const [whole,fraction='']=raw.split('.');
 const cents=Number(whole+fraction.padEnd(2,'0'));
 return Number.isSafeInteger(cents)?cents:null;
}
