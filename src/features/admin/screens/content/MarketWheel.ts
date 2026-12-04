/** Fixed-height wheel geometry shared by the native/web selector and its tests. */
export const MARKET_ROW_HEIGHT = 48;
export function marketWheelIndex(offset: number, count: number): number {
  if (!Number.isFinite(offset) || count <= 0) return -1;
  return Math.min(count - 1, Math.max(0, Math.round(offset / MARKET_ROW_HEIGHT)));
}
