import { parseChannelError } from './homeChannelContract';
import {
  decodeGoodiesPage,
  discoveryFailure,
  readGoodiesContext,
  type DiscoveryRpc,
} from './homeGoodiesDiscovery';

export type SearchKind = 'product' | 'merchant';
const searchKeys = [
  'v', 'surface', 'feature', 'requestId', 'contextRevision', 'serverTime', 'validUntil',
  'entries', 'nextCursor', 'hasMore',
];
export const HOME_QUERY_LIMIT = 96;

export function validHomeSearchQuery(query: string) {
  const length = Array.from(query).length;
  return length >= 1 && length <= HOME_QUERY_LIMIT &&
    !!query.trim() && !/[\u0000-\u001f\u007f-\u009f]/.test(query) &&
    new Set(query.trim().toLowerCase().split(/\s+/)).size <= 8;
}

export async function readHomeSearch(
  rpc: DiscoveryRpc,
  marketId: string,
  query: string,
  signal: AbortSignal,
  options: { kind?: SearchKind; cursor?: string; limit?: number; submitted?: boolean } = {},
) {
  if (!validHomeSearchQuery(query)) throw discoveryFailure('INVALID_REQUEST', false);
  const context = await readGoodiesContext(rpc, marketId, signal);
  const { kind, cursor, limit = 12, submitted } = options;
  const { data, error } = await rpc('wantiss_discovery_search_v1', {
    p_market: marketId,
    p_request: { v: 1, query, contextRevision: context.contextRevision, limit, ...(kind && { kind }), ...(cursor && { cursor }), ...(submitted && { submitted }) },
  }, signal);
  if (signal.aborted) throw discoveryFailure();
  if (error) {
    const code = (error as { code?: string }).code;
    throw code === 'PGRST202' || code === '42883' ? discoveryFailure('UNAVAILABLE', false) : discoveryFailure();
  }
  return decodeHomeSearch(data,marketId,context.contextRevision,limit,kind,cursor);
}

export function decodeHomeSearch(data:unknown,marketId:string,contextRevision:string,limit:number,kind?:SearchKind,cursor?:string) {
  const failure = parseChannelError(data);
  if (failure) throw failure;
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw discoveryFailure();
  const raw = data as Record<string, unknown>;
  if (Object.keys(raw).length !== searchKeys.length || !searchKeys.every(key => Object.hasOwn(raw, key)) ||
    raw.surface !== 'search' || raw.feature !== 'goodies') throw discoveryFailure();
  const { surface, feature, ...fields } = raw;
  void surface;
  void feature;
  const generation = contextRevision;
  const request = { v: 1 as const, channel: 'forYou' as const, contextRevision: generation, limit, cursor };
  const page = decodeGoodiesPage({ ...fields, channel: 'forYou', generation, coverage: 'complete' },
    marketId, request, cursor ? generation : undefined);
  if (!page || kind && page.entries.some(item => item.listing.ref.kind !== kind)) throw discoveryFailure();
  return page;
}

export type HomeSearchPage = Awaited<ReturnType<typeof readHomeSearch>>;
