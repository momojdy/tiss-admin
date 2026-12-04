import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { readMarketCountries, startMarketRead } from './MarketCatalogue';
import { MarketCountrySelector, type MarketCountryData } from './MarketEntryNotice';
import { resolveDefaultMarket } from './MarketSelection';

export type MarketPersistenceScenario = 'saving' | 'save-error' | 'preference-error';

/** Actual selector and current listed countries; never calls the preference writer. */
export function MarketPersistencePreview({ scenario, copy, onClose }: {
  scenario: MarketPersistenceScenario; copy: Record<string, string>; onClose: () => void;
}) {
  const [data, setData] = useState<MarketCountryData>({ status: scenario === 'preference-error' ? 'error' : 'loading' });
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState(scenario === 'preference-error');
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    if (loadError) return;
    return startMarketRead(signal => readMarketCountries(supabase, signal), setData);
  }, [loadError, revision]);
  // The saving specimen is frozen exactly like the real in-flight save. It closes
  // automatically, so staff are never trapped behind the disabled Cancel button.
  useEffect(() => {
    if (scenario !== 'saving' || data.status !== 'ready') return;
    const timer = setTimeout(onClose, 2000);
    return () => clearTimeout(timer);
  }, [scenario, data.status, onClose]);
  const selected = data.status === 'ready' ? resolveDefaultMarket(data.countries)?.marketId : undefined;
  return <MarketCountrySelector visible copy={copy} data={data} selectedMarketId={selected}
    onCountryPress={() => {}} onClose={onClose} onConfirm={onClose}
    saveState={data.status === 'ready' && !retrying ? scenario === 'saving' ? 'saving' : scenario === 'save-error' ? 'error' : 'idle' : 'idle'}
    preferenceError={loadError} onRetry={() => { setLoadError(false); setRetrying(true); setRevision(value => value + 1); }} />;
}
