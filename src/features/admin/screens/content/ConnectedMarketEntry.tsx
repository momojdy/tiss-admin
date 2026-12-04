import React, { useLayoutEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { MarketCountrySelector, type MarketCountryData } from './MarketEntryNotice';
import { readMarketCountries, startMarketRead } from './MarketCatalogue';

const UNAVAILABLE: MarketCountryData = { status: 'unavailable' };

/** Fetch only while the existing selector is open; no selection/default yet. */
export function ConnectedMarketEntry({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [data, setData] = useState<MarketCountryData>(UNAVAILABLE);
  useLayoutEffect(() => {
    if (!visible) {
      setData(UNAVAILABLE);
      return;
    }
    return startMarketRead(signal => readMarketCountries(supabase, signal), setData);
  }, [visible]);
  return <MarketCountrySelector visible={visible} onClose={onClose} data={visible ? data : UNAVAILABLE} />;
}
