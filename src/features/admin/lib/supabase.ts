import { createAuthLinkConsumer, type AuthLinkKind } from '../../../auth/authLinks';
import { createAuthFetch } from '../../../auth/authFetch';
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Linking } from 'react-native';
import { createClient } from '@supabase/supabase-js';

const backendEnvironment=process.env.EXPO_PUBLIC_WANTISS_ENVIRONMENT??'production';
if(backendEnvironment!=='production')throw new Error('Select a verified Wantiss environment.');
const expectedUrl = 'https://ycbirmgppwavorwudlrv.supabase.co';
const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || url !== expectedUrl) {
  throw new Error('Configure EXPO_PUBLIC_SUPABASE_URL with the verified Wantiss project URL.');
}
if (!key) {
  throw new Error('Configure EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY before running Wantiss Admin.');
}

export const supabase = createClient(url, key, {
  global: { fetch: createAuthFetch(fetch.bind(globalThis)) },
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

AppState.addEventListener('change', state => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

export const consumeAuthLink = createAuthLinkConsumer(supabase.auth);
const authLinkListeners = new Set<(kind: AuthLinkKind) => void>();
export const subscribeAuthLinks = (listener: (kind: AuthLinkKind) => void) => {
  authLinkListeners.add(listener);
  return () => { authLinkListeners.delete(listener); };
};
let latestAuthUrl: string | null = null;
export const initialAuthLink = Linking.getInitialURL().then(url => {
  latestAuthUrl = url ?? null;
  return url ? consumeAuthLink(url) : null;
});
export const getPendingAuthLink = async () => {
  await initialAuthLink.catch(() => null);
  return latestAuthUrl ? consumeAuthLink(latestAuthUrl) : null;
};
supabase.auth.onAuthStateChange(event => {
  if (event === 'SIGNED_OUT') latestAuthUrl = null;
});
// Consumers render a useful error; prevent an unhandled rejection during startup.
void initialAuthLink.catch(() => undefined);
Linking.addEventListener('url', ({ url }) => {
  latestAuthUrl = url ?? null;
  void consumeAuthLink(url).then(kind => {
    if (kind) authLinkListeners.forEach(listener => listener(kind));
  }).catch(() => undefined);
});
