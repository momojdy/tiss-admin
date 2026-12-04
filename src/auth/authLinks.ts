import type { SupabaseClient } from '@supabase/supabase-js';

export type AuthLinkKind = 'recovery' | 'invite';
/** A route name alone must never authorize a password change. */
export function createAuthLinkConsumer(auth: SupabaseClient['auth']) {
  let lastUrl: string | null = null;
  let verifiedUserId: string | null = null;
  let lastResult: Promise<AuthLinkKind | null> | null = null;
  return (rawUrl: string): Promise<AuthLinkKind | null> => {
    if (rawUrl === lastUrl && lastResult) return lastResult.then(async kind => {
      if (!kind) return null;
      const { data, error } = await auth.getSession();
      if (error || !verifiedUserId || data.session?.user.id !== verifiedUserId) throw new Error('This verification link is invalid or expired. Request a new email.');
      return kind;
    });
    const consume = async (): Promise<AuthLinkKind | null> => {
      const url = new URL(rawUrl);
      const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
      const value = (key: string) => url.searchParams.get(key) || hash.get(key);
      const route = `${url.hostname}/${url.pathname}`.split('/').filter(Boolean);
      const type = value('type');
      const kind = type === 'recovery' || route.includes('reset-password') ? 'recovery'
        : type === 'invite' || route.includes('accept-invite') ? 'invite' : null;
      if (!kind) return null;
      if (value('error') || value('error_code')) throw new Error('This verification link is invalid or expired. Request a new email.');
      const tokenHash = value('token_hash');
      const code = value('code');
      const access = value('access_token');
      const refresh = value('refresh_token');
      const result = tokenHash ? await auth.verifyOtp({ token_hash: tokenHash, type: kind })
        : code ? await auth.exchangeCodeForSession(code)
        : access && refresh ? await auth.setSession({ access_token: access, refresh_token: refresh }) : null;
      if (!result || result.error || !result.data.session) throw new Error('This verification link is invalid or expired. Request a new email.');
      verifiedUserId = result.data.session.user.id;
      return kind;
    };
    lastUrl = rawUrl;
    lastResult = consume();
    return lastResult;
  };
}
