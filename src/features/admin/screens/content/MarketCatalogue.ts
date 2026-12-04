import type { SupabaseClient } from '@supabase/supabase-js';
import type { MarketCountryData, MarketCountryOption } from './MarketEntryNotice';

const MAX_COUNTRIES = 250;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reject a malformed catalogue rather than invent fallback markets. */
export function parseMarketCountries(rows: unknown): readonly MarketCountryOption[] {
  if (!Array.isArray(rows) || rows.length > MAX_COUNTRIES) throw new Error('Invalid market catalogue');
  const marketIds = new Set<string>();
  const countryCodes = new Set<string>();
  return rows.map((row: unknown) => {
    if (!row || typeof row !== 'object') throw new Error('Invalid market row');
    const { market_id, country_code, display_name } = row as Record<string, unknown>;
    if (
      typeof market_id !== 'string' || !UUID.test(market_id) ||
      typeof country_code !== 'string' || !/^[A-Z]{2}$/.test(country_code) ||
      typeof display_name !== 'string' || !display_name.length ||
      Array.from(display_name).length > 100 || display_name !== display_name.trim() ||
      marketIds.has(market_id.toLowerCase()) || countryCodes.has(country_code)
    ) throw new Error('Invalid market row');
    marketIds.add(market_id.toLowerCase());
    countryCodes.add(country_code);
    return { marketId: market_id, countryCode: country_code, displayName: display_name };
  });
}

/** Catalogue only: no user preferences, feature release, or merchant eligibility. */
export async function readMarketCountries(client: SupabaseClient, signal: AbortSignal): Promise<MarketCountryData> {
  const { data, error } = await client.from('wantiss_shopping_markets')
    .select('market_id,country_code,display_name')
    .eq('is_listed', true)
    .order('sort_order', { ascending: true })
    .order('country_code', { ascending: true })
    .limit(MAX_COUNTRIES + 1)
    .abortSignal(signal);
  if (error || signal.aborted) throw new Error('Unable to read market catalogue');
  return { status: 'ready', countries: parseMarketCountries(data) };
}

/** A bounded cancellable read. Results from closed/superseded entries are ignored. */
export function startMarketRead(
  read: (signal: AbortSignal) => Promise<MarketCountryData>,
  deliver: (data: MarketCountryData) => void,
  timeoutMs = 10000,
): () => void {
  const controller = new AbortController();
  let active = true;
  const finish = (data: MarketCountryData) => {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    deliver(data);
  };
  const timer = setTimeout(() => {
    finish({ status: 'error' });
    controller.abort();
  }, timeoutMs);
  deliver({ status: 'loading' });
  void Promise.resolve().then(() => {
    if (!active) return;
    return read(controller.signal).then(finish, () => finish({ status: 'error' }));
  }).catch(() => finish({ status: 'error' }));
  return () => {
    active = false;
    clearTimeout(timer);
    controller.abort();
  };
}
