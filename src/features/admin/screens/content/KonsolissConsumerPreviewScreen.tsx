import type {HubPage} from './konsolissPreview/hub/model';
import type {SourcingPage} from './konsolissPreview/sourcing/KonsolissSourcingFlow';
import React from 'react';
import Warehouse from './konsolissPreview/KonsolissWarehouse';
import Homepage from './konsolissPreview/konsolissHomeScreen';
import {PreviewData,type Scenario} from './konsolissPreview/previewData';
import {KonsolissContentContext} from './konsolissPreview/KonsolissContent';
import type {KonsolissCopy} from './konsolissPreview/cms/catalog';
/** Source-generated consumer screen with fixture-only providers; no live auth/data writes. */
export default function KonsolissConsumerPreviewScreen({copy,images={},scenario='default',dark=false,editMode=false,selected='',previewIndex,onSelect,onAction,warehousePage,sourcingPage=false,konsoPage=false,hubPage=false,hubInitialPage,sourcingInitialPage,stripeColor,locale='en'}:{copy:KonsolissCopy;images?:Record<string,string>;scenario?:Scenario;dark?:boolean;editMode?:boolean;selected?:string;previewIndex?:number;onSelect?:(id:string)=>void;onAction?:(id:string)=>void;warehousePage?:'list'|'form'|'details';sourcingPage?:boolean;konsoPage?:boolean;hubPage?:boolean;hubInitialPage?:HubPage;sourcingInitialPage?:SourcingPage;stripeColor?:string;locale?:string}){
 const [packagePreview,setPackagePreview]=React.useState(false);
 const effectiveWarehousePage=warehousePage??(packagePreview?'list':undefined);
 return <PreviewData.Provider value={{copy,images,scenario,dark,locale}}><KonsolissContentContext.Provider value={{copy,images,enabled:editMode,previewIndex,selected,onSelect}}>{effectiveWarehousePage?<Warehouse fixtureOnly initialPage={effectiveWarehousePage} stripeOverride={stripeColor} onBack={()=>{setPackagePreview(false);onAction?.('home')}} onBook={()=>onAction?.('book')}/>:<Homepage initialHubPage={hubInitialPage} initialPage={hubPage?'hub':konsoPage?'konso':sourcingPage?'sourcing':undefined} konsoStripe={stripeColor} sourcingInitialPage={sourcingInitialPage} onWarehouse={()=>setPackagePreview(true)} onBack={()=>onAction?.('home')} onUniversalAction={action=>onAction?.(action)}/>}</KonsolissContentContext.Provider></PreviewData.Provider>;
}
