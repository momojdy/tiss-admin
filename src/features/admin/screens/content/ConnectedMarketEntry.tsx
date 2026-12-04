import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { MarketCountrySelector } from './MarketEntryNotice';
import { readMarketCountries, startMarketRead } from './MarketCatalogue';
import {
  INITIAL_MARKET_SELECTION, openMarketSelection, applyMarketCatalogue,
  chooseMarket, closeMarketSelection, confirmMarketSelection, type MarketSelection, type LoginMarketContext,
} from './MarketSelection';

/**
 * Consumer confirmation lives in the current login's memory; admin preview remains isolated.
 * A fresh listed catalogue is required on each opening. Phase 1.5 owns persistence.
 */
export function ConnectedMarketEntry({ visible, onClose, loginMarket, onMarketConfirmed, copy }: {
  visible: boolean; onClose: () => void; loginMarket?: LoginMarketContext; onMarketConfirmed?: (marketId: string) => void; copy?: Record<string,string>;
}) {
  const current = useRef<MarketSelection>(INITIAL_MARKET_SELECTION);
  const [selection, setSelection] = useState<MarketSelection>(INITIAL_MARKET_SELECTION);
  const update = useCallback((next: MarketSelection) => {
    current.current = next;
    setSelection(next);
  }, []);
  useLayoutEffect(() => {
    if (!visible) {
      update(current.current);
      return;
    }
    const base = loginMarket ? { ...current.current, confirmedMarketId: loginMarket.confirmedMarketId } : current.current;
    const opened = openMarketSelection(base);
    update(opened);
    const generation = opened.generation;
    const stop = loginMarket?.status === 'loading' ? () => {} : startMarketRead(signal => readMarketCountries(supabase, signal), data => {
      const next = applyMarketCatalogue(current.current, generation, data, loginMarket?.detectedCountryCode);
      if (next !== current.current) update(next);
    });
    return () => {
      stop();
      current.current = closeMarketSelection(current.current, generation);
    };
  }, [visible, update, loginMarket?.status, loginMarket?.detectedCountryCode, loginMarket?.confirmedMarketId]);

  const generation = selection.generation;
  const dismiss = () => {
    const next = closeMarketSelection(current.current, generation);
    if (next === current.current) return;
    update(next);
    onClose();
  };
  const choose = (marketId: string) => {
    const next = chooseMarket(current.current, generation, marketId);
    if (next !== current.current) update(next);
  };
  const confirm = () => {
    const next = confirmMarketSelection(current.current, generation);
    if (next === current.current || !next.confirmedMarketId) return;
    update(next);
    onMarketConfirmed?.(next.confirmedMarketId);
    onClose();
  };
  return (
    <MarketCountrySelector
      visible={visible && selection.open}
      onClose={dismiss}
      data={selection.data}
      selectedMarketId={selection.draftMarketId}
      onCountryPress={choose}
      onConfirm={confirm}
      copy={copy}
    />
  );
}
