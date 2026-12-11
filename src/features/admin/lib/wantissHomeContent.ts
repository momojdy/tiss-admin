// Published Home page content (CMS key "wantiss.home").
// Every field is optional: anything missing or blank falls back to the built-in default below, so an empty CMS never changes the screen.
// Keep this file identical to src/features/admin/lib/wantissHomeContent.ts in the tiss-admin repo.

export const HOME_CONTENT_KEY = 'wantiss.home';
export const DEFAULT_CHANNEL_ORDER='favs,forYou,flash,locals,newArrivals,live,categories';
/** Missing legacy field uses default; malformed explicit configuration is not accepted. */
export function parseHomeChannelOrder(value:unknown):string[]|null{
  if(typeof value!=='string')return null;
  const ids=value.split(',');
  return ids.length>=1&&ids.length<=7&&new Set(ids).size===ids.length&&ids.every(id=>DEFAULT_CHANNEL_ORDER.split(',').includes(id))?ids:null;
}
export function resolvedHomeChannelOrder(value:unknown):string{
  return value===undefined?DEFAULT_CHANNEL_ORDER:parseHomeChannelOrder(value)?.join(',')??'forYou';
}


export const HOME_CATEGORIES = [
  'Goodies', 'Woulib', 'Services', 'Globiz', 'Konsoliss', 'Stays', 'Flyz', 'Habita', 'Rideza', 'Frenzies',
  'Arts & Lits', 'Streamz', 'Gatherz', 'Glowz', 'Prezo', 'Top Up', 'Deals', 'Bidz', 'Lutz', 'More',
] as const;

export const homeCategorySlug = (label: string) =>
  label.toLowerCase().replace(/&/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

export type HomeCopy = Record<string, string>;
export type HomeContent = { copy: HomeCopy; images: Record<string, string>; eligibility?: Record<HomeMarketGroup, boolean> };

const base: HomeCopy = {
  channel_order: DEFAULT_CHANNEL_ORDER,
  teaser_market_ids: '', banner_market_ids: '', popup_market_ids: '',
  market_title: "Shopping country",
  market_loading: "Loading countries…",
  market_error: "Couldn't load countries.",
  market_unavailable: "Country selection is not available yet.",
  market_empty: "No shopping countries available.",
  market_cancel: "Cancel",
  market_close: "Close",
  market_confirm: "Confirm",
  market_saving: "Saving…",
  market_save_error: "Couldn't confirm your saved country. Please try again.",
  market_preference_error: "Couldn't load your shopping country. Please retry.",
  market_retry: "Retry",
  tab_favs: 'Favs', tab_for_you: 'For you', tab_flash: 'Flash', tab_locals: 'Locals', tab_new_arrivals: 'New Arrivals', tab_live: 'Live',
  categories_label: 'Categories...',
  channel_content_pending: "There’s more to discover. Explore Wantiss using the shortcuts above.",
  home_state_idle_message: "Explore the marketplace when you’re ready.",
  home_state_loading_message: "Getting your shopping experience ready.",
  home_state_empty_message: "There are no results in this channel right now. Explore another channel.",
  home_state_error_message: "We couldn’t load this content. Try again when you’re ready.",
  home_state_offline_message: "Reconnect to the internet to continue exploring.",
  home_state_unavailable_message: "This content is not available right now.",
  home_state_permission_message: "You can explore by choosing your shopping country manually.",
  home_state_refreshing_message: "Updating your results…",
  home_state_more_message: "Loading more…",
  home_state_partial_message: "Some content is temporarily unavailable.",
  home_state_error_data_message: "Some results couldn’t be updated.",
  home_state_stale_message: "Content needs to be updated before it can be shown.",
  home_state_retry: "Try again",
  home_discovery_schedule: "Schedule order",
  home_discovery_more: "Load more",
  home_discovery_refresh: "Refresh listings",
  home_state_choose_market: "Choose shopping country",
  home_state_explore: "Explore For you",
  home_neutral_featured: "Discover",
  home_neutral_flash: "Explore",
  home_neutral_teaser_caption: "Find something you love",
  home_neutral_voucher: "Wantiss",
  home_neutral_banner_text: "A world to explore",
  home_neutral_notice: "Explore the features above",
  home_state_pending_title: "Discover what’s next",
  home_state_idle_title: "Explore at your own pace",
  home_state_initialLoading_title: "A little moment",
  home_state_empty_title: "Nothing here just yet",
  home_state_errorEmpty_title: "Something went wrong",
  home_state_offline_title: "You’re offline",
  home_state_unavailable_title: "Not available here yet",
  home_state_permissionDenied_title: "Choose how to explore",
  slogan_1: 'Buy Happiness', slogan_2: 'Wantiss', slogan_3: 'Sell Joy',
  feature_shortcut_loading: 'Checking feature access…',
  feature_shortcut_unavailable: 'This feature is unavailable right now.',
  feature_shortcut_close: 'Close',
  feature_shortcut_preview_existing: 'The existing feature homepage would open. This preview does not authorize a release.',
  feature_shortcut_preview_development: 'This feature opens only in a development build. It is unavailable in release builds.',
  feature_shortcut_preview_restricted: 'The feature opens with restricted capabilities. Live listings and transactions are not available.',
  goodies_shortcut_loading: 'Checking Goodies access…',
  goodies_shortcut_unavailable: 'Goodies is unavailable right now.',
  goodies_shortcut_error: 'We couldn’t verify Goodies access. Please try again.',
  goodies_shortcut_restricted: 'Goodies shopping access is restricted. Your existing orders remain available.',
  goodies_shortcut_retry: 'Try again',
  goodies_shortcut_history: 'View existing orders',
  goodies_shortcut_close: 'Close',
  goodies_shortcut_preview_allowed: 'The Goodies homepage would open.',
  search_button: 'search',
  search_input_label: 'Search Wantiss',
  search_unavailable: 'Search is not available yet.',
  featured_label: 'featured picks', featured_caption_1: 'from $9', featured_caption_2: 'from $15', featured_caption_3: 'from $6',
  flash_label: 'flash deals', flash_caption_1: 'up to $10 off', flash_caption_2: 'up to $20 off', flash_caption_3: 'up to $5 off',
  voucher_amount: '$7', voucher_text: 'grocery voucher',
  banner_caption_1: '$51.9 off', banner_caption_2: '$10.5 off', banner_caption_3: '$43.9 off',
  banner_image_1_asset_key: '', banner_image_2_asset_key: '', banner_image_3_asset_key: '',
  notice_1: 'new season styles, up to 20% off', notice_2: 'free shipping on orders over $50', notice_3: 'limited time: buy 1 get 1 half off',
  popup_enabled: 'true', popup_badge: 'promo',
  popup_message_1: 'spend $80, save $10 — claim now', popup_message_2: 'free delivery on your next order', popup_message_3: 'new members get 15% off today',
  nav_showcase: 'Showcase', nav_messages: 'Messages', nav_cart: 'Cart', nav_me: 'Me',
  logo_asset_key: '',
};

export const DEFAULT_HOME_COPY: HomeCopy = { ...base };
HOME_CATEGORIES.forEach((label) => {
  DEFAULT_HOME_COPY['cat_' + homeCategorySlug(label)] = label;
  DEFAULT_HOME_COPY['cat_' + homeCategorySlug(label) + '_asset_key'] = '';
  DEFAULT_HOME_COPY['cat_' + homeCategorySlug(label) + '_dark_asset_key'] = '';
});

export const DEFAULT_HOME_CONTENT: HomeContent = { copy: DEFAULT_HOME_COPY, images: {} };

/** Overlays a published payload on the defaults. Blank text and unknown keys are ignored. */
export function mergeHomeCopy(payload: unknown): HomeCopy {
  const copy: HomeCopy = { ...DEFAULT_HOME_COPY };
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return copy;
  const source = payload as Record<string, unknown>;
  Object.keys(DEFAULT_HOME_COPY).forEach((key) => {
    const value = source[key];
    if(key==='channel_order'){copy[key]=resolvedHomeChannelOrder(value);return;}
    if (typeof value !== 'string') return;
    const text = value.trim();
    if (key.endsWith('_market_ids')) { copy[key] = parseHomeMarketIds(text).join(','); return; }
    if (key.endsWith('_asset_key')) { copy[key] = text; return; }
    if (key === 'popup_enabled') { if (text === 'true' || text === 'false') copy[key] = text; return; }
    if (text) copy[key] = text;
  });
  return copy;
}

/** Maps each *_asset_key field to the signed URL of its published asset. Fields without a published asset keep the built-in image. */
export function resolveHomeImages(copy: HomeCopy, assets: { asset_key: string; url: string }[]): Record<string, string> {
  const images: Record<string, string> = {};
  Object.keys(copy).forEach((field) => {
    if (!field.endsWith('_asset_key') || !copy[field]) return;
    const asset = assets.find((item) => item.asset_key === copy[field]);
    if (asset?.url) images[field] = asset.url;
  });
  return images;
}

type PublishedRecord = { content_key: string; version: number; payload: Record<string, unknown> };

/** Picks the newest published "wantiss.home" record. `found` is false when none is published (defaults apply). */
export function buildHomeContent(records: PublishedRecord[], assets: { asset_key: string; url: string }[]): { content: HomeContent; found: boolean } {
  const latest = records.filter((item) => item.content_key === HOME_CONTENT_KEY).sort((a, b) => b.version - a.version)[0];
  if (!latest) return { content: DEFAULT_HOME_CONTENT, found: false };
  const copy = mergeHomeCopy(latest.payload);
  return { content: { copy, images: resolveHomeImages(copy, assets) }, found: true };
}

/** Public editorial placement targeting only. Never grants feature, listing, offer or checkout eligibility. */
export const HOME_MARKET_GROUPS = {
  teaser: ['featured_label','featured_caption_1','featured_caption_2','featured_caption_3','flash_label','flash_caption_1','flash_caption_2','flash_caption_3'],
  banner: ['voucher_amount','voucher_text','banner_caption_1','banner_caption_2','banner_caption_3','notice_1','notice_2','notice_3'],
  popup: ['popup_badge','popup_message_1','popup_message_2','popup_message_3'],
} as const;
export type HomeMarketGroup = keyof typeof HOME_MARKET_GROUPS;
const MARKET_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function parseHomeMarketIds(value: unknown): string[] {
  if (typeof value !== 'string' || !value.trim()) return [];
  const ids = value.split(',').map(id => id.trim().toLowerCase());
  return ids.length <= 250 && ids.every(id => MARKET_UUID.test(id)) && new Set(ids).size === ids.length ? ids : [];
}
export function homeMarketEligibility(payload: unknown, marketId?: string): Record<HomeMarketGroup, boolean> {
  const raw = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload as Record<string, unknown> : {};
  const eligible = (group: HomeMarketGroup) => !!marketId && MARKET_UUID.test(marketId) &&
    parseHomeMarketIds(raw[group + '_market_ids']).includes(marketId.toLowerCase()) &&
    HOME_MARKET_GROUPS[group].every(key => typeof raw[key] === 'string' && (raw[key] as string).trim().length > 0 &&
      (!(/_caption_|^notice_|^popup_message_|^voucher_amount$/.test(key)) || (raw[key] as string).trim() !== DEFAULT_HOME_COPY[key])) &&
    (group !== 'popup' || raw.popup_enabled === 'true');
  return { teaser: eligible('teaser'), banner: eligible('banner'), popup: eligible('popup') };
}
export function buildMarketHomeContent(records: PublishedRecord[], assets: { asset_key: string; url: string }[], marketId?: string): HomeContent {
  const latest = records.filter(item => item.content_key === HOME_CONTENT_KEY).sort((a,b) => b.version-a.version)[0];
  const {content} = buildHomeContent(records, assets);
  return { ...content, eligibility: homeMarketEligibility(latest?.payload, marketId) };
}
