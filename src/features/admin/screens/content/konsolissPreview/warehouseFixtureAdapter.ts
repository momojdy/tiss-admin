import {DEFAULT_PALETTE} from '../../../featurePalette/featurePalette/contract';
// The Content Editor is a local rendering sandbox. These methods cannot reach the backend.
export const disabledWarehouseApi={
 rpc:async(_name:string,_args?:any):Promise<{data:any;error:any}>=>({data:null,error:new Error('Fixture-only')}),
 auth:{onAuthStateChange:(_fn:(event:string,session:any)=>void)=>({data:{subscription:{unsubscribe:()=>{}}}})}
};
export const usePaletteDocument=()=>DEFAULT_PALETTE.payload;
