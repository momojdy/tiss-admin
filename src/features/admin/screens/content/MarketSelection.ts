import type { MarketCountryData, MarketCountryOption } from './MarketEntryNotice';

/** Founder-approved fallback, resolved ONLY against the live listed catalogue. */
export const DEFAULT_SHOPPING_COUNTRY = 'HT';
export type MarketConfirmation = (marketId: string, signal: AbortSignal) => void | Promise<void>;

export type LoginMarketContext = Readonly<{
  status: 'loading' | 'ready' | 'error';
  scope?: string;
  detectedCountryCode?: string;
  /** Resolved effective ID; confirmedMarketId is the saved manual preference. */
  marketId?: string;
  confirmedMarketId?: string;
}>;

/** Location is a hint, not admission. Never choose a country absent from the listed catalogue. */
export function resolveDefaultMarket(countries: readonly MarketCountryOption[], detectedCountryCode?: string): MarketCountryOption | undefined {
  return countries.find(country => country.countryCode === detectedCountryCode) ??
    countries.find(country => country.countryCode === DEFAULT_SHOPPING_COUNTRY);
}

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

export function applyMarketCatalogue(state: MarketSelection, generation: number, data: MarketCountryData, detectedCountryCode?: string): MarketSelection {
  if (!isCurrentMarketEntry(state, generation)) return state;
  // Propose listed Haïti for delisted intent; only explicit confirmation replaces it.
  const candidate = data.status === 'ready'
    ? (state.confirmedMarketId
      ? (data.countries.find(country => country.marketId === state.confirmedMarketId) ?? resolveDefaultMarket(data.countries))
      : resolveDefaultMarket(data.countries, detectedCountryCode))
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

/** Complete the local draft only after the caller has acknowledged any account save. */
export function confirmMarketSelection(state: MarketSelection, generation: number): MarketSelection {
  if (!isCurrentMarketEntry(state, generation)) return state;
  const choice = selectedMarket(state);
  if (!choice) return state;
  return closeMarketSelection({ ...state, confirmedMarketId: choice.marketId }, generation);
}
