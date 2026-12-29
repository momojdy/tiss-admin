import {parseCbm} from './konsolissNumbers';
export type KonsolissContainerOccupancy = {
  containerType:'40HQ';
  capacityCbm:number;
  loadedCbm:number;
  otherCargoCbm:number;
  yourSpaceCbm:number; // physically loaded customer cargo, not reserved space
  yourAllocatedCbm:number|null;
  freeCbm:number;
};

export function parseKonsolissOccupancy(data:unknown,containerId:string):KonsolissContainerOccupancy|null {
 if(!data||typeof data!=='object')return null;
      const row=data as Record<string,unknown>;
      const parse=parseCbm;
      const capacityCbm=parse(row.capacity_cbm),loadedCbm=parse(row.loaded_cbm);
      const otherCargoCbm=parse(row.other_cargo_cbm),yourSpaceCbm=parse(row.your_loaded_cbm);
      const freeCbm=parse(row.free_cbm),allocated=parse(row.your_allocated_cbm);
      const valid=[capacityCbm,loadedCbm,otherCargoCbm,yourSpaceCbm,freeCbm].every(Number.isFinite)
        &&row.container_id===containerId&&row.container_type==='40HQ'&&capacityCbm===68
        &&loadedCbm>=0&&loadedCbm<=capacityCbm
        &&yourSpaceCbm>=0&&yourSpaceCbm<=loadedCbm
        &&otherCargoCbm>=0&&freeCbm>=0
        &&Math.round(otherCargoCbm*1e6)+Math.round(yourSpaceCbm*1e6)===Math.round(loadedCbm*1e6)
        &&Math.round(loadedCbm*1e6)+Math.round(freeCbm*1e6)===Math.round(capacityCbm*1e6)
        &&(row.your_allocated_cbm==null||(Number.isFinite(allocated)&&allocated>=yourSpaceCbm&&allocated<=capacityCbm));
  return valid?{containerType:'40HQ',capacityCbm,loadedCbm,otherCargoCbm,yourSpaceCbm,yourAllocatedCbm:Number.isNaN(allocated)?null:allocated,freeCbm}:null;
}

/** Preserve the approved three-place display except where rounding would imply empty or full. */
export function formatContainerFillPercent(loadedCbm:number,capacityCbm:number):string {
 const loaded=parseCbm(loadedCbm);
 if(capacityCbm!==68||!Number.isFinite(loaded)||loaded>68)return '—';
 const units=Math.round(loaded*1e6);
 const thousandths=Math.floor((units*100000+34000000)/68000000);
 const endpoint=(thousandths===0&&units>0)||(thousandths===100000&&units<68000000);
 return String(endpoint?Math.round(units*100/68)/1e6:thousandths/1000)+'%';
}
