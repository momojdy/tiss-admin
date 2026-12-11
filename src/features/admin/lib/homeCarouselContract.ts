/** Home carousel visual contract: unchanged geometry, timing and original category identities.
 * Shared by consumer and Admin. Presentation only; does not grant feature access.
 */
export const CAROUSEL_COLUMNS=5,CAROUSEL_ROW_H=78,CAROUSEL_INDICATOR_H=10,CAROUSEL_SETTLE_MS=450;
export const CAROUSEL_COLLAPSED_H=88,CAROUSEL_EXPANDED_CONTENT_H=234,CAROUSEL_EXPANDED_H=244;
export const CAROUSEL_EASING=[.215,.61,.355,1] as const;
export const CATEGORY_BRANDS=[
 {label:'Goodies',file:'Goodies.PNG',icon:'card-giftcard'},
 {label:'Woulib',file:'Woulib.PNG',icon:'directions-car'},
 {label:'Services',file:'Services.PNG',icon:'miscellaneous-services'},
 {label:'Globiz',file:'Globiz.PNG',icon:'language'},
 {label:'Konsoliss',file:'Konsoliss.PNG',icon:'people-outline'},
 {label:'Stays',file:'stays.PNG',icon:'home'},
 {label:'Flyz',file:'Flyz.PNG',icon:'flight'},
 {label:'Habita',file:'Habita.PNG',icon:'hotel'},
 {label:'Rideza',file:'Rideza%20.PNG',icon:'directions-car'},
 {label:'Frenzies',file:'Frenzies.PNG',icon:'people'},
 {label:'Arts & Lits',file:'Arts_lits.PNG',icon:'palette'},
 {label:'Streamz',file:'Streamz.PNG',icon:'play-circle-filled'},
 {label:'Gatherz',file:'Gatherz.PNG',icon:'event'},
 {label:'Glowz',file:'Glowz.PNG',icon:'lightbulb'},
 {label:'Prezo',file:'Prezo%20.PNG',icon:'card-giftcard'},
 {label:'Top Up',file:'Topup.PNG',icon:'account-balance-wallet'},
 {label:'Deals',file:'Deals.PNG',icon:'local-offer'},
 {label:'Bidz',file:'Bidz.PNG',icon:'gavel'},
 {label:'Lutz',file:'Lutz.PNG',icon:'shopping-basket'},
 {label:'More',file:'More.PNG',icon:'more-horiz'},
] as const;
export type CategoryBrand=typeof CATEGORY_BRANDS[number];
export type CarouselKind='collapsed'|'stays'|'row1'|'grid';
export type CarouselEntry=Readonly<{key:string;item:CategoryBrand;kind:CarouselKind;x0:number;x1:number;y0:number;y1:number}>;
export const CAROUSEL_BASE='https://raw.githubusercontent.com/momojdy/tiss_icons_assets/refs/heads/main/';
export function carouselEntries(width:number):CarouselEntry[]{
 const ew=width/CAROUSEL_COLUMNS,cw=width/5.59;
 return CATEGORY_BRANDS.map((item,i)=>{
  if(i<5)return {key:item.label,item,kind:'collapsed',x0:i*cw,x1:(i-5)*ew,y0:0,y1:0};
  const index=i-5,row=Math.floor(index/CAROUSEL_COLUMNS),col=index%CAROUSEL_COLUMNS;
  if(index===0)return {key:item.label,item,kind:'stays',x0:5*cw,x1:0,y0:0,y1:0};
  if(row===0)return {key:item.label,item,kind:'row1',x0:(5+col)*cw,x1:col*ew,y0:0,y1:0};
  return {key:item.label,item,kind:'grid',x0:(6+col)*cw,x1:col*ew,y0:0,y1:row*CAROUSEL_ROW_H};
 });
}

/** The published light asset remains the backward-compatible fallback in either mode. */
export function categoryThemeIconSources(light:unknown,dark:unknown,original:string,isDark:boolean):string[]{
 const sources=categoryIconSources(light,original);
 return isDark&&typeof dark==='string'&&dark.trim()&&!sources.includes(dark)?[dark,...sources]:sources;
}
export function carouselFlags(value:number){return {zoneFull:value>.5,collapsedOn:value<=.3,expandedOn:value>=.15};}
export function carouselIndicator(value:number){
 const p=Math.max(0,Math.min(1,Number.isFinite(value)?value:0));
 return {height:CAROUSEL_COLLAPSED_H+(CAROUSEL_EXPANDED_H-CAROUSEL_COLLAPSED_H)*p,y:CAROUSEL_ROW_H+(CAROUSEL_EXPANDED_CONTENT_H-CAROUSEL_ROW_H)*p,opacity:p<=.75?1-p:.25+(p-.75)*3,page:p>=.5?2:1};
}
export function categoryIconSources(override:unknown,original:string):string[]{
 return typeof override==='string'&&override.trim()&&override!==original?[override,original]:[original];
}
