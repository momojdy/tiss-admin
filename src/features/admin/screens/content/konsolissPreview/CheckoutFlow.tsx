import React from 'react';
import {View,Text} from 'react-native';

export type CheckoutMethodOption={id:string;title:string;subtitle:string;icon:string;disabled?:boolean};
export type SavedCheckoutCard={id:string;brand:string;last4:string;expiry_month:number|null;expiry_year:number|null;is_default:boolean};
export type CheckoutChoice={method:'wallet'|'card';cardId:string|null};
export function parseCheckoutCards(raw:unknown):SavedCheckoutCard[]|null{
 if(!Array.isArray(raw))return null;
 const cards:SavedCheckoutCard[]=[];const seen=new Set<string>();
 for(const value of raw){
  if(!value||typeof value!=='object')return null;
  if(value.type!=='card')continue;
  if(typeof value.id!=='string'||!value.id||seen.has(value.id)||typeof value.last4!=='string'||!/^\d{4}$/.test(value.last4)||typeof value.is_default!=='boolean')return null;
  seen.add(value.id);cards.push({id:value.id,brand:typeof value.brand==='string'&&value.brand?value.brand:'Card',last4:value.last4,expiry_month:Number.isInteger(value.expiry_month)&&value.expiry_month>=1&&value.expiry_month<=12?value.expiry_month:null,expiry_year:Number.isInteger(value.expiry_year)&&value.expiry_year>=2000?value.expiry_year:null,is_default:value.is_default});
 }
 return cards;
}
export function walletShortfallCents(total:number,balance:number|null):number|null{
 if(!Number.isSafeInteger(total)||total<0||balance===null||!Number.isSafeInteger(balance)||balance<0)return null;
 return Math.max(0,total-balance);
}
export function CheckoutSteps({steps,active,accent,track,foreground,renderLabel,height=4}:{steps:readonly string[];active:number;accent:string;track:string;foreground:string;renderLabel?:(label:string,active:boolean)=>React.ReactNode;height?:number}){
 return <View style={{flexDirection:'row',gap:6,marginBottom:10}}>{steps.map((label,i)=><View key={i} style={{flex:1,alignItems:'center',gap:5}}><View style={{height,borderRadius:3,alignSelf:'stretch',backgroundColor:i<=active?accent:track}}/>{renderLabel?renderLabel(label,i===active):<Text style={{fontSize:11.5,color:foreground,fontWeight:i===active?'500':'400',textAlign:'center'}}>{label}</Text>}</View>)}</View>;
}
// Presentational orchestration only: features supply their authorized methods and renderers.
export function CheckoutPaymentOptions({options,selected,onSelect,renderOption}:{options:readonly CheckoutMethodOption[];selected:string;onSelect:(id:string)=>void;renderOption:(option:CheckoutMethodOption,selected:boolean,select:()=>void)=>React.ReactNode}){
 return <>{options.map(o=><React.Fragment key={o.id}>{renderOption(o,o.id===selected,()=>{if(!o.disabled)onSelect(o.id)})}</React.Fragment>)}</>;
}
export function CheckoutSavedCards<T extends {id:string}>({cards,selectedId,onSelect,renderCard,empty}:{cards:readonly T[];selectedId:string|null;onSelect:(id:string)=>void;renderCard:(card:T,selected:boolean,select:()=>void)=>React.ReactNode;empty:React.ReactNode}){
 return <>{cards.length?cards.map(c=><React.Fragment key={c.id}>{renderCard(c,c.id===selectedId,()=>onSelect(c.id))}</React.Fragment>):empty}</>;
}
export function CheckoutWalletRecovery({show,title,detail,action,onOpen,renderTitle,renderDetail,renderAction}:{show:boolean;title:string;detail:string;action:string;onOpen:()=>void;renderTitle:(s:string)=>React.ReactNode;renderDetail:(s:string)=>React.ReactNode;renderAction:(s:string,fn:()=>void)=>React.ReactNode}){
 return show?<View style={{paddingVertical:10}}>{renderTitle(title)}{renderDetail(detail)}{renderAction(action,onOpen)}</View>:null;
}
// Reusable checkout body; feature-specific review/receipt and server settlement stay in adapters.
export function CheckoutFlow({steps,active,accent,track,foreground,header,body,footer,renderLabel,height}:{steps:readonly string[];active:number;accent:string;track:string;foreground:string;header?:React.ReactNode;body:React.ReactNode;footer?:React.ReactNode;renderLabel?:(s:string,active:boolean)=>React.ReactNode;height?:number}){
 return <View>{header}<CheckoutSteps steps={steps} active={active} accent={accent} track={track} foreground={foreground} renderLabel={renderLabel} height={height}/>{body}{footer}</View>;
}
