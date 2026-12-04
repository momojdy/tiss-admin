import type { SupabaseClient } from '@supabase/supabase-js';
import { COUNTRIES } from './MarketCountryReference';


/** Bound RPCs even when a transport ignores AbortSignal; discard late responses. */
function request<T>(signal: AbortSignal | undefined, work: (signal: AbortSignal) => PromiseLike<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const controller = new AbortController();
    let finished = false;
    const finish = (ok: boolean, value?: T, error?: unknown) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      if (ok) resolve(value as T);
      else { controller.abort(); reject(error instanceof Error ? error : new Error('Request could not be confirmed. Reload the catalogue before retrying.')); }
    };
    const cancel = () => finish(false);
    const timer = setTimeout(cancel, 10000);
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) { cancel(); return; }
    void Promise.resolve().then(() => {
      if (finished) return;
      return work(controller.signal).then(value => finish(true, value), error => finish(false, undefined, error));
    }).catch(error => finish(false, undefined, error));
  });
}

export function marketReferenceMatches(query: string, listedCodes: readonly string[]) {
  const needle = query.trim().toLowerCase();
  const listed = new Set(listedCodes);
  if (!needle) return [];
  return COUNTRIES.filter(row => !listed.has(row.code) && (row.code.toLowerCase().includes(needle) || row.name.toLowerCase().includes(needle))).slice(0, 12);
}

export function validMarketAddition(code: string, label: string, listedCodes: readonly string[]) {
  return COUNTRIES.some(row => row.code === code) && !listedCodes.includes(code) &&
    label.trim().length > 0 && Array.from(label.trim()).length <= 100 && !/[\u0000-\u001f\u007f-\u009f]/.test(label);
}

export async function addShoppingMarket(client: SupabaseClient, code: string, label: string, signal?: AbortSignal): Promise<string> {
  if (!validMarketAddition(code,label,[])) throw new Error('Choose a valid country and display name.');
  return request(signal, async boundedSignal => {
    const { data, error } = await client.rpc('wantiss_admin_add_shopping_market', { p_country_code: code, p_display_name: label.trim() }).abortSignal(boundedSignal);
    if (error) {
      if (error.code === '42501') throw new Error('Only an active, verified Super Admin can add shopping markets.');
      if (error.code === '23505') throw new Error('This country already exists. Reload the catalogue.');
      if (error.code === '22023') throw new Error('The country or display name was rejected. Reload and check your selection.');
      throw new Error('Addition could not be confirmed. Reload the catalogue before retrying.');
    }
    if (typeof data !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data)) {
      throw new Error('Addition could not be confirmed. Reload the catalogue before retrying.');
    }
    return data;
  });
}


export type AdminMarketRow = Readonly<{market_id:string;country_code:string;display_name:string;sort_order:number;is_listed:boolean}>;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function parseAdminMarkets(data:unknown):AdminMarketRow[]{
  if(!Array.isArray(data)||data.length>250)throw new Error('Invalid administrative catalogue');
  const ids=new Set<string>(),codes=new Set<string>(),orders=new Set<number>();
  return data.map(row=>{
    if(!row||typeof row!=='object'||typeof row.market_id!=='string'||!UUID.test(row.market_id)||
      typeof row.country_code!=='string'||!/^[A-Z]{2}$/.test(row.country_code)||
      typeof row.display_name!=='string'||!row.display_name.trim()||row.display_name!==row.display_name.trim()||
      Array.from(row.display_name).length>100||typeof row.is_listed!=='boolean'||
      !Number.isSafeInteger(row.sort_order)||row.sort_order<0||ids.has(row.market_id)||codes.has(row.country_code)||orders.has(row.sort_order))
      throw new Error('Invalid administrative catalogue');
    ids.add(row.market_id);codes.add(row.country_code);orders.add(row.sort_order);
    return {market_id:row.market_id,country_code:row.country_code,display_name:row.display_name,sort_order:row.sort_order,is_listed:row.is_listed};
  }).sort((a,b)=>a.sort_order-b.sort_order);
}
export async function readAdminMarkets(client:SupabaseClient,signal:AbortSignal):Promise<AdminMarketRow[]>{
  return request(signal, async boundedSignal => {
    const {data,error}=await client.rpc('wantiss_admin_shopping_markets').abortSignal(boundedSignal);
    if(error||signal.aborted)throw new Error('Administrative catalogue unavailable. Reload.');
    return parseAdminMarkets(data);
  });
}
export async function updateAdminMarket(client:SupabaseClient,before:AdminMarketRow,name:string,listed:boolean,swap?:AdminMarketRow,signal?:AbortSignal):Promise<AdminMarketRow>{
  if(!validMarketAddition(before.country_code,name,[])||typeof listed!=='boolean'||swap?.market_id===before.market_id)throw new Error('Invalid market change.');
  return request(signal, async boundedSignal => {
    const {data,error}=await client.rpc('wantiss_admin_update_shopping_market',{
      p_market_id:before.market_id,p_expected:before,p_display_name:name.trim(),p_is_listed:listed,
      p_swap_with:swap?.market_id??null,p_expected_swap:swap??null
    }).abortSignal(boundedSignal);
    if(error?.code==='40001')throw new Error('Catalogue changed. Reload before reviewing again.');
    if(error?.code==='42501')throw new Error('Only an active, verified Super Admin can change markets.');
    if(error)throw new Error('Change could not be confirmed. Reload before retrying.');
    const [row]=parseAdminMarkets([data]);
    if(row.market_id!==before.market_id||row.country_code!==before.country_code||row.display_name!==name.trim()||
      row.is_listed!==listed||row.sort_order!==(swap?.sort_order??before.sort_order))throw new Error('Change could not be confirmed. Reload before retrying.');
    return row;
  });
}
