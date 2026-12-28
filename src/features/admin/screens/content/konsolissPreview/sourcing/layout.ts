// Geometry and palette measured from the owner's approved 1125px / 3x references.
// Measure the actual page, not the device window (Content Studio uses a narrow phone frame).
export const SOURCING_CARD_COLORS={
 card:'#FFF9C2',title:'#2B1210',description:'#7A5A52',border:'#F5DDAB',
} as const;
export const SOURCING_THEMES={
 light:{page:'#FFFBD4',heading:'#2B1210',accent:'#A90E02',divider:'#F5DFBB',benefit:'#7A5A52'},
 dark:{page:'#17100F',heading:'#FFFBD4',accent:'#FF5B4A',divider:'#2E2823',benefit:'#BDB08C'},
} as const;

export function sourcingLayout(pageWidth:number){
 const width=Math.max(0,Math.min(450,Number.isFinite(pageWidth)?pageWidth:0));
 const scale=width/375;
 const margin=52/3*scale,gap=34/3*scale;
 const cardWidth=(width-2*margin-gap)/2;
 return {width,scale,margin,gap,cardWidth,cardMinHeight:698/3*scale,artworkSize:150*scale};
}
