import React,{useState} from 'react';
import {Image,Text,View} from 'react-native';
// Official carrier domains. Website icons may vary by region; retain a legible fallback.
const identities:Record<string,{domain:string;alias:string;short:string;color:string}>={
 yto:{domain:'yto.net.cn',alias:'YTO 圆通 圓通 圆通速递',short:'YTO',color:'#65328A'},
 yunda:{domain:'yundaex.com',alias:'Yunda 韵达 韻達 韵达快递',short:'YD',color:'#D38800'},
 sf:{domain:'sf-express.com',alias:'SF Shun Feng 顺丰 順豐 顺丰速运',short:'SF',color:'#232323'},
 zto:{domain:'zto.com',alias:'ZTO 中通 中通快递',short:'ZTO',color:'#1677BC'},
 sto:{domain:'sto.cn',alias:'STO 申通 申通快递',short:'STO',color:'#E36A15'},
 jtexpress:{domain:'jtexpress.cn',alias:'J&T JT 极兔 極兔 极兔速递',short:'J&T',color:'#C91F2C'},
 jd:{domain:'jdl.com',alias:'JD 京东 京東 京东物流',short:'JD',color:'#C91824'},
 ems:{domain:'ems.com.cn',alias:'EMS 邮政特快专递',short:'EMS',color:'#15518A'},
 china_post:{domain:'chinapost.com.cn',alias:'China Post 中国邮政 中國郵政',short:'POST',color:'#127544'},
};
export function courierMatches(c:{code:string;label:string},query:string){return (c.label+' '+c.code+' '+(identities[c.code]?.alias||'')).toLowerCase().includes(query.trim().toLowerCase());}
export function CourierMark({code}:{code:string}){
 const brand=identities[code], [failed,setFailed]=useState(false);
 return <View style={{width:36,height:36,borderRadius:7,backgroundColor:'#FFF',alignItems:'center',justifyContent:'center',overflow:'hidden'}}>
 {brand&&!failed?<Image key={code} accessibilityIgnoresInvertColors source={{uri:'https://www.google.com/s2/favicons?domain='+brand.domain+'&sz=64'}} style={{width:27,height:27}} resizeMode="contain" onError={()=>setFailed(true)}/>:<Text style={{fontSize:9,color:brand?.color||'#554B48',fontWeight:'600'}}>{brand?.short||code.slice(0,4).toUpperCase()}</Text>}
 </View>;
}
