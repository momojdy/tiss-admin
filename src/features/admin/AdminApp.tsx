import {useWantissLanguageBootstrap} from './lib/wantissLanguage';
import { useEffect, useRef, useState } from 'react';
import {traceFeature} from '../../lib/sentry';
import { ScrollView, type ScrollViewInstance, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {useAdminKeyboardViewport} from './ui/useAdminKeyboardViewport';
import { LinearGradient } from 'expo-linear-gradient';
import { useFonts, Outfit_300Light, Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold } from '@expo-google-fonts/outfit';
import { ThemeProvider, useTheme } from './theme/ThemeContext';
import { ToastProvider } from './ui/Toast';
import { OverlayProvider, useOverlay } from './ui/Overlay';
import { NavProvider, useNav, TAB_OF, firstAccessibleTab } from './shell/Nav';
import { Header } from './shell/Header';
import { Tabs } from './shell/Tabs';
import { ScreenHost } from './shell/ScreenHost';
import { AccountSheet } from './shell/AccountSheet';
import { NotificationsSheet } from './shell/NotificationsSheet';
import { FloatingDock } from './shell/FloatingDock';
import { SearchSheet } from './shell/SearchSheet';
import { AuthFlow } from './auth/AuthFlow';
import { clearAppSession, idleExpired, leaveApp, sessionStillValid, touch } from './auth/authLogic';
import { session, expireStaff, setServerGrants, secLv } from './state/access';
import { bump, useDb } from './state/db';
import { supabase, initialAuthLink, subscribeAuthLinks } from './lib/supabase';
import { hydrateAdminState } from './lib/hydrateAdminState';
import './overlays/ApplicationDrawers';
import './overlays/TransactionDrawers';
import './overlays/PeopleDrawers';
import './overlays/GrantDrawers';


function Frame() {
  const [dockExpanded, setDockExpanded] = useState(false);
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const {width:windowWidth,height:windowHeight,top:keyboardTop,keyboard} = useAdminKeyboardViewport();
  const frameWidth = Math.min(512, windowWidth);
  const frameHeight = Math.min(910, windowHeight);
  const frameRadius = windowWidth <= 520 ? 0 : 26;
  const { navKey, keepScroll, screen, go } = useNav();
  useEffect(() => traceFeature(screen.toLowerCase()), [screen]);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const resolvedAccessFor = useRef<string | null>(null);
  useEffect(() => { if (!keepScroll) scrollRef.current?.scrollTo({ y: 0, animated: false }); }, [navKey, keepScroll]);
  // Resolve the initial screen once per authenticated identity; preserve later navigation.
  useEffect(() => {
    if (!session.who) return;
    const identity = session.userId || session.who;
    if (resolvedAccessFor.current === identity) return;
    resolvedAccessFor.current = identity;
    const firstAllowed = firstAccessibleTab();
    if (firstAllowed && secLv(TAB_OF[screen]) === 0) go(firstAllowed);
  }, [session.who, session.userId, session.role, session.status, screen, go]);
  const { openDrawer } = useOverlay();
  return (
    <View style={{ flex: 1, backgroundColor: c.out, alignItems: 'center', justifyContent: keyboard?'flex-start':'center',paddingTop:keyboard?keyboardTop:0 }}>
      <LinearGradient
        colors={[c.b1, c.b2, c.b3]}
        start={{ x: 0, y: 1 }}
        end={{ x: 1, y: 0 }}
        style={{ width: frameWidth, height: frameHeight, borderRadius: frameRadius, overflow: 'hidden' }}
        onTouchStart={touch}
      >
        <ScrollView ref={scrollRef} automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 14 + insets.top, paddingBottom: (dockExpanded ? 360 : 90) + insets.bottom, paddingLeft: 18, paddingRight: 18 }}>
          <Header onBell={() => openDrawer((close) => <NotificationsSheet onClose={close} />)} onAccount={() => openDrawer((close) => <AccountSheet onClose={close} />)} onSearch={() => openDrawer((close) => <SearchSheet onClose={close} />)} />
          <Tabs />
          <ScreenHost />
        </ScrollView>
        <FloatingDock expanded={dockExpanded} onExpandedChange={setDockExpanded} />
      </LinearGradient>
    </View>
  );
}

function AuthGate() {
  useDb();
  const signedIn = !!session.who;
  useEffect(() => signedIn ? undefined : traceFeature('auth'), [signedIn]);
  const [notice, setNotice] = useState<string | undefined>();
  useEffect(() => {
    let mounted = true;
    let generation = 0;
    let recovery = false;
    const restore = async () => {
      if (session.who) return;
      const epoch = generation;
      const { data: verified, error: userError } = await supabase.auth.getUser();
      if (!mounted || epoch !== generation || recovery || userError || !verified.user) return;
      const data = { session: { user: verified.user } };
      const { data: staff, error } = await supabase.from('wantiss_admin_staff').select('user_id,display_name,status,role,invitation_expires_at,invited_at').eq('user_id', data.session.user.id).maybeSingle();
      if (!mounted || epoch !== generation || recovery) return;
      // A temporary database/network error is not proof that this user's access was revoked.
      // Keep the persisted Supabase session and let the next restore/validation attempt retry.
      if (error) {
        setNotice('Unable to verify your staff access right now. Please try again shortly.');
        return;
      }
      if (!staff || staff.status !== 'active' || (staff.invitation_expires_at && Date.parse(staff.invitation_expires_at) <= Date.now()) || !data.session.user.email_confirmed_at ) { await supabase.auth.signOut(); return; }
      if (staff.invited_at && staff.invitation_expires_at) return;
      const { data: grants, error: grantError } = await supabase.from('wantiss_admin_permission_grants').select('permission_key,access_level,expires_at,revoked_at').eq('staff_user_id', data.session.user.id);
      if (!mounted || epoch !== generation || recovery || grantError) return;
      session.who = staff.display_name; session.view = staff.display_name; session.last = Date.now(); session.userId = staff.user_id; session.email = data.session.user.email || null; session.avatarUrl = typeof data.session.user.user_metadata?.avatar_url === 'string' ? data.session.user.user_metadata.avatar_url : null; session.role = staff.role; session.status = staff.status;
      setServerGrants(grants || []);
      await hydrateAdminState();
      if (mounted && epoch === generation && !recovery) bump();
    };
    const stopAuthLinks = subscribeAuthLinks(() => { recovery = true; generation += 1; clearAppSession(); });
    void initialAuthLink.then(kind => {
      if (!mounted) return;
      if (kind) { recovery = true; clearAppSession(); return; }
      return restore();
    }).catch(() => { if (mounted) setNotice('This verification link is invalid or expired. Request a new email.'); });
    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      // Explicit sign-in is authorized by AuthFlow; never race a recovery or invite session.
      if (event === 'PASSWORD_RECOVERY') { recovery = true; generation += 1; clearAppSession(); }
      if (event === 'SIGNED_IN') generation += 1;
      if (event === 'SIGNED_OUT') { recovery = false; generation += 1; }
      if (event === 'SIGNED_OUT' && session.who) { clearAppSession(); setNotice('Your sign-in expired. Please sign in again.'); }
    });
    const t = setInterval(() => {
      if (!session.who) return;
      expireStaff();
      if (idleExpired()) { leaveApp(); setNotice('You were signed out after 12 hours of inactivity.'); }
      else if (!sessionStillValid()) { leaveApp(); setNotice('Your access changed. Please sign in again.'); }
      else {
        const epoch = generation;
        void (async () => {
          const identity = session.userId;
          const { data: auth, error: authError } = await supabase.auth.getUser();
          let authUser = auth.user;
          if (authError) {
            // A failed user lookup can be caused by a temporary network/refresh outage.
            // Attempt a refresh before treating the persisted session as invalid.
            const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
            if (!refreshError && refreshed.session) {
              // Continue with staff and grant verification using the refreshed identity.
              // A successful token refresh must not skip checks for revoked permissions.
              authUser = refreshed.session.user;
            } else {
              const reason = refreshError?.message || authError.message || '';
              const code = 'code' in (refreshError || {}) ? String((refreshError as { code?: string }).code || '') : '';
              const invalidSession = /invalid_refresh_token|refresh_token_not_found|refresh token (is )?(invalid|expired|not found)|session (not found|missing)|not authenticated/i.test(code + ' ' + reason)
                || (refreshError?.status === 400 && /refresh|token|session|expired|invalid/i.test(reason));
              if (invalidSession) {
                leaveApp();
                setNotice('Your sign-in expired. Please sign in again.');
              }
              // Network failures and other transient errors keep the current session;
              // the next scheduled check retries without redirecting to login.
              return;
            }
          }
          if (!mounted || epoch !== generation || identity !== session.userId) return;
          if (!authUser || !authUser.email_confirmed_at) {
            leaveApp();
            setNotice('Your sign-in expired. Please sign in again.');
            return;
          }
          const { data: staff, error } = await supabase.from('wantiss_admin_staff')
            .select('status,role,invitation_expires_at,invited_at')
            .eq('user_id', session.userId || '').maybeSingle();
          if (error || !mounted || epoch !== generation || identity !== session.userId) return;
          if (!staff || staff.status !== 'active' ||
              (staff.invitation_expires_at && Date.parse(staff.invitation_expires_at) <= Date.now()) ||
              (staff.invited_at && staff.invitation_expires_at)) {
            leaveApp(); setNotice('Your access changed. Please sign in again.'); return;
          }
          session.role = staff.role;
          session.status = staff.status;
          const { data: grants, error: grantError } = await supabase.from('wantiss_admin_permission_grants')
            .select('permission_key,access_level,expires_at,revoked_at').eq('staff_user_id', session.userId || '');
          if (!mounted || epoch !== generation || identity !== session.userId) return;
          if (!grantError) setServerGrants(grants || []);
          bump();
        })().catch(() => undefined);
      }
    }, 30000);
    return () => { mounted = false; generation += 1; stopAuthLinks(); clearInterval(t); authListener.subscription.unsubscribe(); };
  }, []);
  if (!session.who) return <AuthFlow notice={notice} noticeBad onDone={() => setNotice(undefined)} />;
  return <Frame />;
}

export function AdminApp() {
  useWantissLanguageBootstrap();
  const [loaded] = useFonts({ Outfit_300Light, Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold });
  if (!loaded) return <View style={{ flex: 1 }} />;
  return (
    <ThemeProvider><ToastProvider><NavProvider><OverlayProvider><AuthGate /></OverlayProvider></NavProvider></ToastProvider></ThemeProvider>
  );
}
