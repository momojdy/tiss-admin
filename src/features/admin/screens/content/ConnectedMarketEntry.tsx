import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { MarketCountrySelector } from './MarketEntryNotice';
import { readMarketCountries, startMarketRead } from './MarketCatalogue';
import {
  INITIAL_MARKET_SELECTION, openMarketSelection, applyMarketCatalogue,
  chooseMarket, closeMarketSelection, confirmMarketSelection, type MarketSelection,
} from './MarketSelection';

/**
 * Confirmed choice is local to this mounted Home/preview, never a global or saved preference.
 * A fresh listed catalogue is required on each opening. Phase 1.5 owns persistence.
 */
export function ConnectedMarketEntry({ visible, onClose }: { visible: boolean; onClose: () => void }) {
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
    const opened = openMarketSelection(current.current);
    update(opened);
    const generation = opened.generation;
    const stop = startMarketRead(signal => readMarketCountries(supabase, signal), data => {
      const next = applyMarketCatalogue(current.current, generation, data);
      if (next !== current.current) update(next);
    });
    return () => {
      stop();
      current.current = closeMarketSelection(current.current, generation);
    };
  }, [visible, update]);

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
    if (next === current.current) return;
    update(next);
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
    />
  );
}
