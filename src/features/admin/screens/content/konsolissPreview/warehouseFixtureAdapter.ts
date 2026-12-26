import {DEFAULT_PALETTE} from '../../../featurePalette/featurePalette/contract';
// The Content Editor is a local rendering sandbox. These methods cannot reach the backend.
export const disabledWarehouseApi={
 rpc:async(_name:string,_args?:any):Promise<{data:any;error:any}>=>({data:null,error:new Error('Fixture-only')}),
 from:(_table:string)=>({select:(_columns:string)=>({eq:(_key:string,_value:unknown)=>({maybeSingle:async():Promise<{data:{balance:number}|null;error:Error}>=>({data:null,error:new Error('Fixture-only')})})})}),
 auth:{getUser:async()=>({data:{user:null as {id:string}|null},error:new Error('Fixture-only')}),onAuthStateChange:(_fn:(event:string,session:any)=>void)=>({data:{subscription:{unsubscribe:()=>{}}}})}
};
export const usePaletteDocument=()=>DEFAULT_PALETTE.payload;
