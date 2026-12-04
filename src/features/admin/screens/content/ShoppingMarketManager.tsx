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
import { addShoppingMarket, marketReferenceMatches, validMarketAddition } from './MarketAdminCatalogue';

/** Live catalogue authority is independent of draft copy and feature release. */
export function ShoppingMarketManager({ canPublish }: { canPublish: boolean }) {
  const { c } = useTheme();
  const canAdd = canPublish && !!session.userId && session.status === 'active' && session.role === 'super_admin';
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
  const expectedId = useRef<string | undefined>(undefined);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => startMarketRead(signal => readMarketCountries(supabase, signal), next => {
    setData(next);
    if (expectedId.current && next.status === 'ready') {
      const added = next.countries.find(country => country.marketId === expectedId.current);
      expectedId.current = undefined;
      if (added) { setNotice(added.displayName + ' is now listed. The consumer selector reads the same live catalogue.'); setError(''); }
      else setError('The addition was acknowledged but not found in the list. Reload before retrying.');
    } else if (expectedId.current && next.status === 'error') {
      setError('The addition was acknowledged, but the live list could not be verified. Reload.');
    }
  }), [revision]);
  const rows = data.status === 'ready' ? data.countries : [];
  const listedCodes = rows.map(row => row.countryCode);
  const matches = marketReferenceMatches(query,listedCodes);
  const valid = canAdd && data.status === 'ready' && !busy && !expectedId.current && validMarketAddition(code,name,listedCodes);
  const clearForm = () => { setCode(''); setName(''); setQuery(''); setReview(false); };
  const refresh = () => { setReview(false); setError(''); setNotice(''); setData({status:'loading'}); reload(value=>value+1); };
  const submit = async () => {
    if (!valid || !review || locked.current) return;
    locked.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const id = await addShoppingMarket(supabase,code,name);
      if (!live.current) return;
      expectedId.current = id;
      clearForm();
      setNotice('Addition acknowledged. Checking the live catalogue…');
    } catch (e) {
      if (!live.current) return;
      setError(e instanceof Error ? e.message : 'Could not confirm the addition. Reload.');
      setReview(false);
    } finally {
      locked.current = false;
      if (live.current) {
        setBusy(false);
        setData({status:'loading'});
        reload(value=>value+1);
      }
    }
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
          <Txt size={11}>{row.displayName}</Txt><Txt size={10} mut>{row.countryCode}</Txt>
        </View>)}
        {rows.length>8 ? <OutlineBtn onPress={()=>setShowAll(value=>!value)}>{showAll?'Show fewer':'Show all listed countries'}</OutlineBtn> : null}
        <OutlineBtn onPress={refresh} disabled={busy || data.status==='loading'}>Reload live catalogue</OutlineBtn>
      </View>
      {canAdd ? <View style={{marginTop:10,gap:4}}>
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
      </View> : <Txt size={10} mut>Only the active Super Admin can add countries. Other staff have a read-only list.</Txt>}
    </Section>
  );
}
