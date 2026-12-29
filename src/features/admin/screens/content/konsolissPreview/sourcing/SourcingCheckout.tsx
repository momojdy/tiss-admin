import React from 'react';
import {Pressable,StyleSheet,View} from 'react-native';
import Svg,{Path} from 'react-native-svg';
import {CheckoutFlow,CheckoutPaymentOptions} from '../CheckoutFlow';
import {Tx} from '../KonsolissContent';
import type {KonsolissCopy} from '../cms/catalog';
import {SOURCING_THEMES} from './layout';
import {money,checkoutQuoteValid,type Offer,type Payment,type Request,type SupplierChange} from './model';

export type SourcingCheckoutStage='checkout'|'checkoutPayment'|'checkoutConfirmation';
export type SourcingPaymentPreference='wallet'|'card';
type Props={locale?:string;stage:SourcingCheckoutStage;copy:KonsolissCopy;dark:boolean;preview?:boolean;request?:Request;offer?:Offer;payment?:Payment|null;adjustment?:SupplierChange;preference:SourcingPaymentPreference|null;onPreference:(v:SourcingPaymentPreference)=>void};

// This adapter is intentionally presentational: no wallet, card, order, or payment API.
export default function SourcingCheckout({locale='en',stage,copy,dark,request,offer,payment,adjustment,preference,onPreference,preview=false}:Props){
 const t=dark?SOURCING_THEMES.dark:SOURCING_THEMES.light;
 const tx=(k:string)=>copy['sourcing.flow.'+k]??k;
 const label=(k:string,size=13,color:string=t.heading)=><Tx contentKey={'sourcing.flow.'+k} style={{fontSize:size,lineHeight:size*1.35,fontWeight:'400',color,flexShrink:1}}>{tx(k)}</Tx>;
 const value=(v:string,size=13,color:string=t.heading)=><Tx style={{fontSize:size,lineHeight:size*1.35,fontWeight:'400',color,flexShrink:1}}>{v}</Tx>;
 const rule=<View style={{height:StyleSheet.hairlineWidth,backgroundColor:t.divider}}/>;
 const amount=(k:string,cents:number)=><View style={styles.row}>{label(k,12,t.benefit)}{value(money(cents,locale),13,t.accent)}</View>;
 const valid=preview||checkoutQuoteValid(request,offer,payment,Date.now(),adjustment);
 const revised=payment?.status==='paid'&&!!offer&&payment.effective_offer_id===offer.id;
 const refunded=payment?.refunded_cents;
 const paidAmount=payment?.effective_amount_cents??payment?.amount_cents;
 const knownRefund=typeof refunded==='number'&&Number.isSafeInteger(refunded)&&refunded>0&&typeof paidAmount==='number'&&refunded<=paidAmount;
 const total=(valid?adjustment?.new_total_cents:undefined)??paidAmount;
 const showPrice=!!offer&&!!payment&&(valid||((revised||request?.selected_offer_id===offer.id)&&offer.total_usd_cents===paidAmount));
 const summary=preview&&!offer?<View style={{gap:8}}>{label('quote',15)}{label('items',12,t.benefit)}{label('domestic',12,t.benefit)}{label('service',12,t.benefit)}{rule}{label('total',13,t.accent)}{label('deliveryReview',12,t.benefit)}{label('shippingSeparate',11.5,t.benefit)}</View>:showPrice&&offer?<View style={{gap:9}}>
  {value(offer.title,15)}
  {offer.lines.map(l=><View key={l.index} style={{gap:3,paddingVertical:3}}>{value(l.title,13)}{value(l.sku+' · '+tx('qty')+' '+l.quantity,11.5,t.benefit)}{rule}</View>)}
  {offer.offer_kind!=='service'?<>{amount('items',offer.items_usd_cents)}{amount('domestic',offer.domestic_usd_cents)}</>:null}
  {amount('service',offer.service_usd_cents)}{rule}{amount('total',offer.total_usd_cents)}{adjustment?<>{amount('oldQuote',adjustment.old_total_cents)}{adjustment.delta_cents!=null?amount('adjustment',adjustment.delta_cents):null}</>:null}
  {request?.kind==='buy'?<>{rule}{label('deliveryReview',12,t.benefit)}{label(request.delivery_mode==='external_china'?'externalChina':'konsolissWarehouse')}{request.destination?value(request.destination,12,t.benefit):null}{request.external_destination?value(Object.values(request.external_destination).filter(Boolean).join(' · '),12,t.benefit):null}{label(request.delivery_mode==='external_china'?(request.external_verified_at?'warehouseVerified':'externalVerify'):'shippingSeparate',11.5,t.benefit)}</>:null}
  {value(tx('validUntil')+' '+new Date(offer.expires_at).toLocaleString(locale),11.5,t.benefit)}
 </View>:null;
 const options=[{id:'wallet',title:tx('walletPreference'),subtitle:tx('preferenceOnly'),icon:'wallet'},{id:'card',title:tx('cardPreference'),subtitle:tx('preferenceOnly'),icon:'card'}] as const;
 const active=stage==='checkout'?0:stage==='checkoutPayment'?1:2;
 return <CheckoutFlow steps={['reviewStep','paymentStep','confirmationStep'].map(tx)} active={active} accent={t.accent} track={t.divider} foreground={t.benefit} renderLabel={(s,a)=>value(s,11.5,a?t.accent:t.benefit)} body={<View style={{gap:12,paddingTop:8}}>
  {!valid&&adjustment?<>{label('checkoutUnavailable',13)}{payment?.status==='paid'&&total!=null?amount('paid',total):null}{label('adjustmentDisabled',11.5,t.benefit)}</>:!valid&&payment?.status==='paid'?<>{label('paid',15,t.accent)}{total!=null?amount('total',total):null}{summary}</>:!valid&&payment?.status==='refunded'?<>{label('refunded',15,t.accent)}{knownRefund?amount('refunded',refunded):label('checkoutUnavailable',12,t.benefit)}</>:!valid&&payment?.status==='partially_refunded'?<>{label('partialRefund',15,t.accent)}{knownRefund?amount('refunded',refunded):label('checkoutUnavailable',12,t.benefit)}</>:!valid?<>{label('checkoutUnavailable',13)}{label(adjustment?'adjustmentDisabled':'payDisabled',11.5,t.benefit)}</>:stage==='checkout'?<>{summary}{rule}{label(adjustment?'adjustmentDisabled':'payDisabled',11.5,t.benefit)}</>:stage==='checkoutPayment'?<>
   {total!=null?amount('total',total):null}{rule}{label('paymentPreference',13)}
   <CheckoutPaymentOptions options={options} selected={preference??''} onSelect={id=>{if(id==='wallet'||id==='card')onPreference(id);}} renderOption={(o,selected,select)=><Pressable accessibilityRole="radio" accessibilityState={{checked:selected}} accessibilityLabel={o.title} onPress={select} style={[styles.row,{justifyContent:'flex-start',minHeight:51,gap:11}]}>
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={t.accent} strokeWidth={1.5} strokeLinejoin="round"><Path d={o.id==='wallet'?'M3 5h17v15H3zM20 10h-5v5h5M3 5l13-3v3':'M2 5h20v14H2zM2 9h20M5 15h5'}/></Svg>
    <View style={{flex:1,gap:3}}>{value(o.title)}{value(o.subtitle,11.5,t.benefit)}</View>
    <View style={{width:17,height:17,borderRadius:9,borderWidth:1,borderColor:selected?t.accent:t.benefit,alignItems:'center',justifyContent:'center'}}>{selected?<View style={{width:9,height:9,borderRadius:5,backgroundColor:t.accent}}/>:null}</View>
   </Pressable>}/>{rule}{label(adjustment?'adjustmentDisabled':'payDisabled',11.5,t.benefit)}
  </>:<>
   <View style={{alignItems:'center',gap:8,paddingVertical:15}}><Svg width={44} height={44} viewBox="0 0 24 24" fill="none" stroke={t.accent} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"/></Svg>{label('confirmationTitle',17)}{label(adjustment?'revisionConfirmed':'confirmationNotice',12,t.benefit)}</View>
   {summary}{rule}{preference?label(preference==='wallet'?'walletPreference':'cardPreference',12,t.benefit):null}{label(adjustment?'adjustmentDisabled':'payDisabled',12,t.accent)}
  </>}
 </View>}/>;
}
const styles=StyleSheet.create({row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,minHeight:25}});
