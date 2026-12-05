import { useEffect,useState } from 'react';
import { View } from 'react-native';
import { supabase } from '../../lib/supabase';
import { FEATURE_ENTRY_RPC,decodeFeatureEntryRegistry,type FeatureEntryRegistry } from '../../lib/featureEntryRegistry';
import { Section } from '../../ui/Card';
import { Txt } from '../../ui/Txt';
import { OutlineBtn } from '../../ui/Controls';
const SOURCE_NOT_CONNECTED=['services','habita','rideza','bidz'] as const;

/** Authenticated read-only policy inspection; never a buyer or release simulation grant. */
export function FeatureEntryRegistryPanel(){
  const [registry,setRegistry]=useState<FeatureEntryRegistry|null>(null);
  const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
  const [revision,setRevision]=useState(0);
  const [expanded,setExpanded]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();let live=true;
    setStatus('loading');setRegistry(null);
    const timer=setTimeout(()=>{controller.abort();if(live){setStatus('error');setRegistry(null);}},8000);
    void (async()=>{
      try{
        const {data,error}=await supabase.rpc(FEATURE_ENTRY_RPC).abortSignal(controller.signal);
        const decoded=error?null:decodeFeatureEntryRegistry(data);
        if(!live||controller.signal.aborted)return;
        setRegistry(decoded);setStatus(decoded?'ready':'error');
      }catch{if(live&&!controller.signal.aborted)setStatus('error');}
      finally{clearTimeout(timer);}
    })();
    return()=>{live=false;controller.abort();clearTimeout(timer);};
  },[revision]);
  return <Section title="Feature entry policies (read-only)">
    <Txt size={10.5} mut>Server compatibility registry. Feature entry is independent of shopping country. All connected features use their original homepages. Source readiness and individual operations are separate from entry. This does not authorize discovery, merchant activation, payments or new releases.</Txt>
    <Txt size={11}>{status==='loading'?'Checking server registry…':status==='error'?'Registry unavailable. No policy inferred.':registry?Object.keys(registry).length+' canonical feature policies · v3':'Registry unavailable.'}</Txt>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
      <OutlineBtn disabled={status==='loading'} onPress={()=>setRevision(v=>v+1)}>Refresh registry</OutlineBtn>
      {registry?<OutlineBtn onPress={()=>setExpanded(v=>!v)}>{expanded?'Hide policies':'View policies'}</OutlineBtn>:null}
    </View>
    {registry&&expanded?Object.entries(registry).map(([id,policy])=><View key={id} style={{flexDirection:'row',justifyContent:'space-between',gap:8,paddingVertical:4}}><Txt size={11}>{id}</Txt><Txt size={10.5} mut>{policy==='legacy_source'?'Connected':policy==='legacy_goodies'?'Connected · account check':'Unavailable'}</Txt></View>):null}
    {registry&&expanded?SOURCE_NOT_CONNECTED.filter(id=>registry[id]==='legacy_source').map(id=><View key={id} style={{paddingVertical:6,gap:3}}><Txt size={11}>{id[0].toUpperCase()+id.slice(1)} · Connected</Txt><Txt size={10.5} mut>Source operations are not connected yet. The original customer homepage renders unavailable states; no new commercial permission.</Txt></View>):null}
    <Txt size={10} mut>Interactive phone preview remains a simulation. A new production capability requires separate founder approval.</Txt>
  </Section>;
}
