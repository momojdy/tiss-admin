import {useStaffText} from './useStaffText';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View, Linking } from 'react-native';
import {useAdminKeyboardViewport} from '../ui/useAdminKeyboardViewport';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { Pill } from '../ui/Controls';
import { Txt } from '../ui/Txt';
import { AuthField, BigBadge, LinkText, NoticeBox, PasswordChecklist, PrimaryButton, SecondaryButton } from './AuthFields';
import { AppIcon } from '../ui/AppIcon';
import { emailOk, passwordError } from './authLogic';
import { supabase, consumeAuthLink as verifyAuthLink, getPendingAuthLink } from '../lib/supabase';
import { session, setServerGrants } from '../state/access';
import { bump } from '../state/db';
import { hydrateAdminState } from '../lib/hydrateAdminState';

const INVITATION_VERIFIED_MESSAGE = 'Invitation verified. Set a password to activate your staff access.';

type View_ = 'in' | 'forgot' | 'sent' | 'reset' | 'invite' | 'blocked' | 'create';
interface Props { notice?: string; noticeBad?: boolean; onDone: () => void }

export function AuthFlow({ notice, noticeBad, onDone }: Props) {
  const tr=useStaffText();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const {height:keyboardHeight,top:keyboardTop,keyboard} = useAdminKeyboardViewport();
  const [view, setView] = useState<View_>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [noticeText, setNoticeText] = useState(notice || '');
  const [bad, setBad] = useState(!!noticeBad);
  const [busy, setBusy] = useState(false);
  const requestLock = useRef(false);

  const message = (text: string, isBad = false) => { setNoticeText(text); setBad(isBad); };

  useEffect(() => {
    let active = true;
    const consumeAuthLink = async (rawUrl: string | null | undefined) => {
      if (!rawUrl || !active) return;
      try {
        const kind = await verifyAuthLink(rawUrl);
        if (!active || !kind) return;
        setView(kind === 'invite' ? 'invite' : 'reset');
        message(kind === 'invite' ? INVITATION_VERIFIED_MESSAGE : 'Choose a new password from your verified reset link.');
      } catch {
        if (active) message('This verification link is invalid or expired. Request a new email.', true);
      }
    };
    void getPendingAuthLink().then(kind => {
      if (!active || !kind) return;
      setView(kind === 'invite' ? 'invite' : 'reset');
      message(kind === 'invite' ? INVITATION_VERIFIED_MESSAGE : 'Choose a new password from your verified reset link.');
    }).catch(() => { if (active) message('This verification link is invalid or expired. Request a new email.', true); });
    void supabase.auth.getSession().then(async ({ data }) => {
      const user = data.session?.user;
      if (!active || !user?.email_confirmed_at) return;
      const { data: pendingInvite } = await supabase.from('wantiss_admin_staff')
        .select('invited_at,invitation_expires_at').eq('user_id', user.id).maybeSingle();
      if (active && pendingInvite?.invited_at && pendingInvite.invitation_expires_at && Date.parse(pendingInvite.invitation_expires_at) > Date.now()) {
        setView('invite');
        message(INVITATION_VERIFIED_MESSAGE);
      }
    });
    const linkSubscription = Linking.addEventListener('url', ({ url }) => { void consumeAuthLink(url); });
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') { setView('reset'); message('Choose a new password from your verified reset link.'); }
    });
    return () => { active = false; linkSubscription.remove(); listener.subscription.unsubscribe(); };
  }, []);
  const signIn = async () => {
    if (requestLock.current) return;
    const e = email.trim().toLowerCase();
    if (!emailOk(e) || !password) return message('Enter your work email and password.', true);
    requestLock.current = true;
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: e, password });
      if (error?.code === 'invalid_credentials') throw new Error('Email or password is incorrect.');
      if (error?.status === 429) throw new Error('Too many attempts. Please wait before signing in again.');
      if (error) throw new Error(error.message);
      if (!data.user || !data.session) throw new Error('Email or password is incorrect.');
      if (!data.user.email_confirmed_at) {
        await supabase.auth.signOut();
        throw new Error('Verify your work email using the confirmation link before signing in.');
      }
      const { data: staff, error: staffError } = await supabase
        .from('wantiss_admin_staff')
        .select('user_id,display_name,status,role,invitation_expires_at,invited_at')
        .eq('user_id', data.user.id)
        .maybeSingle();
      if (staffError) {
        await supabase.auth.signOut();
        throw new Error('Staff access could not be verified. Try again later.');
      }
      if (!staff) {
        await supabase.auth.signOut();
        setView('blocked');
        throw new Error('This account does not have staff access. Contact Wantiss administration.');
      }
      if (staff.status !== 'active' || (staff.invitation_expires_at && Date.parse(staff.invitation_expires_at) <= Date.now())) {
        await supabase.auth.signOut();
        setView('blocked');
        throw new Error(staff.status === 'suspended' ? 'Your staff access is suspended. Contact a Super Admin.' : staff.status === 'revoked' ? 'Your staff access has been revoked.' : 'This invitation expired. Ask a Super Admin to send a new invitation.');
      }
      if (staff.invited_at && staff.invitation_expires_at) {
        setView('invite');
        message(INVITATION_VERIFIED_MESSAGE);
        return;
      }
      const { data: grants, error: grantError } = await supabase.from('wantiss_admin_permission_grants').select('permission_key,access_level,expires_at,revoked_at').eq('staff_user_id', data.user.id);
      if (grantError) throw new Error('Staff permissions could not be verified. Try again later.');
      const { data: current } = await supabase.auth.getSession();
      if (current.session?.user.id !== data.user.id) throw new Error('Your session changed. Please sign in again.');
      session.who = staff.display_name;
      session.view = staff.display_name;
      session.last = Date.now();
      session.userId = data.user.id;
      session.email = data.user.email || e;
      session.avatarUrl = typeof data.user.user_metadata?.avatar_url === 'string' ? data.user.user_metadata.avatar_url : null;
      session.role = staff.role;
      session.status = staff.status;
      setServerGrants(grants || []);
      await hydrateAdminState();
      bump();
      onDone();
    } catch (err) {
      message(err instanceof Error ? err.message : 'Unable to sign in. Try again.', true);
    } finally { requestLock.current = false; setBusy(false); }
  };
  const sendReset = async () => {
    if (requestLock.current) return;
    const e = email.trim().toLowerCase();
    if (!emailOk(e)) return message('Enter a valid work email.', true);
    requestLock.current = true;
    setBusy(true);
    try {
      // Recovery uses the email OTP code so it works in Expo Go without app deep-link handling.
      const { error } = await supabase.auth.resetPasswordForEmail(e, { redirectTo: 'wantiss-admin://reset-password' });
      if (error) throw error;
      setView('sent');
      message('If this address belongs to a staff account, a password-reset email will arrive shortly.');
    } catch {
      message('We could not request a reset email. Please try again later.', true);
    } finally { requestLock.current = false; setBusy(false); }
  };
  const verifyResetCode = async () => {
    if (requestLock.current) return;
    const e = email.trim().toLowerCase();
    const token = resetCode.trim();
    if (!emailOk(e)) return message('Enter the email address that received the code.', true);
    if (!/^\d{6}$/.test(token)) return message('Enter the 6-digit code from your reset email.', true);
    requestLock.current = true;
    setBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({ email: e, token, type: 'recovery' });
      if (error) throw error;
      setView('reset');
      setPassword('');
      setConfirm('');
      message('Code verified. Choose a new password.');
    } catch {
      message('That code is invalid or expired. Request a new reset email and try again.', true);
    } finally { requestLock.current = false; setBusy(false); }
  };

  const savePassword = async () => {
    if (requestLock.current) return;
    const problem = passwordError(password, email);
    if (problem) return message(problem, true);
    if (password !== confirm) return message('Passwords do not match.', true);
    requestLock.current = true;
    setBusy(true);
    try {
      const acceptingInvite = view === 'invite';
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      if (acceptingInvite) {
        const { error: acceptError } = await supabase.rpc('wantiss_admin_accept_invitation');
        if (acceptError) throw acceptError;
        // The protected acceptance RPC, not editable user metadata, authorizes staff access.
      }
      setPassword(''); setConfirm(''); setView('in');
      await supabase.auth.signOut();
      message(acceptingInvite ? 'Invitation accepted. Sign in with your new password.' : 'Password updated. Sign in with your new password.');
    } catch {
      message('The reset link is invalid or expired. Request a new password-reset email.', true);
    } finally { requestLock.current = false; setBusy(false); }
  };

  return (
    <LinearGradient colors={[c.b1, c.b2, c.b3]} locations={[0, 0.45, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={keyboard?{position:'absolute',top:keyboardTop,left:0,right:0,height:keyboardHeight}:{flex:1}}>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingTop: 22 + insets.top, paddingBottom: 28 + insets.bottom, paddingHorizontal: 20 }}>
          <View style={{ width: '100%', maxWidth: 380, alignSelf: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 18 }}>
              <View style={{ width: 25, height: 25, borderRadius: 8, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' }}><Txt size={15.8} weight={500} color={c.on}>W</Txt></View>
              <Txt size={16.8} weight={500}>wantiss</Txt><Pill style={{ marginLeft: 6 }}>{tr("Staff")}</Pill>
            </View>
            {view === 'in' && <>
              <Txt size={22.1} lh={1.08} ls={-0.2}>{tr("Staff\nsign in")}</Txt>
              <Txt size={13} mut lh={1.45} style={{ marginTop: 6, marginBottom: 14 }}>{tr("Use your verified Wantiss work email.")}</Txt>
              {(noticeText || notice) ? <NoticeBox bad={bad}>{tr(noticeText || notice || '')}</NoticeBox> : null}
              <AuthField label={tr("Work email")} value={email} onChangeText={(value) => { setEmail(value); setPassword(''); }} error={undefined} placeholder="Wantiss.app@gmail.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} textContentType="username" autoComplete="email" />
              <AuthField label={tr("Password")} value={password} onChangeText={setPassword} error={undefined} password textContentType="password" autoComplete="password" onSubmitEditing={signIn} />
              <View style={{ alignItems: 'flex-end', marginBottom: 6 }}><LinkText label={tr("Forgot password?")} onPress={() => { setView('forgot'); message(''); }} /></View>
              <PrimaryButton label={tr("Sign in")} onPress={signIn} busy={busy} busyLabel={tr("Signing in…")} />
              <View style={{ marginTop: 14, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: c.bd, backgroundColor: c.card }}>
                <Txt size={13} style={{ textAlign: 'center', marginBottom: 8 }}>{tr("Don't have an account yet?")}</Txt>
                <SecondaryButton label={tr("Create your account")} onPress={() => { setView('create'); message(''); }} />
              </View>
            </>}
            {view === 'create' && <>
              <Txt size={22.1} lh={1.08}>{tr("Create your\nstaff account")}</Txt>
              <Txt size={13} mut lh={1.45} style={{ marginTop: 6, marginBottom: 14 }}>{tr("Staff accounts are invitation-only. Ask a Super Admin.")}</Txt>
              <NoticeBox>{tr("Use a verified Supabase invitation link to activate staff access.")}</NoticeBox>
              <PrimaryButton label={tr("Back to sign in")} onPress={() => { setView('in'); message(''); }} />
            </>}
            {view === 'forgot' && <>
              <Txt size={22.1} lh={1.08}>{tr("Reset your\npassword")}</Txt>

              <AuthField label={tr("Work email")} value={email} onChangeText={setEmail} error={undefined} keyboardType="email-address" autoCapitalize="none" />
              {noticeText ? <NoticeBox bad={bad}>{tr(noticeText)}</NoticeBox> : null}
              <PrimaryButton label={tr("Send reset email")} onPress={sendReset} busy={busy} busyLabel={tr("Sending…")} />
              <SecondaryButton label={tr("Back to sign in")} onPress={() => { setView('in'); message(''); }} />
            </>}
            {view === 'sent' && <>
              <BigBadge glyph={<AppIcon name="mail" size={22} />} />
              <Txt size={22.1} lh={1.08}>{tr("Check your\nemail")}</Txt>
              <Txt size={13} mut style={{ marginTop: 6, marginBottom: 14 }}>{tr("Enter the 6-digit code from your reset email.")}</Txt>
              <AuthField label={tr("Work email")} value={email} onChangeText={setEmail} error={undefined} keyboardType="email-address" autoCapitalize="none" />
              <AuthField label={tr("6-digit email code")} value={resetCode} onChangeText={setResetCode} error={undefined} keyboardType="number-pad" />
              {noticeText ? <NoticeBox bad={bad}>{tr(noticeText)}</NoticeBox> : null}
              <PrimaryButton label={tr("Verify code")} onPress={verifyResetCode} busy={busy} busyLabel={tr("Verifying…")} />
              <SecondaryButton label={tr("Send a new code")} onPress={sendReset} />
              <SecondaryButton label={tr("Back to sign in")} onPress={() => { setView('in'); message(''); }} />
            </>}
            {view === 'invite' && <>
              <Txt size={22.1} lh={1.08}>{tr("Accept your\ninvitation")}</Txt>
              {noticeText ? <NoticeBox bad={bad}>{tr(noticeText)}</NoticeBox> : null}
              <AuthField label={tr("New password")} value={password} onChangeText={setPassword} error={undefined} password textContentType="newPassword" />
              <PasswordChecklist value={password} />
              <AuthField label={tr("Confirm password")} value={confirm} onChangeText={setConfirm} error={undefined} password textContentType="newPassword" />
              <PrimaryButton label={tr("Accept invitation")} onPress={savePassword} busy={busy} busyLabel={tr("Activating…")} />
            </>}
            {view === 'reset' && <>
              <Txt size={22.1} lh={1.08}>{tr("Choose a new\npassword")}</Txt>
              {noticeText ? <NoticeBox bad={bad}>{tr(noticeText)}</NoticeBox> : null}
              <AuthField label={tr("New password")} value={password} onChangeText={setPassword} error={undefined} password textContentType="newPassword" />
              <PasswordChecklist value={password} />
              <AuthField label={tr("Confirm password")} value={confirm} onChangeText={setConfirm} error={undefined} password textContentType="newPassword" />
              <PrimaryButton label={tr("Save password")} onPress={savePassword} busy={busy} busyLabel={tr("Saving…")} />
            </>}
            {view === 'blocked' && <>
              <BigBadge glyph="!" tone="bad" />
              <Txt size={22.1} lh={1.08}>{tr("Staff access unavailable")}</Txt>
              <Txt size={13} mut style={{ marginTop: 6 }}>{tr("This account does not have active staff access. Contact Wantiss administration.")}</Txt>
              <SecondaryButton label={tr("Back to sign in")} onPress={() => setView('in')} />
            </>}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}
