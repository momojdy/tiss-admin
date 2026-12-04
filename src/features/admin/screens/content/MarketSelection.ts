import type { MarketCountryData, MarketCountryOption } from './MarketEntryNotice';

/** Founder-approved default, resolved ONLY against the live listed catalogue. */
export const DEFAULT_SHOPPING_COUNTRY = 'HT';
export type MarketSelection = Readonly<{
  open: boolean;
  generation: number;
  data: MarketCountryData;
  confirmedMarketId?: string;
  draftMarketId?: string;
}>;

export const INITIAL_MARKET_SELECTION: MarketSelection = {
  open: false, generation: 0, data: { status: 'unavailable' },
};

export function openMarketSelection(state: MarketSelection): MarketSelection {
  return { ...state, open: true, generation: state.generation + 1, data: { status: 'loading' }, draftMarketId: undefined };
}
export function isCurrentMarketEntry(state: MarketSelection, generation: number): boolean {
  return state.open && state.generation === generation;
}

export function applyMarketCatalogue(state: MarketSelection, generation: number, data: MarketCountryData): MarketSelection {
  if (!isCurrentMarketEntry(state, generation)) return state;
  // A previous confirmed ID must never be silently replaced by the default if delisted.
  const candidate = data.status === 'ready'
    ? data.countries.find(country => state.confirmedMarketId
      ? country.marketId === state.confirmedMarketId
      : country.countryCode === DEFAULT_SHOPPING_COUNTRY)
    : undefined;
  return { ...state, data, draftMarketId: candidate?.marketId };
}

export function chooseMarket(state: MarketSelection, generation: number, marketId: string): MarketSelection {
  if (!isCurrentMarketEntry(state, generation) || state.data.status !== 'ready' ||
      !state.data.countries.some(country => country.marketId === marketId)) return state;
  return { ...state, draftMarketId: marketId };
}

export function selectedMarket(state: MarketSelection): MarketCountryOption | undefined {
  return state.open && state.data.status === 'ready'
    ? state.data.countries.find(country => country.marketId === state.draftMarketId)
    : undefined;
}

export function closeMarketSelection(state: MarketSelection, generation: number): MarketSelection {
  if (!isCurrentMarketEntry(state, generation)) return state;
  return { ...state, open: false, data: { status: 'unavailable' }, draftMarketId: undefined };
}

/** Local confirmation only; account persistence and eligibility are later packages. */
export function confirmMarketSelection(state: MarketSelection, generation: number): MarketSelection {
  if (!isCurrentMarketEntry(state, generation)) return state;
  const choice = selectedMarket(state);
  if (!choice) return state;
  return closeMarketSelection({ ...state, confirmedMarketId: choice.marketId }, generation);
}
