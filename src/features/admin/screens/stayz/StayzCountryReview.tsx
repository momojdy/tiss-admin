import { useEffect, useRef, useState } from 'react';
import { Image, View } from 'react-native';
import { supabase } from '../../lib/supabase';
import { hasServerPermission } from '../../state/access';
import { Section } from '../../ui/Card';
import { OutlineBtn, Row, SelectMenu } from '../../ui/Controls';
import { ListRows } from '../../ui/Lists';
import { Txt } from '../../ui/Txt';

type Market = { id: string; code: string; name: string };
type Property = {
  id: string;
  name: string;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  moderation_status: string;
  location_version: string;
  verification_id: string | null;
  country_code: string | null;
  source_eligible: boolean;
  published: boolean;
  description?: string | null;
  photos?: string[];
  cover_measured?: boolean;
  currency?: string;
  overnight_price?: number;
};
type ReviewPage = { markets: Market[]; properties: Property[] };
const PAGE_SIZE = 20;
const propertyPhoto = /^https:\/\/ycbirmgppwavorwudlrv\.supabase\.co\/storage\/v1\/object\/public\/listing-photos\/[a-f0-9-]+\/[a-f0-9-]+\/photos\/[a-zA-Z0-9_.-]+\.(?:jpe?g|png|webp)$/;
const marketLabel = (market: Market) => market.name + ' (' + market.code + ')';

export function StayzCountryReview() {
  const [after, setAfter] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState<ReviewPage | null>(null);
  const [property, setProperty] = useState<Property | null>(null);
  const [country, setCountry] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [decision, setDecision] = useState<boolean>();
  const busyRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const deadline = setTimeout(() => {
      controller.abort();
      setError('Could not load Stayz properties.');
    }, 10000);
    void (async () => {
      try {
        const { data, error: failure } = await supabase.rpc('wantiss_stayz_country_review_v1', { p_after: after }).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (failure || !Array.isArray(data?.markets) || !Array.isArray(data?.properties)) {
          setError('Could not load Stayz properties.');
          return;
        }
        setPage(data);
      } catch {
        if (!controller.signal.aborted) setError('Could not load Stayz properties.');
      } finally {
        clearTimeout(deadline);
      }
    })();
    return () => { clearTimeout(deadline); controller.abort(); };
  }, [after, revision]);

  const properties = page?.properties.slice(0, PAGE_SIZE) ?? [];
  const market = page?.markets.find(option => marketLabel(option) === country);
  const next = page && page.properties.length > PAGE_SIZE ? properties.at(-1) : undefined;
  const mayVerify = hasServerPermission('ecosystem', 'edit') && hasServerPermission('content.publish', 'manage');

  const reload = (cursor: string | null = after) => {
    setPage(null);
    setProperty(null);
    setCountry('');
    setDecision(undefined);
    setError('');
    setAfter(cursor);
    setRevision(value => value + 1);
  };

  const save = async (marketId: string | null) => {
    if (!property || !mayVerify || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { error: failure } = await supabase.rpc('wantiss_stayz_verify_country_v1', {
        p_listing: property.id,
        p_version: property.location_version,
        p_previous: property.verification_id,
        p_market: marketId,
      });
      if (failure) {
        setError(failure.code === '40001' ? 'This property changed. Reload before reviewing it again.' : 'Could not save country verification.');
        return;
      }
      reload();
      setNotice(marketId ? 'Property country verified.' : 'Property country verification cleared.');
    } catch {
      setError('The save could not be confirmed. Reload the property to check its status.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const reviewPublication = async (publish: boolean) => {
    if (!property || !mayVerify || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { error: failure } = await supabase.rpc('wantiss_stayz_review_decision_v1', {
        p_listing: property.id,
        p_version: property.location_version,
        p_publish: publish,
      });
      if (failure) {
        setError(failure.code === '40001' ? 'This property changed. Reload to review it again.' : 'Could not record the property decision.');
        return;
      }
      const withdrawn = property.published;
      reload();
      setNotice(publish ? 'Property published in Stayz.' : withdrawn ? 'Property withdrawn from Stayz.' : 'Submission rejected.');
    } catch {
      setError('The decision could not be confirmed. Reload the property to check its status.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Section title="Properties" right={<OutlineBtn onPress={() => reload()} disabled={busy}>Reload</OutlineBtn>}>
      {error ? <Txt>{error}</Txt> : null}
      {notice ? <Txt>{notice}</Txt> : null}
      {page ? (
        <ListRows empty="No properties on this page." rows={properties.map(item => ({
          key: item.id,
          main: item.name,
          sub: [item.location, item.moderation_status.replaceAll('_', ' ')].filter(Boolean).join(' · '),
          right: item.country_code || 'Country unverified',
          onPress: () => {
            if (busyRef.current) return;
            setProperty(item);
            setCountry('');
            setDecision(undefined);
            setError('');
            setNotice('');
          },
        }))} />
      ) : error ? null : <Txt>Loading properties…</Txt>}
      {property ? (
        <View style={{ gap: 8 }}>
          <Txt weight={600}>{property.name}</Txt>
          <Txt>{property.location || 'No address recorded'}</Txt>
          {property.description ? <Txt>{property.description}</Txt> : null}
          {property.currency && property.overnight_price !== undefined
            ? <Txt>{property.currency} {property.overnight_price} per night</Txt> : null}
          <Row wrap>
            {(property.photos ?? []).map((uri, index) => typeof uri === 'string' && propertyPhoto.test(uri)
              ? <Image key={uri + index} source={{ uri }} accessibilityLabel={'Property photo ' + (index + 1)}
                  style={{ width: 86, height: 86, borderRadius: 8 }} /> : null)}
          </Row>
          {property.latitude !== null && property.longitude !== null ? <Txt>{property.latitude}, {property.longitude}</Txt> : null}
          {property.cover_measured === undefined ? null
            : <Txt>{property.cover_measured ? 'Home cover measured' : 'Home cover awaiting measurement'}</Txt>}
          <Txt>{property.country_code ? 'Verified country · ' + property.country_code : 'Country unverified'}</Txt>
          <Txt>{property.source_eligible ? 'Meets listing and country requirements' : 'Ineligible for homepage listings'}</Txt>
          {mayVerify && page ? (
            <>
              <SelectMenu label="Verified physical country" options={page.markets.map(marketLabel)} value={country} onChange={setCountry} />
              <Row wrap>
                <OutlineBtn onPress={() => { if (market) void save(market.id); }} disabled={busy || !market || property.latitude === null || property.longitude === null}>
                  Verify country
                </OutlineBtn>
                {property.verification_id ? <OutlineBtn onPress={() => void save(null)} disabled={busy}>Clear verification</OutlineBtn> : null}
              </Row>
              {decision === undefined ? (
                <Row wrap>
                  {property.moderation_status === 'in_review' ? <>
                    <OutlineBtn onPress={() => setDecision(true)} disabled={busy}>Approve property</OutlineBtn>
                    <OutlineBtn onPress={() => setDecision(false)} disabled={busy}>Reject submission</OutlineBtn>
                  </> : null}
                  {property.published ? <OutlineBtn onPress={() => setDecision(false)} disabled={busy}>Withdraw property</OutlineBtn> : null}
                </Row>
              ) : (
                <Row wrap>
                  <OutlineBtn onPress={() => void reviewPublication(decision)} disabled={busy}>
                    {decision ? 'Confirm publication' : property.published ? 'Confirm withdrawal' : 'Confirm rejection'}
                  </OutlineBtn>
                  <OutlineBtn onPress={() => setDecision(undefined)} disabled={busy}>Cancel</OutlineBtn>
                </Row>
              )}
            </>
          ) : null}
        </View>
      ) : null}
      {after || next ? (
        <Row wrap>
          {after ? <OutlineBtn onPress={() => reload(null)} disabled={busy}>First page</OutlineBtn> : null}
          {next ? <OutlineBtn onPress={() => reload(next.id)} disabled={busy}>Next page</OutlineBtn> : null}
        </Row>
      ) : null}
    </Section>
  );
}
