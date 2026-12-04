import type { SupabaseClient } from '@supabase/supabase-js';
import { COUNTRIES } from './MarketCountryReference';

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

export async function addShoppingMarket(client: SupabaseClient, code: string, label: string): Promise<string> {
  if (!validMarketAddition(code,label,[])) throw new Error('Choose a valid country and display name.');
  const { data, error } = await client.rpc('wantiss_admin_add_shopping_market', { p_country_code: code, p_display_name: label.trim() });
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
}
