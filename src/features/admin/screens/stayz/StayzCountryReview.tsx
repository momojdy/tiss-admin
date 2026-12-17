import { useEffect, useRef, useState } from 'react';
import { Image, View } from 'react-native';
import { supabase } from '../../lib/supabase';
import { hasServerPermission, session } from '../../state/access';
import { useDb } from '../../state/db';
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
  market_id: string | null;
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

async function readReviewPage(after: string | null, signal: AbortSignal): Promise<ReviewPage> {
  const {data, error} = await supabase.rpc('wantiss_stayz_country_review_v1', {p_after: after}).abortSignal(signal);
  const markets: unknown = data?.markets;
  const properties: unknown = data?.properties;
  if (error || !Array.isArray(markets) || !Array.isArray(properties)
    || !markets.every(market => market && typeof market.id === 'string'
      && typeof market.code === 'string' && typeof market.name === 'string')
    || !properties.every(property => property && typeof property.id === 'string'
      && typeof property.name === 'string' && typeof property.moderation_status === 'string'
      && typeof property.location_version === 'string' && typeof property.published === 'boolean'
      && typeof property.source_eligible === 'boolean'
      && (property.location === null || typeof property.location === 'string')
      && (property.latitude === null || Number.isFinite(property.latitude))
      && (property.longitude === null || Number.isFinite(property.longitude))
      && (property.verification_id === null || typeof property.verification_id === 'string')
      && (property.market_id === null || typeof property.market_id === 'string')
      && (property.country_code === null || typeof property.country_code === 'string'))) {
    throw new Error('Could not load Stayz properties.');
  }
  return {markets, properties};
}

export function StayzCountryReview() {
  useDb();
  const owner = session.userId;
  if (!owner || !hasServerPermission('ecosystem', 'view')) {
    return <Section title="Property country review"><Txt mut>Ecosystem access is required.</Txt></Section>;
  }
  return <StayzCountryReviewSession key={owner} owner={owner} />;
}

function StayzCountryReviewSession({ owner }: { owner: string }) {
  const [after, setAfter] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState<ReviewPage | null>(null);
  const [property, setProperty] = useState<Property | null>(null);
  const [country, setCountry] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [decision, setDecision] = useState<boolean>();
  const [needsReload, setNeedsReload] = useState(false);
  const busyRef = useRef(false);
  const blocked = useRef(false);
  const mounted = useRef(false);
  const scope = JSON.stringify([owner, after, revision]);
  const selection = useRef<{scope: string; property: Property | null} | null>(null);
  const receiptRead = useRef<AbortController | null>(null);
  selection.current = {scope, property};

  const mayReadNow = () => mounted.current && !!owner && session.userId === owner
    && hasServerPermission('ecosystem', 'view');
  const mayWriteNow = () => mayReadNow() && hasServerPermission('ecosystem', 'edit')
    && hasServerPermission('content.publish', 'manage');

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      receiptRead.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!owner || !hasServerPermission('ecosystem', 'view')) return;
    const controller = new AbortController();
    const current = () => session.userId === owner && selection.current?.scope === scope
      && hasServerPermission('ecosystem', 'view');
    const deadline = setTimeout(() => {
      controller.abort();
      if (current()) setError('Could not load Stayz properties.');
    }, 10000);
    void readReviewPage(after, controller.signal).then(data => {
      if (!controller.signal.aborted && current()) {
        setPage(data);
        blocked.current = false;
        setNeedsReload(false);
      }
    }, () => {
      if (!controller.signal.aborted && current()) setError('Could not load Stayz properties.');
    }).finally(() => clearTimeout(deadline));
    return () => { clearTimeout(deadline); controller.abort(); };
  }, [after, owner, scope]);

  const properties = page?.properties.slice(0, PAGE_SIZE) ?? [];
  const market = page?.markets.find(option => marketLabel(option) === country);
  const next = page && page.properties.length > PAGE_SIZE ? properties.at(-1) : undefined;
  const mayVerify = hasServerPermission('ecosystem', 'edit') && hasServerPermission('content.publish', 'manage');

  const reload = (cursor: string | null = after) => {
    if (busyRef.current) return;
    selection.current = null;
    setPage(null);
    setProperty(null);
    setCountry('');
    setDecision(undefined);
    setError('');
    setNotice('');
    setAfter(cursor);
    setRevision(value => value + 1);
  };

  const write = async (
    target: Property, request: (signal: AbortSignal) => PromiseLike<{error: {code?: string} | null}>,
    matches: (row: Property) => boolean, success: string, conflict: string,
  ) => {
    const current = () => mayWriteNow() && selection.current?.scope === scope
      && selection.current.property === target;
    if (!current() || busyRef.current || blocked.current) return;

    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    let failureText = 'The change could not be confirmed. Reload the property to check its current status.';
    const controller = new AbortController();
    receiptRead.current = controller;
    const deadline = setTimeout(() => controller.abort(), 10000);
    try {
      const {error: failure} = await request(controller.signal);
      if (!current()) return;
      if (controller.signal.aborted) throw new Error(failureText);
      if (failure) {
        if (failure.code === '40001') failureText = conflict;
        throw new Error(failureText);
      }
      const data = await readReviewPage(after, controller.signal);
      if (!current()) return;
      const saved = data.properties.find(row => row.id === target.id);
      if (controller.signal.aborted || !saved || !matches(saved)) throw new Error(failureText);
      selection.current = {scope, property: saved};
      setPage(data);
      setProperty(saved);
      setCountry('');
      setDecision(undefined);
      setNotice(success);
    } catch {
      if (current()) {
        blocked.current = true;
        setNeedsReload(true);
        setError(failureText);
      }
    } finally {
      clearTimeout(deadline);
      if (receiptRead.current === controller) receiptRead.current = null;
      busyRef.current = false;
      if (mayReadNow()) setBusy(false);
    }
  };

  const save = (marketId: string | null) => {
    if (!property || (marketId !== null && (!market || market.id !== marketId))) return;
    return write(property, signal => supabase.rpc('wantiss_stayz_verify_country_v1', {
      p_listing: property.id,
      p_version: property.location_version,
      p_previous: property.verification_id,
      p_market: marketId,
    }).abortSignal(signal), row => row.location_version === property.location_version && (marketId === null
      ? row.verification_id === null && row.country_code === null
      : row.market_id === marketId && row.country_code === market?.code
        && !!row.verification_id && row.verification_id !== property.verification_id),
    marketId ? 'Property country verified.' : 'Property country verification cleared.',
    'This property changed. Reload before reviewing it again.');
  };

  const reviewPublication = (publish: boolean) => {
    if (!property) return;
    const withdrawn = property.published;
    return write(property, signal => supabase.rpc('wantiss_stayz_review_decision_v1', {
      p_listing: property.id,
      p_version: property.location_version,
      p_publish: publish,
    }).abortSignal(signal), row => publish ? row.published && row.moderation_status === 'published'
      : !row.published && (row.moderation_status === 'paused' || (!withdrawn && row.moderation_status === 'rejected')),
    publish ? 'Property published in Stayz.' : withdrawn ? 'Property withdrawn from Stayz.' : 'Submission rejected.',
    'This property changed. Reload to review it again.');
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
            selection.current = {scope, property: item};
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
            {(Array.isArray(property.photos) ? property.photos : []).map((uri, index) => typeof uri === 'string' && propertyPhoto.test(uri)
              ? <Image key={uri + index} source={{ uri }} accessibilityLabel={'Property photo ' + (index + 1)}
                  style={{ width: 86, height: 86, borderRadius: 8 }} /> : null)}
          </Row>
          {property.latitude !== null && property.longitude !== null ? <Txt>{property.latitude}, {property.longitude}</Txt> : null}
          {property.cover_measured === undefined ? null
            : <Txt>{property.cover_measured ? 'Home cover measured' : 'Home cover awaiting measurement'}</Txt>}
          <Txt>{property.country_code ? 'Verified country · ' + property.country_code : 'Country unverified'}</Txt>
          <Txt>{property.source_eligible ? 'Meets listing and country requirements' : 'Ineligible for homepage listings'}</Txt>
          {mayVerify && page && !needsReload ? (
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
