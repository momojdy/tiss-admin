import React from 'react';
import Warehouse from './konsolissPreview/KonsolissWarehouse';
import Homepage from './konsolissPreview/konsolissHomeScreen';
import {PreviewData,type Scenario} from './konsolissPreview/previewData';
import {KonsolissContentContext} from './konsolissPreview/KonsolissContent';
import type {KonsolissCopy} from './konsolissPreview/cms/catalog';
/** Source-generated consumer screen with fixture-only providers; no live auth/data writes. */
export default function KonsolissConsumerPreviewScreen({copy,images={},scenario='default',dark=false,editMode=false,selected='',previewIndex,onSelect,onAction,warehousePage,stripeColor,locale='en'}:{copy:KonsolissCopy;images?:Record<string,string>;scenario?:Scenario;dark?:boolean;editMode?:boolean;selected?:string;previewIndex?:number;onSelect?:(id:string)=>void;onAction?:(id:string)=>void;warehousePage?:'list'|'form'|'details';stripeColor?:string;locale?:string}){
 return <PreviewData.Provider value={{copy,images,scenario,dark,locale}}><KonsolissContentContext.Provider value={{copy,images,enabled:editMode,previewIndex,selected,onSelect}}>{warehousePage?<Warehouse fixtureOnly initialPage={warehousePage} stripeOverride={stripeColor} onBack={()=>onAction?.('home')} onBook={()=>onAction?.('book')}/>:<Homepage onBack={()=>onAction?.('home')} onUniversalAction={action=>onAction?.(action)}/>}</KonsolissContentContext.Provider></PreviewData.Provider>;
}
