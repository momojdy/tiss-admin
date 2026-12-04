/** Device-side UX limits only. Supabase Auth enforces the authoritative server limits. */
export function createAuthFetch(baseFetch: typeof fetch, now = Date.now, timeoutMs = 15000): typeof fetch {
  const attempts = new Map<string, number[]>();
  const blockedUntil = new Map<string, number>();
  let pending = false;
  return async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const endpoint = url.pathname.split('/auth/v1/')[1];
    const action = endpoint === 'token' && url.searchParams.get('grant_type') === 'password' ? 'login'
      : endpoint === 'signup' ? 'signup' : endpoint === 'recover' ? 'recovery' : endpoint === 'verify' ? 'verify' : null;
    if (!endpoint) return baseFetch(input, init);
    if (action) {
      const time = now();
      if (pending) throw new Error('An authentication request is already in progress. Please wait.');
      const recent = (attempts.get(action) || []).filter(at => at > time - 60000);
      const limit = action === 'signup' || action === 'recovery' ? 1 : 5;
      const until = Math.max(blockedUntil.get(action) || 0, recent.length >= limit ? recent[0] + 60000 : 0);
      if (until > time) throw new Error(`Too many attempts. Please wait ${Math.ceil((until - time) / 1000)} seconds and try again.`);
      attempts.set(action, [...recent, time]);
      pending = true;
    }
    const controller = new AbortController();
    const signal = init?.signal || (typeof input === 'object' && 'signal' in input ? input.signal : null);
    const abort = () => controller.abort();
    if (signal?.aborted) controller.abort();
    signal?.addEventListener('abort', abort);
    const timer = setTimeout(abort, timeoutMs);
    try {
      const response = await baseFetch(input, { ...init, signal: controller.signal });
      if (action && response.status === 429) {
        const retry = response.headers.get('Retry-After');
        const seconds = retry && /^\d+$/.test(retry) ? Number(retry) : 0;
        const retryAt = seconds ? now() + seconds * 1000 : Date.parse(retry || '');
        blockedUntil.set(action, Math.max(now() + 60000, Number.isFinite(retryAt) ? retryAt : 0));
      }
      return response;
    } catch (error) {
      if (controller.signal.aborted) throw new Error('Authentication request interrupted or timed out. Check your connection and try again.');
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (action) pending = false;
    }
  };
}
