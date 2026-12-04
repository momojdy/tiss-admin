import { useEffect, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { supabase } from '../../lib/supabase';
import { session } from '../../state/access';
import { useTheme } from '../../theme/ThemeContext';
import { Section } from '../../ui/Card';
import { OutlineBtn } from '../../ui/Controls';
import { Txt } from '../../ui/Txt';
import { readMarketCountries, startMarketRead } from './MarketCatalogue';
import type { MarketCountryData } from './MarketEntryNotice';
import { addShoppingMarket, marketReferenceMatches, validMarketAddition, readAdminMarkets, updateAdminMarket, type AdminMarketRow } from './MarketAdminCatalogue';

/** Live catalogue authority is independent of draft copy and feature release. */
export function ShoppingMarketManager({ canPublish, onCatalogueChanged }: { canPublish: boolean; onCatalogueChanged?:()=>void }) {
  const { c } = useTheme();
  const canAdd = canPublish && !!session.userId && session.status === 'active' && session.role === 'super_admin';
  const [adminRows,setAdminRows]=useState<AdminMarketRow[]|null>(null);
  const [edit,setEdit]=useState<AdminMarketRow|null>(null);
  const [editName,setEditName]=useState('');
  const [editListed,setEditListed]=useState(true);
  const [swap,setSwap]=useState<AdminMarketRow|undefined>();
  const [editReview,setEditReview]=useState(false);
  const expectedEdit=useRef<{row:AdminMarketRow;swap?:AdminMarketRow}|null>(null);
  const [data,setData] = useState<MarketCountryData>({status:'loading'});
  const [revision,reload] = useState(0);
  const [query,setQuery] = useState('');
  const [code,setCode] = useState('');
  const [name,setName] = useState('');
  const [review,setReview] = useState(false);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');
  const [showAll,setShowAll] = useState(false);
  const live = useRef(false);
  const locked = useRef(false);
  const mutation = useRef<AbortController | undefined>(undefined);
  const expectedId = useRef<string | undefined>(undefined);
  useEffect(() => { live.current = true; return () => { live.current = false; mutation.current?.abort(); }; }, []);
  useEffect(() => startMarketRead(signal => readMarketCountries(supabase, signal), next => {
    setData(next);
    if (next.status === 'ready') onCatalogueChanged?.();
    if (expectedId.current && next.status === 'ready') {
      const added = next.countries.find(country => country.marketId === expectedId.current);
      if (added) { expectedId.current = undefined; setNotice(added.displayName + ' is now listed. The consumer selector reads the same live catalogue.'); setError(''); }
      else setError('The addition was acknowledged but not found in the list. Reload before retrying.');
    } else if (expectedId.current && next.status === 'error') {
      setError('The addition was acknowledged, but the live list could not be verified. Reload.');
    }
  }), [revision]);
  useEffect(()=>{
    setAdminRows(null);
    if(!canAdd)return;
    const controller=new AbortController();let active=true;
    const timer=setTimeout(()=>controller.abort(),10000);
    void readAdminMarkets(supabase,controller.signal).then(next=>{
      if(!active||controller.signal.aborted)return;
      setAdminRows(next);
      const expected=expectedEdit.current;
      if(expected){
        const match=next.find(row=>row.market_id===expected.row.market_id);
        const other=expected.swap&&next.find(row=>row.market_id===expected.swap?.market_id);
        if(match&&Object.keys(expected.row).every(key=>match[key as keyof AdminMarketRow]===expected.row[key as keyof AdminMarketRow])&&(!expected.swap||other?.sort_order===expected.swap.sort_order)){
          expectedEdit.current=null;setNotice('Change verified against the live catalogue.');setError('');onCatalogueChanged?.();
        }else setError('Change acknowledged but readback differs. Reload before retrying.');
      }
    }).catch(()=>{if(active)setError('Administrative catalogue unavailable. Reload.');}).finally(()=>clearTimeout(timer));
    return()=>{active=false;clearTimeout(timer);controller.abort();};
  },[canAdd,revision]);
  const rows = data.status === 'ready' ? data.countries : [];
  const listedCodes = canAdd ? (adminRows??[]).map(row=>row.country_code) : rows.map(row => row.countryCode);
  const matches = marketReferenceMatches(query,listedCodes);
  const valid = canAdd && adminRows !== null && !expectedEdit.current && !edit && data.status === 'ready' && !busy && !expectedId.current && validMarketAddition(code,name,listedCodes);
  const clearForm = () => { setCode(''); setName(''); setQuery(''); setReview(false); };
  const refresh = () => { if (locked.current) return; expectedEdit.current = null; expectedId.current = undefined; setAdminRows(null); setEdit(null);setEditReview(false);setSwap(undefined);setReview(false); setError(''); setNotice(''); setData({status:'loading'}); reload(value=>value+1); };
  const submit = async () => {
    if (!valid || !review || locked.current) return;
    locked.current = true; setBusy(true); setError(''); setNotice('');
    const controller = new AbortController(); mutation.current = controller;
    try {
      const id = await addShoppingMarket(supabase,code,name,controller.signal);
      if (!live.current) return;
      expectedId.current = id;
      clearForm();
      setNotice('Addition acknowledged. Checking the live catalogue…');
    } catch (e) {
      if (!live.current) return;
      setError(e instanceof Error ? e.message : 'Could not confirm the addition. Reload.');
      setReview(false);
    } finally {
      if (mutation.current === controller) mutation.current = undefined;
      locked.current = false;
      if (live.current) {
        setBusy(false);
        setData({status:'loading'});
        reload(value=>value+1);
      }
    }
  };
  const beginEdit=(row:AdminMarketRow)=>{if(!canAdd||busy||expectedEdit.current||expectedId.current||review)return;clearForm();setEdit(row);setEditName(row.display_name);setEditListed(row.is_listed);setSwap(undefined);setEditReview(false);};
  const editIndex=adminRows?.findIndex(row=>row.market_id===edit?.market_id)??-1;
  const editValid=!!edit&&canAdd&&adminRows!==null&&!busy&&!expectedEdit.current&&!expectedId.current&&validMarketAddition(edit.country_code,editName,[])&&(editName.trim()!==edit.display_name||editListed!==edit.is_listed||!!swap);
  const saveEdit=async()=>{
    if(!edit||!editValid||!editReview||locked.current)return;
    locked.current=true;setBusy(true);setError('');setNotice('');
    const controller=new AbortController();mutation.current=controller;
    try{
      const next=await updateAdminMarket(supabase,edit,editName,editListed,swap,controller.signal);
      if(!live.current)return;
      expectedEdit.current={row:next,swap:swap?{...swap,sort_order:edit.sort_order}:undefined};
      setNotice('Change acknowledged. Checking live catalogue…');
    }catch(e){if(live.current)setError(e instanceof Error?e.message:'Change could not be confirmed. Reload.');}
    finally{if(mutation.current===controller)mutation.current=undefined;locked.current=false;if(live.current){setEdit(null);setEditReview(false);setSwap(undefined);setBusy(false);setData({status:'loading'});reload(v=>v+1);}}
  };
  const field = {borderWidth:1,borderColor:c.bd,borderRadius:10,backgroundColor:c.card,color:c.ink,paddingHorizontal:10,paddingVertical:10,fontSize:12,marginVertical:5};
  return (
    <Section title="Shopping markets · live catalogue">
      <Txt size={10.5} mut>Listed shopping countries only. Adding a country makes it selectable; it does not release features, change vendor service coverage or publish page copy.</Txt>
      {notice ? <Txt size={11} style={{marginTop:8}}>{notice}</Txt> : null}
      {error ? <Txt size={11} color={c.or} style={{marginTop:8}}>{error}</Txt> : null}
      <View style={{marginTop:8}}>
        <Txt size={11} weight={500}>{data.status==='loading' ? 'Loading live countries…' : data.status==='ready' ? rows.length+' listed countries' : 'Live catalogue unavailable'}</Txt>
        {rows.slice(0,showAll?rows.length:8).map(row=><View key={row.marketId} style={{paddingVertical:6,borderBottomWidth:1,borderBottomColor:c.bd,flexDirection:'row',justifyContent:'space-between',gap:8}}>
          <Txt size={11} style={{flex:1,minWidth:0}}>{row.displayName}</Txt><Txt size={10} mut>{row.countryCode}</Txt>
        </View>)}
        {rows.length>8 ? <OutlineBtn onPress={()=>setShowAll(value=>!value)}>{showAll?'Show fewer':'Show all listed countries'}</OutlineBtn> : null}
        <OutlineBtn onPress={refresh} disabled={busy || data.status==='loading'}>Reload live catalogue</OutlineBtn>
      </View>
      {canAdd ? <View style={{marginTop:8,gap:5}}>
        <Txt size={11} weight={500}>Manage listed and unlisted markets</Txt>
        <Txt size={10} mut>Market IDs and country codes stay unchanged. Unlisting retains saved customer intent but removes the effective market until explicit replacement. Relisting restores availability and may restore previously targeted content. Ordering changes only the selector order.</Txt>
        {adminRows===null?<Txt size={10} mut>Loading or unavailable administrative catalogue. Reload to manage.</Txt>:adminRows.map(row=><View key={row.market_id} style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:6}}><Txt size={11} style={{flex:1,minWidth:0}}>{row.display_name+' · '+row.country_code+' · '+(row.is_listed?'Listed':'Unlisted')}</Txt><OutlineBtn disabled={busy||!!expectedEdit.current||!!expectedId.current||review} onPress={()=>beginEdit(row)}>Manage</OutlineBtn></View>)}
        {edit?<View style={{gap:5}}>
          <Txt size={11} weight={500}>Manage {edit.country_code}</Txt>
          <TextInput accessibilityLabel="Market display name" value={editName} onChangeText={setEditName} editable={!busy&&!editReview} maxLength={100} style={field}/>
          <OutlineBtn disabled={busy||editReview} onPress={()=>setEditListed(v=>!v)}>{editListed?'Listed · unlist':'Unlisted · relist'}</OutlineBtn>
          <View style={{flexDirection:'row',gap:5,flexWrap:'wrap'}}><OutlineBtn disabled={busy||editReview||editIndex<=0} onPress={()=>setSwap(adminRows?.[editIndex-1])}>Move up</OutlineBtn><OutlineBtn disabled={busy||editReview||editIndex<0||editIndex>=(adminRows?.length??0)-1} onPress={()=>setSwap(adminRows?.[editIndex+1])}>Move down</OutlineBtn>{swap?<OutlineBtn disabled={busy||editReview} onPress={()=>setSwap(undefined)}>Clear move</OutlineBtn>:null}</View>
          {swap?<Txt size={10} mut>Swap order with {swap.display_name}.</Txt>:null}
          {!editListed&&edit.is_listed?<Txt size={10} color={c.or}>Unlisting removes this country from customer selection. {edit.country_code==='HT'?'Haïti fallback will be unavailable; no substitute is invented.':''}</Txt>:null}
          {editReview?<View style={{gap:4}}><Txt size={11} color={c.or}>Confirm {editName.trim()} · {editListed?'Listed':'Unlisted'}{swap?' · swap with '+swap.display_name:''}. Existing orders, addresses and vendor coverage are unchanged.</Txt><OutlineBtn primary disabled={!editValid} onPress={()=>void saveEdit()}>Confirm market change</OutlineBtn><OutlineBtn disabled={busy} onPress={()=>setEditReview(false)}>Back</OutlineBtn></View>:<OutlineBtn primary disabled={!editValid} onPress={()=>setEditReview(true)}>Review market change</OutlineBtn>}
          <OutlineBtn disabled={busy} onPress={()=>{setEdit(null);setEditReview(false);setSwap(undefined);}}>Cancel</OutlineBtn>
        </View>:null}
      </View>:null}
      {canAdd && !edit ? <View style={{marginTop:10,gap:4}}>
        <Txt size={11} weight={500}>Add a shopping country</Txt>
        <Txt size={10} mut>Search the existing country reference list. References are not active markets until you explicitly add them.</Txt>
        <TextInput accessibilityLabel="Search country reference" value={query} onChangeText={value=>{setQuery(value);setCode('');setName('');setReview(false);}} editable={!busy && data.status==='ready' && !review} placeholder="Country name or code" placeholderTextColor={c.mut} style={field} autoCorrect={false}/>
        {!code && data.status==='ready' && !review ? matches.map(country=><OutlineBtn key={country.code} disabled={busy} onPress={()=>{setCode(country.code);setName(country.name);setReview(false);}}>{country.name+' ('+country.code+')'}</OutlineBtn>) : null}
        {!code && query.trim() && !matches.length && data.status==='ready' ? <Txt size={10} mut>No unlisted reference matches.</Txt> : null}
        {code ? <View style={{gap:4}}>
          <Txt size={11} weight={500}>Country code: {code}</Txt>
          <Txt size={10} mut>Customer-facing display name</Txt>
          <TextInput accessibilityLabel="Country display name" value={name} onChangeText={value=>{setName(value);setReview(false);}} editable={!busy && !review} maxLength={100} style={field}/>
          {review ? <View style={{gap:4}}>
            <Txt size={11} color={c.or}>Confirm adding {name.trim()} ({code}) to the live shopping-country list. This is independent of feature availability.</Txt>
            <OutlineBtn primary onPress={()=>{void submit();}} disabled={!valid}>{busy?'Adding…':'Add to live catalogue'}</OutlineBtn>
            <OutlineBtn onPress={()=>setReview(false)} disabled={busy}>Back</OutlineBtn>
          </View> : <OutlineBtn primary onPress={()=>setReview(true)} disabled={!valid}>Review addition</OutlineBtn>}
          <OutlineBtn onPress={clearForm} disabled={busy}>Cancel</OutlineBtn>
        </View> : null}
      </View> : !canAdd ? <Txt size={10} mut>Only the active Super Admin can manage countries. Other staff have a read-only list.</Txt>:null}
    </Section>
  );
}
