import { supabase } from '../../lib/supabase';

export const SECTION_PERMISSION = {
  Requests: 'importer.access.review', Allowances: 'importer.usage.adjust',
  Plans: 'importer.plans.manage', Discounts: 'importer.plans.manage', Budgets: 'importer.provider.manage', Jobs: 'importer.provider.manage', Moderation: 'importer.moderation.review', Rollout: 'importer.provider.manage',
} as const;
export type ImportSection = keyof typeof SECTION_PERMISSION;
const API_SECTION = { Requests: 'requests', Allowances: 'merchants', Plans: 'plans', Discounts: 'plans', Budgets: 'budgets', Jobs: 'jobs', Moderation: 'moderation', Rollout: 'rollout' } as const;
export type RequestRow = {
  id: string; business_id: string; business_name: string; vendor_id: string | null; verification: string;
  platforms: string[]; purpose: string; estimated_monthly_imports: number; rights_acknowledged: boolean;
  status: string; access_status: string | null; decision_reason: string | null; access_reason: string | null;
  created_at: string; decision_at: string | null; destination_feature: 'general'; self_business: boolean;
};
export type QuotaRow = {
  id: string; source: 'trial' | 'subscription' | 'lifetime'; starts_at: string; ends_at: string; revoked_at: string | null;
  import_limit: number; refresh_limit: number; upload_limit: number; bytes_limit: number; attempt_limit: number; concurrency_limit: number;
  import_used: number; import_reserved: number; refresh_used: number; refresh_reserved: number; upload_used: number; upload_reserved: number;
  bytes_used: number; bytes_reserved: number; attempt_used: number;
};
export type LifetimeRow = {
  id: string; status: 'active' | 'suspended' | 'revoked'; mode: 'monthly';
  import_limit: number; refresh_limit: number; upload_limit: number; bytes_limit: number; attempt_limit: number; concurrency_limit: number;
};
export type DiscountRow = {
  id: string; plan_version_id: string; display_name: string; version: number; currency: string; price_minor: number;
  discount_type: 'percent' | 'fixed'; discount_value: number; discount_cycles: number; starts_at: string; ends_at: string; enabled: boolean;
};
export type MerchantRow = {
  business_id: string; business_name: string; vendor_id: string | null; verification: string; access_status: string;
  platforms: string[]; quota: QuotaRow | null; lifetime: LifetimeRow | null; active_period: boolean; self_business: boolean;
};
export type PlanRow = {
  id: string; plan_code: string; version: number; display_name: string; price_minor: number; currency: string; interval_months: number;
  import_limit: number; refresh_limit: number; upload_limit: number; upload_bytes_limit: number; attempt_limit: number; concurrency_limit: number;
  max_skus: number; max_assets: number; available: boolean;
};
export type BudgetRow = { kind: 'day' | 'month'; period_start: string; cap_microusd: number; founder_reserve_microusd: number; reserved_microusd: number; spent_microusd: number };
export type BudgetView = { settings: { applications_enabled: boolean; imports_enabled: boolean; taobao_enabled: boolean; '1688_enabled': boolean; max_operation_cost_microusd: number }; budgets: BudgetRow[] };
export type JobRow = { id: string; business_id: string; business_name: string; platform: 'taobao' | '1688'; source_product_id: string; state: string; attempt_no: number; cache_hit: boolean; cancellation_requested: boolean; error_code: string | null; created_at: string; updated_at: string; reservation_state: string; reserved_cap_microusd: number; actual_cost_microusd: number | null };
export type ReviewRow = {id:string;draft_id:string;business_id:string;business_name:string;title:string;description:string;category:string;currency:string;price_minor:number;compare_at_minor:number|null;stock:number|null;sku_count:number;skus:{name:string;price_minor:number;stock:number}[];rights_confirmed:boolean;market_id:string;weight_grams:number|null;status:string;created_at:string};
export type ReadinessRow={id:string;key:string;value:string};
export type ListResult = DiscountRow[] | ReviewRow[] | ReadinessRow[] | RequestRow[] | MerchantRow[] | PlanRow[] | JobRow[] | BudgetView;

function validJobRow(value: unknown): value is JobRow {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string' && !!row.id && typeof row.business_id === 'string' && !!row.business_id
    && typeof row.business_name === 'string' && (row.platform === 'taobao' || row.platform === '1688')
    && typeof row.source_product_id === 'string' && /^[0-9]{1,32}$/.test(row.source_product_id)
    && typeof row.state === 'string' && typeof row.cancellation_requested === 'boolean' && typeof row.created_at === 'string'
    && typeof row.attempt_no === 'number' && typeof row.cache_hit === 'boolean' && typeof row.reservation_state === 'string'
    && (row.error_code === null || typeof row.error_code === 'string') && typeof row.reserved_cap_microusd === 'number'
    && (row.actual_cost_microusd === null || typeof row.actual_cost_microusd === 'number');
}

const ERROR_MAP: Record<string, string> = {
  IMPORT_ADMIN_PERMISSION_REQUIRED: 'This action requires the corresponding General importer permission.',
  IMPORT_SELF_MANAGEMENT_FORBIDDEN: 'You cannot manage allowances for your own business.',
  IMPORT_SELF_REVIEW_FORBIDDEN: 'You cannot review your own business.',
  IMPORT_APPROVAL_REQUIRED: 'The business must have approved import access and be eligible.',
  IMPORT_BUSINESS_NOT_ELIGIBLE: 'The business or requesting owner is not eligible.',
  IMPORT_LIMIT_BELOW_USAGE: 'The new allowance cannot be lower than units already used or reserved.',
  IMPORT_BUDGET_BELOW_USAGE: 'The new spend limit cannot be lower than spend and existing reservations.',
  IMPORT_OVERLAPPING_PERIOD: 'An allowance already covers that period.',
  IMPORT_LIFETIME_EXISTS: 'This business already has lifetime access; adjust the existing grant instead.',
  GENERAL_CATEGORY_IN_USE: 'This category or its descendants are assigned to listings or legacy import labels. Reclassify products before hiding it or turning a product type into a parent.',
  GENERAL_CATEGORY_IMAGE_INVALID: 'Choose a valid compressed JPEG thumbnail.',
  GENERAL_CATEGORY_CONFLICT: 'Category changed since it was loaded. Refresh before retrying.',
  GENERAL_INVALID_CATEGORY_PARENT: 'Choose an active parent category.',
  IMPORT_DISCOUNT_OVERLAP: 'Another enabled discount overlaps these dates for this plan version.',
  IMPORT_PUBLISHED_PLAN_REQUIRED: 'Publish this plan version before creating a discount.',
  IMPORT_STALE_PLAN_VERSION: 'A newer plan version is already published.',
  IMPORT_ACTIVE_TRIAL_REQUIRED: 'Only a current trial allowance can be adjusted.',
  IMPORT_PLAN_REPLAY_CONFLICT: 'This request has already been used with different plan terms. Refresh before creating a new version.',
  IMPORT_GRANT_REPLAY_CONFLICT: 'This grant was already used with different limits. Refresh before trying again.',
  IMPORT_REQUEST_ALREADY_DECIDED: 'The application was already reviewed. Refresh its status.',
  IMPORT_REVOCATION_FINAL: 'Revoked access cannot be restored through this action.',
};
export async function importerRpc<T = unknown>(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const request = supabase.rpc(name, args);
  const { data, error } = await (signal ? request.abortSignal(signal) : request);
  if (error) {
    const known = Object.keys(ERROR_MAP).find(key => error.message.includes(key));
    throw new Error(known ? ERROR_MAP[known] : error.code === '42501' ? 'Your permission or the business eligibility changed. Refresh and try again.'
      : ['22023', '23514', '22P02', '22003'].includes(error.code) ? 'Invalid values or limits. Review the form.'
      : 'The operation could not be confirmed. Refresh before retrying.');
  }
  return data as T;
}
function validReviewRow(value: unknown): value is ReviewRow {
  const row = value as ReviewRow | null;
  return !!row && !!row.id && typeof row.id === 'string' && typeof row.business_id === 'string'
    && typeof row.draft_id === 'string' && row.status === 'submitted'
    && typeof row.title === 'string' && typeof row.description === 'string' && typeof row.business_name === 'string'
    && typeof row.category === 'string' && typeof row.market_id === 'string'
    && typeof row.rights_confirmed === 'boolean' && typeof row.currency === 'string'
    && Number.isFinite(row.price_minor) && Number.isInteger(row.sku_count) && Array.isArray(row.skus)
    && row.skus.every(sku => sku && typeof sku.name === 'string' && Number.isFinite(sku.price_minor));
}

export async function listGeneralReviewPage(page: number, limit: number, signal?: AbortSignal): Promise<ReviewRow[]> {
  const data = await importerRpc<unknown>('wantiss_general_admin_review_queue', {p_offset:page*limit,p_limit:limit}, signal);
  if (!Array.isArray(data) || data.length > limit || !data.every(validReviewRow)
    || new Set(data.map(row => row.id)).size !== data.length) {
    throw new Error('Product reviews could not be loaded. Refresh to retry.');
  }
  return data;
}

export async function listGeneralImport(section: ImportSection, filter: string, search: string, page: number, limit: number, signal?: AbortSignal): Promise<ListResult> {
  if (section === 'Rollout') {
    const result=await importerRpc<Record<string,string|number|boolean>>('wantiss_general_admin_readiness',{},signal);
    if(!result||typeof result!=='object'||Array.isArray(result))throw new Error('Readiness unavailable.');
    return Object.entries(result).map(([key,value])=>({id:key,key,value:String(value)}));
  }
  if (section === 'Moderation') return listGeneralReviewPage(page, limit, signal);
  const result = section === 'Discounts'
    ? await importerRpc<DiscountRow[]>('wantiss_import_admin_discounts',{p_offset:page*limit,p_limit:limit},signal)
    : section === 'Jobs'
    ? await importerRpc<ListResult>('wantiss_import_admin_jobs', { p_offset: page * limit, p_limit: limit }, signal)
    : await importerRpc<ListResult>('wantiss_import_admin_list', { p_section: API_SECTION[section], p_filter: filter, p_search: search, p_offset: page * limit, p_limit: limit }, signal);
  if (section === 'Budgets' ? !result || Array.isArray(result) || !result.settings || !Array.isArray(result.budgets) : !Array.isArray(result)) {
    throw new Error('General importer data was unavailable. Refresh to retry.');
  }
  if (section === 'Jobs' && (!Array.isArray(result) || !result.every(validJobRow))) {
    throw new Error('Import jobs could not be loaded. Refresh to retry.');
  }
  return result;
}
export const operationUuid = () => globalThis.crypto?.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
  const n = Math.floor(Math.random() * 16); return (c === 'x' ? n : (n & 3) | 8).toString(16);
});
export function integer(value: string | boolean | undefined, label: string, min: number, max: number) {
  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) throw new Error(label + ': enter a whole number.');
  const n = Number(value); if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error(label + ': value is outside the allowed range.'); return n;
}
export function usdMicros(value: string | boolean | undefined) {
  if (typeof value !== 'string' || !/^\d{1,7}(\.\d{1,6})?$/.test(value.trim())) throw new Error('Enter USD with up to six decimal places.');
  const [whole, frac = ''] = value.trim().split('.');
  const n = Number(whole) * 1000000 + Number(frac.padEnd(6, '0'));
  if (!Number.isSafeInteger(n) || n > 1000000000000) throw new Error('USD budget is outside the allowed range.');
  return n;
}
export const showUsd = (micros: number) => (micros / 1000000).toFixed(6).replace(/\.?0+$/, '') || '0';


export async function reviewMedia(id: string, signal?: AbortSignal): Promise<{id: string; url: string | null}[]> {
  const {data, error} = await supabase.functions.invoke('wantiss-general-media', {
    body: {action:'review', review_id:id},
    signal,
  });
  const assets: unknown = data?.assets;
  if (error || !Array.isArray(assets) || !assets.every(asset => asset && typeof asset.id === 'string' && asset.id &&
    (asset.url === null || (typeof asset.url === 'string' && asset.url.startsWith('https://'))))
    || new Set(assets.map(asset => asset.id)).size !== assets.length) {
    throw new Error('Private review media service unavailable.');
  }
  return assets.map(({id, url}) => ({id, url}));
}

