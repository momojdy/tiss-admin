/* Published CMS translations retain reviewed-English fallback.
   Bundled copy was assistant-reviewed with explicit owner authorization. */
import {S} from '../store';
import type {LangCode, Txt} from '../data/types';
import {interfaceText} from './interfaceContent';
import {DICT} from './dict';
import {resolveGoodiesText} from './resolveText';
import {WANTISS_LANGUAGES} from '../previewLocales';

export const LANGS: readonly {code: LangCode; label: string}[] = WANTISS_LANGUAGES;
export const DEFAULT_LANG: LangCode = 'en';
export const cfg = {showMachineDrafts: false};

type Table = Record<string, string>;
const en: Table = {
  back: 'Back', home: 'Home', categories: 'Categories', orders: 'Orders', cart: 'Cart', search: 'Search', deliverTo: 'Deliver to',
  searchPh: 'Craving something? Search here', foodDelivery: 'Food delivery', hotFresh: 'Hot and fresh to you', groceries: 'Groceries', drugstore: 'Drugstore',
  couponsOffers: 'Coupons and offers', codesCheckout: 'Codes you can use at checkout', flashDeals: 'Flash deals', orderAgain: 'Order again', recentlyViewed: 'Recently viewed',
  popularVendors: 'Popular vendors', seeAll: 'See all', freshProduce: 'Fresh produce', haitianSpecialties: 'Haitian specialties', trending: 'Trending right now',
  restaurantsNear: 'Restaurants near you', yourCart: 'Your cart', viewCart: 'View cart', addToCart: 'Add to cart', checkout: 'Checkout', placeOrder: 'Place order',
  language: 'Language', settings: 'Settings', closed: 'Closed', soldOut: 'Sold out', freeDelivery: 'Free delivery', delivery: 'delivery', minOrder: 'Min. order',
};
/* Owner-authorized assistant review, recorded in localization-20261129. */
export const REVIEWED: LangCode[] = ['en', 'fr', 'ht', 'es', 'zh-Hans'];
const allowed = (l: string) => REVIEWED.includes(l as LangCode) || cfg.showMachineDrafts;

export function t(key: string, vars?: Record<string, string | number>): string {
  const l: string = S.lang || DEFAULT_LANG;
  let s: string | undefined = l !== 'en' && allowed(l) ? DICT[en[key]]?.[l] : undefined;
  s = interfaceText(key, l as LangCode, cfg.showMachineDrafts) || s || en[key] || key;
  if (vars) Object.keys(vars).forEach(k => (s = (s as string).replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]))));
  return s as string;
}

/* admin-managed text with fallback. Never returns an empty string when English exists. */
export function tx(v: Txt | undefined | null): string {
  return resolveGoodiesText(v, (S.lang || DEFAULT_LANG) as LangCode, cfg.showMachineDrafts);
}

/* Broad coverage without editing every screen: <T> passes its text through here. Exact English match, otherwise unchanged. */
export function ts(s: string): string {
  const l: string = S.lang || DEFAULT_LANG;
  if (l === 'en') return s;
  const draftsOk = cfg.showMachineDrafts || REVIEWED.includes(l as LangCode);
  if (!draftsOk) return s;
  const e = DICT[s]; return (e && e[l]) || s;
}
