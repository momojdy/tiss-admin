// The app root already reserves the Android system navigation inset.
export const BOTTOM_NAV_HEIGHT = 65;
export const BOTTOM_NAV_GAP = 18;
export const BOTTOM_NAV_GUTTER = 14;
export const BOTTOM_NAV_OPACITY = 0.88;
export const BOTTOM_NAV_CLEARANCE = BOTTOM_NAV_HEIGHT + BOTTOM_NAV_GAP;

export const bottomNavFrame = {height: BOTTOM_NAV_HEIGHT, borderRadius: 18};
export const bottomNavAnchor = {
  position: 'absolute' as const,
  left: BOTTOM_NAV_GUTTER,
  right: BOTTOM_NAV_GUTTER,
  bottom: BOTTOM_NAV_GAP,
};
export const bottomNavFullWidthAnchor = {...bottomNavAnchor, left: 0, right: 0};
export const bottomNavPadding = {paddingHorizontal: BOTTOM_NAV_GUTTER};
export const bottomNavFooter = {...bottomNavPadding, paddingBottom: BOTTOM_NAV_GAP};

export function bottomNavBackground(hex = '#FFFFFF') {
  const rgb = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(rgb >> 16) & 255},${(rgb >> 8) & 255},${rgb & 255},${BOTTOM_NAV_OPACITY})`;
}
