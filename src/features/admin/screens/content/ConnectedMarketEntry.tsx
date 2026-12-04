import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { MarketCountrySelector, type MarketLocationResult, type MarketLocationState } from './MarketEntryNotice';
import { readMarketCountries, startMarketRead } from './MarketCatalogue';
import {
  INITIAL_MARKET_SELECTION, openMarketSelection, applyMarketCatalogue,
  chooseMarket, closeMarketSelection, confirmMarketSelection, isCurrentMarketEntry,
  type MarketSelection, type LoginMarketContext, type MarketConfirmation,
} from './MarketSelection';

/** Consumer saves through its account-scoped host; admin preview stays local. */
export function ConnectedMarketEntry({ visible, onClose, loginMarket, onMarketConfirmed, onMarketRetry, copy, onLocateCountry }: {
  visible: boolean; onClose: () => void; loginMarket?: LoginMarketContext; onMarketConfirmed?: MarketConfirmation; onMarketRetry?: () => void; copy?: Record<string,string>; onLocateCountry?: (signal: AbortSignal) => Promise<MarketLocationResult>;
}) {
  const current = useRef<MarketSelection>(INITIAL_MARKET_SELECTION);
  const operation = useRef<AbortController | undefined>(undefined);
  const locationOperation = useRef<AbortController | undefined>(undefined);
  const [locationState, setLocationState] = useState<MarketLocationState>('idle');
  const [selection, setSelection] = useState<MarketSelection>(INITIAL_MARKET_SELECTION);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'error'>('idle');
  const [revision, setRevision] = useState(0);
  const update = useCallback((next: MarketSelection) => {
    current.current = next;
    setSelection(next);
  }, []);
  const status = loginMarket?.status;
  const country = loginMarket?.detectedCountryCode;
  const scope = loginMarket?.scope;
  useLayoutEffect(() => {
    setSaveState('idle');
    setLocationState('idle');
    if (!visible) { update(current.current); return; }
    const base = loginMarket ? { ...current.current, confirmedMarketId: loginMarket.confirmedMarketId } : current.current;
    const opened = openMarketSelection(base);
    update(opened);
    const generation = opened.generation;
    const stop = status === 'loading' ? () => {} : status === 'error'
      ? (() => { update(applyMarketCatalogue(current.current, generation, { status: 'error' })); return () => {}; })()
      : startMarketRead(signal => readMarketCountries(supabase, signal), data => {
        const next = applyMarketCatalogue(current.current, generation, data, country);
        if (next !== current.current) update(next);
      });
    return () => {
      stop();
      locationOperation.current?.abort(); locationOperation.current = undefined;
      operation.current?.abort();
      operation.current = undefined;
      current.current = closeMarketSelection(current.current, generation);
    };
    // Confirmed preference is sampled on opening/startup. A successful save must
    // not reopen this entry when the host publishes its acknowledged choice.
  }, [visible, update, status, country, scope, revision]);

  const generation = selection.generation;
  const dismiss = () => {
    if (operation.current) return;
    locationOperation.current?.abort(); locationOperation.current = undefined;
    const next = closeMarketSelection(current.current, generation);
    if (next === current.current) return;
    update(next);
    onClose();
  };
  const choose = (marketId: string) => {
    if (operation.current || locationOperation.current) return;
    setLocationState('idle');
    const next = chooseMarket(current.current, generation, marketId);
    if (next !== current.current) { setSaveState('idle'); update(next); }
  };
  const confirm = () => {
    if (operation.current || locationOperation.current) return;
    const next = confirmMarketSelection(current.current, generation);
    if (next === current.current || !next.confirmedMarketId) return;
    const controller = new AbortController();
    operation.current = controller;
    setSaveState('saving');
    const active = () => operation.current === controller && !controller.signal.aborted && isCurrentMarketEntry(current.current, generation);
    const success = () => {
      if (!active()) return;
      operation.current = undefined;
      setSaveState('idle');
      update(next);
      onClose();
    };
    const failure = () => {
      if (!active()) return;
      operation.current = undefined;
      setSaveState('error');
    };
    try {
      const result = onMarketConfirmed?.(next.confirmedMarketId, controller.signal);
      if (result && typeof result.then === 'function') void Promise.resolve(result).then(success, failure);
      else success(); // Admin preview: local confirmation, no customer preference write.
    } catch { failure(); }
  };
  const locate = async () => {
    if (!onLocateCountry || operation.current || locationOperation.current ||
        !isCurrentMarketEntry(current.current, generation) || current.current.data.status !== 'ready') return;
    const controller = new AbortController();
    locationOperation.current = controller; setLocationState('locating');
    const active = () => locationOperation.current === controller && !controller.signal.aborted && isCurrentMarketEntry(current.current, generation);
    try {
      const result = await onLocateCountry(controller.signal);
      if (!active()) return;
      if (result.status !== 'found') { setLocationState(result.status); return; }
      const data = current.current.data;
      const match = data.status === 'ready' ? data.countries.find(c => c.countryCode === result.countryCode) : undefined;
      if (!match) { setLocationState('unsupported'); return; }
      const next = chooseMarket(current.current, generation, match.marketId);
      // A new data identity aligns the existing wheel to the detected draft, without saving.
      if (next.data.status === 'ready') update({ ...next, data: { ...next.data } });
      setLocationState('found');
    } catch { if (active()) setLocationState('unavailable'); }
    finally { if (locationOperation.current === controller) locationOperation.current = undefined; }
  };
  const retry = () => {
    if (operation.current) return;
    if (status === 'error') onMarketRetry?.();
    else setRevision(value => value + 1);
  };
  return (
    <MarketCountrySelector
      visible={visible && selection.open}
      onClose={dismiss}
      data={selection.data}
      selectedMarketId={selection.draftMarketId}
      onCountryPress={choose}
      onConfirm={confirm}
      saveState={saveState}
      preferenceError={status === 'error'}
      onRetry={retry}
      onUseLocation={onLocateCountry ? locate : undefined}
      locationState={locationState}
      copy={copy}
    />
  );
}
