export const FEATURE_PALETTE_KEY = 'wantiss.feature-palettes';
export const FEATURE_PALETTE_LOCALE = 'en';

export const features = {
  general: 'Wantiss', marketplace: 'Marketplace', business: 'Business Space',
  wallet: 'Wallet', goodies: 'Goodies', stayz: 'Stayz', bidz: 'Bidz', glowz: 'Glowz',
  artslits: 'Arts & Lits', gatherz: 'Gatherz', prezo: 'Prezo', woulib: 'Woulib',
  flyz: 'Flyz', frenzies: 'Frenzies', konsoliss: 'Konsoliss', habita: 'Habita',
  services: 'Services', rideza: 'Rideza',
  streamz: 'Streamz', dealz: 'Dealz', globiz: 'Globiz', lutz: 'Lutz',
} as const;
export type Feature = keyof typeof features;
export type Mode = 'light' | 'dark';
export const colorFields = [
  'primary', 'secondary', 'accent', 'messageIndicator', 'notificationIndicator',
  'unreadMessageDot', 'unreadNotificationDot', 'menuBackground', 'menuIcon',
  'menuText', 'selectedIndicator', 'unselectedIndicator',
] as const;
export type ColorField = typeof colorFields[number];
export type Palette = Partial<Record<ColorField, string> & { menuOpacity: number }>;
export type FeaturePalettes = Partial<Record<Feature, Partial<Record<Mode, Palette>>>>;
export type PaletteDocument = { schema: 1; baseVersion: number; features: FeaturePalettes };
export type PublishedPalette = { version: number; payload: PaletteDocument };
export const DEFAULT_PALETTE: PublishedPalette = {version: 0, payload: {schema: 1, baseVersion: 0, features: {}}};

const own = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

export function featureOrigin(value: unknown): Feature | undefined {
  if (typeof value !== 'string') return undefined;
  const key = value.trim().toLowerCase().replace(/[\s_&-]+/g, '');
  if (key === 'pumpinggoodies') return 'goodies';
  if (key === 'friends' || key === 'group' || key === 'groups' || key === 'wantiss') return 'general';
  if (key === 'businessspace') return 'business';
  if (key === 'eventiss') return 'gatherz';
  if (key === 'arts' || key === 'artsandlits' || key === 'artslitts' || key === 'artsandlitts') return 'artslits';
  return own(features, key) ? key as Feature : undefined;
}

export function decodePalette(value: unknown): PaletteDocument | null {
  if (!object(value) || Object.keys(value).length !== 3 || value.schema !== 1 ||
      typeof value.baseVersion !== 'number' || !Number.isInteger(value.baseVersion) ||
      value.baseVersion < 0 || value.baseVersion > 2147483647 || !object(value.features)) return null;
  for (const [feature, modes] of Object.entries(value.features)) {
    if (!own(features, feature) || !object(modes)) return null;
    for (const [mode, fields] of Object.entries(modes)) {
      if ((mode !== 'light' && mode !== 'dark') || !object(fields)) return null;
      for (const [field, color] of Object.entries(fields)) {
        if (field === 'menuOpacity') {
          if (typeof color !== 'number' || !Number.isFinite(color) || color < 0 || color > 1) return null;
        } else if (!colorFields.includes(field as ColorField) || typeof color !== 'string' || color.length !== 7 || !/^#[0-9a-f]{6}$/i.test(color)) {
          return null;
        }
      }
    }
  }
  return value as PaletteDocument;
}

export function decodePublishedPalette(value: unknown): PublishedPalette | null {
  if (!object(value) || typeof value.version !== 'number' || !Number.isInteger(value.version) || value.version < 0 || value.version > 2147483647) return null;
  const payload = decodePalette(value.payload);
  if (!payload || (value.version === 0 ? payload.baseVersion !== 0 || Object.keys(payload.features).length !== 0 : payload.baseVersion >= value.version)) return null;
  return {version: value.version, payload};
}

export function featurePalette(document: PaletteDocument, feature: unknown, mode: Mode): Palette {
  const origin = featureOrigin(feature);
  return (origin && document.features[origin]?.[mode]) || {};
}

export const MIXED_QUICK_MENU_COLOR = '#BD279F';
export const originColors: Partial<Record<Feature, string>> = {
  goodies:'#FD802E', gatherz:'#A36BE8', flyz:'#4A67B0', wallet:'#81C56C',
  frenzies:'#B3DF4B', konsoliss:'#DDB52B', woulib:'#FEC509', stayz:'#579BC7', glowz:'#D49E2B',
};

export function indicator(palette: Palette, field: ColorField, fallback: string): string {
  const inherited = field === 'unselectedIndicator' ? palette.secondary
    : field === 'selectedIndicator' ? palette.accent ?? palette.primary
    : field === 'unreadMessageDot' ? palette.messageIndicator ?? palette.primary
    : field === 'unreadNotificationDot' ? palette.notificationIndicator ?? palette.primary
    : palette.primary;
  return palette[field] ?? inherited ?? fallback;
}

export function menuBackground(palette: Palette, fallback: string): string {
  if (palette.menuBackground === undefined && palette.menuOpacity === undefined) return fallback;
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([.\d]+))?\s*\)$/.exec(fallback);
  const hex = palette.menuBackground ?? (rgb ? '#' + rgb.slice(1, 4).map(n => Number(n).toString(16).padStart(2, '0')).join('') : fallback);
  const opacity = palette.menuOpacity ?? (rgb && rgb[4] ? Number(rgb[4]) : 1);
  return opacity === 1 ? hex : 'rgba(' + [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',') + ',' + opacity + ')';
}

function luminance(color: string) {
  const [r, g, b] = [1, 3, 5].map(index => {
    const channel = parseInt(color.slice(index, index + 2), 16) / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b;
}

export function contrastInk(background: string): '#FFFFFF' | '#000000' {
  return luminance(background) > .179 ? '#000000' : '#FFFFFF';
}

export function contrastRatio(first: string, second: string) {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}

export function compositeHex(foreground: string, background: string, opacity: number) {
  return '#' + [1,3,5].map(index => {
    const front = parseInt(foreground.slice(index,index+2),16);
    const back = parseInt(background.slice(index,index+2),16);
    return Math.round(front*opacity + back*(1-opacity)).toString(16).padStart(2,'0');
  }).join('');
}

export const additionalOriginColors: Partial<Record<Feature, string>> = {
  bidz:'#005C57', artslits:'#00635E', rideza:'#E34238', prezo:'#C8101E',
  habita:'#3B2F2F', services:'#7046C7',
  streamz:'#D54F65', dealz:'#168C9A', globiz:'#3A77B8', lutz:'#7B62D6',
};

export function originIndicator(document: PaletteDocument, origin: unknown, mode: Mode, field: ColorField, fallback: string) {
  return indicator(featurePalette(document, origin, mode), field, fallback);
}

export function aggregateIndicator(document: PaletteDocument, origins: readonly (Feature | undefined)[], mode: Mode, field: ColorField, fallback = MIXED_QUICK_MENU_COLOR) {
  const unique = [...new Set(origins)];
  const origin = unique.length === 1 ? unique[0] : undefined;
  return origin ? originIndicator(document, origin, mode, field, originColors[origin] ?? additionalOriginColors[origin] ?? fallback) : fallback;
}
