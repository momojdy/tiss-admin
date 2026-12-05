/** Phase 4.1: compatibility entry only; no discovery, market or release authority. */
export type GoodiesShortcutOutcome = 'allowed' | 'restricted' | 'error';
export type GoodiesShortcutState = 'idle' | 'loading' | 'unavailable' | GoodiesShortcutOutcome;
export function decodeGoodiesShortcutAccess(data: unknown, error: unknown): GoodiesShortcutOutcome {
  if (error || !Array.isArray(data) || data.length !== 1) return 'error';
  const row = data[0];
  if (!row || typeof row !== 'object' || Array.isArray(row)) return 'error';
  if (row.status === 'active') return 'allowed';
  if (row.status === 'suspended' || row.status === 'banned') return 'restricted';
  return 'error';
}
export type GoodiesShortcutSession = { userId: string; token: string };
type AccessReply = { data: unknown; error: unknown };
export async function checkGoodiesShortcut(owner: string, readSession: () => Promise<GoodiesShortcutSession | null>, readAccess: (signal: AbortSignal) => Promise<AccessReply>, signal: AbortSignal): Promise<GoodiesShortcutOutcome> {
  try {
    if (!owner || signal.aborted) return 'error';
    const before = await readSession();
    if (signal.aborted || !before || before.userId !== owner || !before.token) return 'error';
    const reply = await readAccess(signal);
    if (signal.aborted) return 'error';
    const after = await readSession();
    if (signal.aborted || !after || after.userId !== owner || after.token !== before.token) return 'error';
    return decodeGoodiesShortcutAccess(reply.data, reply.error);
  } catch { return 'error'; }
}
