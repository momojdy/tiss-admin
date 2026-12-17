import {permissionKey} from '../state/permissionKeys';
import { useEffect, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { adminSnapshotStatus, bump, db, mny, TODAY, useDb } from '../state/db';
import { acs, can, effOf, expireStaff, hasServerPermission, LN, needs, nm, RIGHTS, session, staffForRoute } from '../state/access';
import { liveGrantsFor } from '../state/grants';
import { REQ, useGuard } from '../state/requirements';
import {
  ACC_TONE, accById, accStatus, accStatusLabel, createRole, expireAccounts, inviteCode, inviteEmail, markAppeal,
  openItems, RESTRICT_REASONS, saveRoleTemplate, scopeTxt, STAFF_TONE, svcNames, upholdBan,
} from '../state/people';
import { Section } from '../ui/Card';
import { OutlineBtn, Pill, StatusPill } from '../ui/Controls';
import { Field, useForm } from '../ui/FormSheet';
import { KeyValue, ListRows } from '../ui/Lists';
import { DialogCard, DrawerBody, useOverlay } from '../ui/Overlay';
import { useToast } from '../ui/Toast';
import { Txt } from '../ui/Txt';
import { AppIcon } from '../ui/AppIcon';
import { useTheme } from '../theme/ThemeContext';
import { useNav } from '../shell/Nav';
import { inviteStaff as inviteStaffBackend, setStaffStatus as setStaffStatusBackend, grantStaffPermission as grantStaffPermissionBackend, revokeStaffPermission as revokeStaffPermissionBackend, listPermissionGrants, applyAccountRestriction as applyAccountRestrictionBackend, liftAccountRestriction as liftAccountRestrictionBackend, updateAccountRestriction as updateAccountRestrictionBackend } from '../lib/adminBackend';
import { hydrateAdminState } from '../lib/hydrateAdminState';
import { StaffGrants } from './GrantDrawers';
import { AdminSnapshotBoundary } from '../ui/AdminSnapshotBoundary';
import { drawers, useReopen } from './registry';
import {useWalletRestrictionScope} from './useWalletRestrictionScope';
import type { Restriction, StaffMember } from '../data/types';

const secTone = (lv: number) => (lv === 0 ? 'grey' : lv === 1 ? '#d6e6d9' : 'gr');
const Muted = ({ children }: { children: string }) => <Txt size={10.1} mut style={{ marginTop: 6 }}>{children}</Txt>;

/** Closes every overlay, refreshes the screens, then opens a drawer again (the HTML's `reopen`). */

export function StaffDrawer({ id, close }: { id: string; close: () => void }) {
  useDb();
  expireStaff();
  const s = staffForRoute(id);
  const form = useForm();
  const guard = useGuard();
  const toast = useToast();
  const reopen = useReopen();
  const { openDialog } = useOverlay();
  const { c } = useTheme();
  if (!s) return <DrawerBody title="Staff access" onClose={close}><Muted>Staff record unavailable.</Muted></DrawerBody>;
  nm(s);
  const e = acs(s), mp = can(...REQ.permissions), isSelf = s.userId ? s.userId === session.userId : s.n === session.view;
  // what role + personal overrides give, so we can tell which access only comes from an approved grant
  const base = effOf(s.role, s.ov, s.st), liveG = liveGrantsFor(s.n);

  const edit = () => openDialog((done) => <EditAccessSheet staff={s} onClose={done} onSaved={() => { reopen('staff', id); toast('Access updated. It applies immediately, including to active sessions.'); }} />);
  const suspend = () => form({ title: 'Suspend access · ' + s.n, sub: 'Their role and permissions are kept; active sessions end now.',
    fields: [{ id: 'r', label: 'Reason', type: 'select', options: ['Security concern', 'Under investigation', 'Leave of absence', 'Other'], required: true }, { id: 'nt', label: 'Internal note', type: 'textarea' }, { id: 'en', label: 'Restore automatically on (optional, YYYY-MM-DD)', type: 'date' }],
    buttons: [{ label: 'Suspend access', key: 's', primary: true }],
    onSubmit: async (_k, v) => { if (!s.userId) return 'This staff record is not linked to a Wantiss account.'; await setStaffStatusBackend(s.userId, 'suspended', [String(v.r), String(v.nt)].filter(Boolean).join(': ')); await hydrateAdminState(); reopen('staff', id); toast('Access suspended. Active sessions ended.'); } });
  const restore = () => form({ title: 'Restore access · ' + s.n, sub: 'Their previous role and permissions return.',
    fields: [{ id: 'nt', label: 'Reason', type: 'textarea', required: true }], buttons: [{ label: 'Restore access', key: 's', primary: true }],
    onSubmit: async (_k, v) => { if (!s.userId) return 'This staff record is not linked to a Wantiss account.'; await setStaffStatusBackend(s.userId, 'active', String(v.nt)); await hydrateAdminState(); reopen('staff', id); toast('Access restored'); } });
  const revoke = () => form({ title: 'Revoke all access · ' + s.n,
    sub: 'Removes the role and all grants, ends active sessions, and unassigns open applications. Customer records and audit history remain.',
    fields: [{ id: 'r', label: 'Reason', type: 'select', options: ['Left the company', 'Security breach', 'Role ended', 'Other'], required: true }, { id: 'nt', label: 'Internal note', type: 'textarea', required: true }, { id: 'cf', label: 'Type REVOKE to confirm', type: 'text', required: true }],
    buttons: [{ label: 'Revoke all access', key: 's', primary: true }],
    onSubmit: async (_k, v) => { if (String(v.cf) !== 'REVOKE') return 'Type REVOKE to confirm.'; if (!s.userId) return 'This staff record is not linked to a Wantiss account.'; await setStaffStatusBackend(s.userId, 'revoked', [String(v.r), String(v.nt)].join(': ')); await hydrateAdminState(); reopen('staff', id); toast('All staff access revoked. Records kept.'); } });
  const reinstate = () => form({ title: 'Reinstate · ' + s.n, sub: 'Starts with the role template only; old individual grants do not return.',
    fields: [{ id: 'ro', label: 'Role template', type: 'select', options: Object.keys(db.ROLES), required: true }, { id: 'nt', label: 'Reason', type: 'textarea', required: true }],
    buttons: [{ label: 'Reinstate staff', key: 's', primary: true }],
    onSubmit: async (_k, v) => { if (!s.userId) return 'This staff record is not linked to a Wantiss account.'; await setStaffStatusBackend(s.userId, 'active', String(v.nt) + ' · role remains server-assigned'); await hydrateAdminState(); reopen('staff', id); toast('Staff access restored.'); } });
  const resend = () => toast('Ask a Super Admin to resend the invitation after verifying the email address.');
  const cancel = () => form({ title: 'Cancel invitation', sub: s.n + ' will no longer be able to join.', fields: [], buttons: [{ label: 'Cancel invitation', key: 's', primary: true }],
    onSubmit: async () => { if (!s.userId) return 'This invitation is not linked to a Wantiss account.'; await setStaffStatusBackend(s.userId, 'revoked', 'Invitation cancelled by Super Admin'); await hydrateAdminState(); reopen('staff', id); toast('Invitation cancelled'); } });

  const P = REQ.permissions;
  let actions: React.ReactNode = null;
  if (mp && !isSelf) {
    actions = s.st === 'Active' ? (<><OutlineBtn primary onPress={guard(P, edit)}>Edit access</OutlineBtn><OutlineBtn onPress={guard(P, suspend)}>Suspend access</OutlineBtn><OutlineBtn onPress={guard(P, revoke)}>Revoke all access</OutlineBtn></>)
      : s.st === 'Suspended' ? (<><OutlineBtn primary onPress={guard(P, restore)}>Restore access</OutlineBtn><OutlineBtn onPress={guard(P, revoke)}>Revoke all access</OutlineBtn></>)
      : s.st === 'Revoked' ? <OutlineBtn primary onPress={guard(P, reinstate)}>Reinstate staff</OutlineBtn>
      : s.st === 'Invited' ? (<><OutlineBtn onPress={guard(P, resend)}>Resend invitation</OutlineBtn><OutlineBtn onPress={guard(P, cancel)}>Cancel invitation</OutlineBtn></>) : null;
  }
  const foot = !mp ? 'Changing access needs the “Manage permissions” right.' : isSelf ? 'You cannot change your own access. Ask another Super Admin.' : '';

  const rows: [string, React.ReactNode][] = [
    ['Role template', s.role], ['Service scope', s.scope.length ? s.scope.join(', ') : 'All services'], ['Temporary grants', s.until ? 'Until ' + s.until : 'None'], ['Approved grants', liveG.length ? liveG.length + ' running' : 'None running'],
    ['Sign-in', 'Same Wantiss login · MFA required'],
    ...((s.st === 'Invited' && mp ? [['Invited email', inviteEmail(s.n) ?? '—'], ['Invitation code', inviteCode(s.n) ?? '—']] : []) as [string, string][]),
    ['Last active', s.last], ['Open items', String(s.st === 'Active' ? openItems(s.n) : 0)],
  ];

  return (
    <DrawerBody title={s.n} onClose={close} actions={actions}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 4, marginBottom: 8 }}>
        <StatusPill label={s.st} tone={STAFF_TONE[s.st]} /><Txt size={10.6} mut>{s.role + (isSelf ? ' · you' : '')}</Txt>
      </View>
      <KeyValue rows={rows} />
      <Section title="Effective access">
        <ListRows rows={db.SEC.map((x, i) => ({ key: x, main: <Txt size={10.1}>{x}{s.ov.sec[i] !== undefined && s.st === 'Active' ? <Txt size={9.5} color={c.or}>{'  custom'}</Txt> : null}{s.st === 'Active' && e.lv[i] > base.lv[i] ? <Txt size={9.5} color={c.or}>{'  from grant'}</Txt> : null}</Txt>, right: <StatusPill label={LN[e.lv[i]]} tone={secTone(e.lv[i])} small /> }))} />
      </Section>
      <Section title="Special rights">
        <ListRows rows={RIGHTS.map((r) => {
          const on = e.rights.includes(r), src = on && !base.rights.includes(r) && s.st === 'Active' && liveG.some((g) => g.kind === 'right' && g.right === r) ? 'from grant' : s.ov.rights[r] === 1 ? 'granted' : s.ov.rights[r] === -1 ? 'removed' : 'role';
          return { key: r, main: r, right: <Txt size={10.1}>{on ? 'On' : 'Off'}<Txt size={9.5} mut>{s.st === 'Active' ? '  ' + src : ''}</Txt></Txt> };
        })} />
      </Section>
      <Section title="Approved grants (requested, time-boxed)">
        <StaffGrants who={s.n} />
      </Section>
      <Section title="Access history (append only)">
        <ListRows empty="No changes yet." rows={s.hist.slice().reverse().map((h, i) => ({ key: String(i), main: h.action, sub: h.txt + ' · ' + h.by + (h.note ? ' · ' + h.note : ''), right: h.when }))} />
      </Section>
      {foot ? <Muted>{foot}</Muted> : null}
    </DrawerBody>
  );
}


function EditAccessSheet({ staff, onClose, onSaved }: { staff: StaffMember; onClose: () => void; onSaved: () => void }) {
  const { c } = useTheme();
  const [grants, setGrants] = useState<Awaited<ReturnType<typeof listPermissionGrants>>>([]);
  const [permission, setPermission] = useState(db.SEC[1] || 'operations');
  const [level, setLevel] = useState('view');
  const [until, setUntil] = useState('');
  const [why, setWhy] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const permissionOptions = [...new Set([...db.SEC, ...RIGHTS])];

  const refresh = async () => {
    if (!staff?.userId) return;
    try { setGrants(await listPermissionGrants(staff.userId)); }
    catch (e) { setError('Could not load grants.'); }
  };
  useEffect(() => { void refresh(); }, [staff?.userId]);

  const save = async () => {
    if (!staff?.userId) return setError('This staff record is not linked to a Wantiss account.');
    if (why.trim().length < 3) return setError('Enter a reason for this grant.');
    let expiresAt:string|null=null;
    if(until.trim()){
      const dateText=until.trim(),date=new Date(dateText+'T23:59:59');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(until.trim())||!Number.isFinite(date.getTime())||date.getFullYear()!==Number(dateText.slice(0,4))||date.getMonth()+1!==Number(dateText.slice(5,7))||date.getDate()!==Number(dateText.slice(8,10)))return setError('Enter a valid expiration date (YYYY-MM-DD).');
      expiresAt=date.toISOString();
    }
    setBusy(true); setError('');
    try {
      await grantStaffPermissionBackend({
        userId: staff.userId, permissionKey: permissionKey(permission),
        level: level as 'view' | 'edit' | 'manage', reason: why.trim(),
        expiresAt,
      });
      setWhy(''); setUntil('');
      await refresh();
      onSaved();
    } catch (e) {
      setError('Could not grant access.');
    } finally { setBusy(false); }
  };

  const revoke = async (grantId: string) => {
    setBusy(true); setError('');
    try {
      await revokeStaffPermissionBackend(grantId, 'Revoked by Super Admin from staff access editor');
      await refresh();
      onSaved();
    } catch (e) { setError('Could not revoke access.'); }
    finally { setBusy(false); }
  };

  return (
    <DialogCard title={'Individual access · ' + staff.n} onClose={onClose} maxHeight="94%">
      <Txt size={12} mut lh={1.4}>Expired or revoked grants no longer allow access.</Txt>
      <Field spec={{ id: 'permission', label: 'Feature or permission', type: 'select', options: permissionOptions }} value={permission} onChange={(v) => setPermission(String(v))} />
      <Field spec={{ id: 'level', label: 'Access level', type: 'select', options: ['view', 'edit', 'manage'] }} value={level} onChange={(v) => setLevel(String(v))} />
      <Field spec={{ id: 'until', label: 'Expires on (optional, YYYY-MM-DD)', type: 'date' }} value={until} onChange={(v) => setUntil(String(v))} />
      <Field spec={{ id: 'why', label: 'Reason', type: 'textarea', required: true }} value={why} onChange={(v) => { setWhy(String(v)); setError(''); }} />
      {error ? <Txt size={12} color={c.or} style={{ marginVertical: 8 }}>{error}</Txt> : null}
      <OutlineBtn primary onPress={() => { void save(); }}>Grant access</OutlineBtn>
      <Txt size={13} weight={500} style={{ marginTop: 16, marginBottom: 6 }}>Existing grants</Txt>
      <ListRows empty="No individual grants." rows={grants.map(g => ({
        key: g.id,
        main: g.permission_key + ' · ' + g.access_level,
        sub: (g.revoked_at ? 'Revoked' : g.expires_at && Date.parse(g.expires_at) <= Date.now() ? 'Expired' : 'Active') + (g.expires_at ? ' · until ' + new Date(g.expires_at).toLocaleDateString() : ' · no expiry') + ' · ' + g.reason,
        right: !g.revoked_at && (!g.expires_at || Date.parse(g.expires_at) > Date.now()) ? <OutlineBtn onPress={() => { void revoke(g.id); }} disabled={busy}>Revoke</OutlineBtn> : null,
      }))} />
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <OutlineBtn onPress={onClose}>Close</OutlineBtn>
      </View>
    </DialogCard>
  );
}

export function useInvite() {
  const form = useForm();
  const toast = useToast();
  const { closeAll } = useOverlay();
  return () => form({
    title: 'Invite staff',
    sub: 'Invited staff receive only the access granted to their account.',
    fields: [
      { id: 'n', label: 'Name', type: 'text', required: true },
      { id: 'e', label: 'Work email', type: 'email', required: true },
      { id: 'r', label: 'Reason for access', type: 'textarea', required: true },
    ],
    buttons: [{ label: 'Send invitation', key: 's', primary: true }],
    onSubmit: async (_k, v) => {
      if (session.role !== 'super_admin' && !can(needs('staff.manage'))) return 'This requires staff management permission.';
      await inviteStaffBackend(String(v.e), String(v.n), String(v.r));
      await hydrateAdminState();
      closeAll();
      toast('Invitation email sent to ' + String(v.e).trim().toLowerCase());
    },
  });
}

export function useRoleEditor() {
  const form = useForm();
  const toast = useToast();
  const { closeAll } = useOverlay();
  return (role: string) => {
    const p = db.ROLES[role], rg = db.RR[role] || [];
    form({ title: 'Role template · ' + role, sub: role === 'Super Admin' ? 'Super Admin always keeps full access.' : 'Applies immediately to everyone with this role who has no personal override.',
      fields: [...db.SEC.map((s, i) => ({ id: 'p' + i, label: s, type: 'select' as const, options: db.LV, value: db.LV[p[i]] })), ...RIGHTS.map((x, i) => ({ id: 'x' + i, label: x, type: 'check' as const, value: rg.includes(x) }))],
      buttons: [{ label: 'Save template', key: 's', primary: true }],
      onSubmit: (_k, _v) => {
        if (!can(needs('Manage permissions'))) return 'This needs the “Manage permissions” right.';
        return 'Role-template publishing is not connected to server-authorized permissions. No changes were made.';
      } });
  };
}

export function useNewRole() {
  const form = useForm();
  const toast = useToast();
  const { closeAll } = useOverlay();
  return () => form({ title: 'New role template',
    fields: [{ id: 'n', label: 'Role name', type: 'text', required: true }, { id: 'b', label: 'Start from', type: 'select', options: Object.keys(db.ROLES), required: true }],
    buttons: [{ label: 'Create', key: 's', primary: true }],
    onSubmit: (_k, _v) => {
      if (!can(needs('Manage permissions'))) return 'This needs the “Manage permissions” right.';
      return 'Role creation is unavailable until it can be persisted with server-enforced permissions. No role was created.';
    } });
}

export function AccountDrawer({ id, close, customerDirectory = false }: { id: string; close: () => void; customerDirectory?: boolean }) {
  useDb();
  expireAccounts();
  const a = accById(id);
  const form = useForm();
  const toast = useToast();
  const nav = useNav();
  const reopen = useReopen();
  const { closeAll } = useOverlay();
  const { c } = useTheme();
  const walletControls = useWalletRestrictionScope(id);
  if (adminSnapshotStatus.restrictions === 'loading' || adminSnapshotStatus.restrictions === 'error') return <DrawerBody title="Account restrictions" onClose={close}><AdminSnapshotBoundary domain="restrictions" /></DrawerBody>;
  if (!a) return null;
  const s = accStatus(a);
  const canSusp = can(...REQ.pause), canBan = can(...REQ.ban);
  const walletRestrictions = a.r.filter(r => r.scope === 'Wallet' || r.scope === 'all');
  const walletBlocked = walletRestrictions.some(r => r.kind === 'Ban');
  const walletOnHold = walletRestrictions.some(r => r.kind === 'Suspension');
  const pend = db.PAYO.filter((p) => p[1] === a.n).reduce((n, p) => n + p[2], 0);
  const tx = db.INV.filter((x) => x.u === a.n);
  const done = (msg: string) => { reopen(customerDirectory ? 'cust' : 'acc', id); toast(msg); };

  const restrict = (kind: 'Suspension' | 'Ban', only: boolean) => {
    const ban = kind === 'Ban';
    const serviceScopes = (a.svc.length ? a.svc : svcNames()).filter(scope => scope.toLowerCase() !== 'wallet');
    const scopes = only ? serviceScopes : ['Entire Wantiss account', ...serviceScopes];
    if (scopes.length === 0) { toast('This account has no other service to restrict.'); return; }
    form({
      title: ban ? 'Ban ' + a.n : (only ? 'Restrict one service · ' : 'Pause ') + a.n,
      sub: ban ? 'Severe action: removes access for the selected scope; orders, history and wallet balance remain, and the action is audited.'
        : 'A pause is temporary. Your Wantiss account has been paused. Reason: the reason you choose.',
      fields: [
        { id: 'rs', label: 'Reason', type: 'select', options: RESTRICT_REASONS, required: true },
        { id: 'nt', label: ban ? 'Evidence and internal notes' : 'Internal notes (not shown to the account holder)', type: 'textarea', required: ban },
        { id: 'sc', label: 'Scope', type: 'select', options: scopes, required: true, value: scopes[0] },
        { id: 'st', label: 'Start date (YYYY-MM-DD)', type: 'date', required: true, value: TODAY },
        ...(ban ? [] : [{ id: 'en', label: 'End date (leave empty to keep it until lifted)', type: 'date' as const }]),
        { id: 'nf', label: 'Notify the account holder', type: 'check', value: true },
        ...(ban ? [{ id: 'cf', label: 'Type BAN to confirm', type: 'text' as const, required: true }] : []),
      ],
      buttons: [{ label: ban ? 'Ban account' : 'Apply', key: 's', primary: true }],
      onSubmit: async (_k, v) => {
        if (!(ban ? canBan : canSusp)) return 'You do not have permission for this action.';
        if (ban && String(v.cf ?? '') !== 'BAN') return 'Type BAN in capitals to confirm.';
        if (!a.id) return 'This record is not linked to a Wantiss account.';
        const start = String(v.st || '');
        const end = String(v.en ?? '');
        if (!start || (!ban && end && end < start)) return 'The restriction dates are invalid.';
        try {
          await applyAccountRestrictionBackend({
            userId: a.id, kind, scope: v.sc === 'Entire Wantiss account' ? 'all' : String(v.sc),
            reason: String(v.rs), notes: String(v.nt ?? ''),
            startsAt: new Date(start + 'T00:00:00.000Z').toISOString(),
            endsAt: !ban && end ? new Date(end + 'T23:59:59.999Z').toISOString() : null,
            notifyUser: !!v.nf,
          });
          await hydrateAdminState();
          done((ban ? 'Banned · ' : 'Paused · ') + a.n);
        } catch (e) { return e instanceof Error ? e.message : 'The restriction could not be saved.'; }
      },
    });
  };
  const restrictFeature = (kind: 'Suspension' | 'Ban', scope: 'GoodiesCustomer' | 'Wallet') => {
    const ban = kind === 'Ban';
    const wallet = scope === 'Wallet';
    if (wallet && a.id === session.userId) { toast('You cannot restrict your own Wallet.'); return; }
    if (wallet && !walletControls.canBegin(kind)) { toast('Refresh Wallet status before continuing.'); return; }
    const title = wallet ? (ban ? 'Block Wallet' : 'Place Wallet on hold for review')
      : (ban ? 'Permanently ban from Goodies' : 'Suspend Goodies access');
    if (!(ban ? canBan : canSusp)) { toast('You do not have permission for this action.'); return; }
    if (!a.id) { toast('This customer record is not linked to a Wantiss account.'); return; }
    form({
      title: title + ' · ' + a.n,
      sub: wallet ? 'This pauses outgoing Wallet payments and transfers and prevents Wallet creation or closure. The Wallet keeps its balance and history and can receive credits and refunds.' : ban ? 'This permanently blocks this customer from Goodies only. Their Wantiss account, wallet, other features and existing order history remain.' : 'This pauses Goodies only. Their Wantiss account, wallet, other features and existing order history remain.',
      fields: [
        {id:'rs',label:'Reason',type:'select',options:wallet?['Terms and conditions violation', ...RESTRICT_REASONS]:RESTRICT_REASONS,required:true},
        {id:'nt',label:ban?'Evidence and internal notes':'Internal notes (not shown to the customer)',type:'textarea',required:ban},
        ...(!ban?[{id:'en',label:'End date (leave empty to keep suspended until lifted)',type:'date' as const}]:[]),
        ...(!wallet?[{id:'nf',label:'Notify the customer',type:'check' as const,value:true}]:[]),
        ...(ban?[{id:'cf',label:wallet?'Type BLOCK to confirm':'Type BAN to confirm',type:'text' as const,required:true}]:[]),
      ],
      buttons:[{label:title,key:'s',primary:true}],
      onSubmit:async(_k,v)=>{
        if(!(ban?canBan:canSusp))return 'You do not have permission for this action.';
        if(ban&&String(v.cf||'')!==(wallet?'BLOCK':'BAN'))return wallet?'Type BLOCK in capitals to confirm.':'Type BAN in capitals to confirm.';
        const end=String(v.en||'');
        if(!ban&&end&&end<TODAY)return 'The end date cannot be in the past.';
        try{
          const endsAt = !ban && end ? new Date(end+'T23:59:59.999Z').toISOString() : null;
          const apply = () => applyAccountRestrictionBackend({
            userId:a.id,kind,scope,reason:String(v.rs),notes:String(v.nt||''),
            startsAt:new Date().toISOString(),endsAt,notifyUser:!!v.nf,
          });
          if (wallet) {
            if (a.id === session.userId) return 'You cannot restrict your own Wallet.';
            return walletControls.run(apply, {kind, status: 'active', endsAt}, () => done(title + ' saved · ' + a.n));
          }
          await apply();
          await hydrateAdminState();
          done(title + ' saved · ' + a.n);
        }catch(e){return e instanceof Error?e.message:'The restriction could not be saved.';}
      },
    });
  };
  const pause = () => { if (s === 'Banned') { toast('This account is already banned'); return; } restrict('Suspension', false); };
  const ban = () => { if (s === 'Banned') { toast('This account is already banned'); return; } restrict('Ban', false); };

  const lift = (r: Restriction) => {
    if (r.kind === 'Ban' ? !canBan : !canSusp) { toast('You do not have permission to do this'); return; }
    form({ title: (r.kind === 'Ban' ? 'Reinstate ' : 'Lift suspension · ') + a.n, sub: r.kind === 'Ban' ? 'Reinstating a banned account is recorded and needs Super Admin approval.' : 'Access returns for: ' + scopeTxt(r) + '.',
      fields: [{ id: 'nt', label: 'Reason for reinstating', type: 'textarea', required: true }, { id: 'nf', label: 'Notify the account holder', type: 'check', value: true }],
      buttons: [{ label: r.kind === 'Ban' ? 'Reinstate account' : 'Lift suspension', key: 's', primary: true }],
      onSubmit: async (_k, x) => {
        if (r.scope === 'Wallet') return walletControls.run(
          async () => { await liftAccountRestrictionBackend(r.id, String(x.nt)); return r.id; },
          {kind: r.kind, status: 'lifted'}, () => done(r.kind === 'Ban' ? 'Wallet block lifted' : 'Wallet hold released'));
        try {
          await liftAccountRestrictionBackend(r.id, String(x.nt));
          await hydrateAdminState();
          done('Reinstated · ' + a.n);
        } catch (e) { return e instanceof Error ? e.message : 'The restriction could not be lifted.'; }
      } });
  };
  const editSusp = (r: Restriction) => form({ title: 'Edit suspension · ' + a.n, sub: 'Scope: ' + scopeTxt(r) + '. Started ' + r.start + '.',
    fields: [{ id: 'en', label: 'New end date (empty keeps it until lifted)', type: 'date', value: r.end }, { id: 'nt', label: 'Reason for the change', type: 'textarea', required: true }],
    buttons: [{ label: 'Save changes', key: 's', primary: true }],
    onSubmit: async (_k, x) => {
      const end = String(x.en || '');
      if (end && end < r.start) return 'The end date cannot be before the start date.';
      try {
        const endsAt = end ? new Date(end + 'T23:59:59.999Z').toISOString() : null;
        if (r.scope === 'Wallet') return walletControls.run(
          async () => { await updateAccountRestrictionBackend(r.id, endsAt, String(x.nt)); return r.id; },
          {kind: 'Suspension', status: 'active', endsAt}, () => done('Wallet hold updated'));
        await updateAccountRestrictionBackend(r.id, endsAt, String(x.nt));
        await hydrateAdminState();
        done('Suspension updated');
      } catch (e) { return e instanceof Error ? e.message : 'The suspension could not be updated.'; }
    } });
  const uphold = () => form({ title: 'Uphold ban · ' + a.n, sub: 'The ban stays in force and the appeal is closed.', fields: [{ id: 'nt', label: 'Decision note', type: 'textarea', required: true }],
    buttons: [{ label: 'Uphold ban', key: 's', primary: true }], onSubmit: async (_k, x) => { try { await upholdBan(a, String(x.nt)); await hydrateAdminState(); done('Ban upheld'); } catch(error) { return error instanceof Error ? error.message : 'Could not save the appeal decision.'; } } });

  const receiveAppeal = () => form({title: 'Record appeal · ' + a.n, fields: [{id:'note',label:'Appeal details',type:'textarea',required:true}],
    buttons: [{label:'Record appeal',key:'save',primary:true}], onSubmit: async (_key, values) => {
      try {await markAppeal(a, String(values.note)); await hydrateAdminState(); done('Appeal recorded for review.');}
      catch(error) {return error instanceof Error ? error.message : 'Could not record the appeal.';}
    }});

  const what = a.type === 'Customer'
    ? (s === 'Active' ? 'No restrictions.' : 'New purchases and bookings are blocked for the scope shown. Sessions are revoked for a full-account restriction. Wallet funds and order history are kept.')
    : (s === 'Active' ? 'No restrictions.' : 'Publishing listings and accepting new orders or bookings is blocked for the scope shown. ' + (a.paused || 0) + ' of ' + a.listings + ' listings are paused. Existing orders (' + a.orders + ') are kept for staff to resolve. Payouts (' + mny(pend) + ') are on hold, not confiscated.');

  const actions = (
    <>
      {canSusp ? <OutlineBtn primary onPress={pause}>Pause account</OutlineBtn> : <Txt size={9.5} mut style={{ marginBottom: 6 }}>Pause: needs Customer support, Review staff or Super Admin</Txt>}
      {a.type !== 'Customer' && canSusp ? <OutlineBtn onPress={() => restrict('Suspension', true)}>Restrict one service</OutlineBtn> : null}
      {a.type === 'Customer' && canSusp ? <OutlineBtn onPress={() => restrictFeature('Suspension', 'GoodiesCustomer')}>Suspend Goodies access</OutlineBtn> : null}
      {a.type === 'Customer' && canBan ? <OutlineBtn onPress={() => restrictFeature('Ban', 'GoodiesCustomer')}>Permanently ban from Goodies</OutlineBtn> : null}
      {canBan ? <OutlineBtn onPress={ban}>Ban account</OutlineBtn> : <Txt size={9.5} mut style={{ marginBottom: 6 }}>Ban: Super Admin only</Txt>}
      {s === 'Banned' && canBan ? <OutlineBtn onPress={receiveAppeal}>Mark appeal received</OutlineBtn> : null}
      {s === 'In review' && canBan ? <OutlineBtn onPress={uphold}>Uphold ban</OutlineBtn> : null}
    </>
  );

  return (
    <DrawerBody title={a.n} onClose={close} actions={actions}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 4, marginBottom: 8, flexWrap: 'wrap' }}>
        <StatusPill label={accStatusLabel(a)} tone={ACC_TONE[s]} /><Txt size={10.6} mut>{a.type + ' · ' + a.id}</Txt>
      </View>
      {customerDirectory ? (a.joinedAt ? <KeyValue rows={[[ 'Joined', a.joinedAt ]]} /> : null) : <KeyValue rows={[['Services', a.svc.length ? a.svc.join(', ') : 'All Wantiss services'], ['Open orders', String(a.orders)], ['Wallet balance', mny(a.wallet)],
        ...((a.type === 'Customer' ? [] : [['Pending payouts', mny(pend)], ['Listings', a.listings + ' (' + (a.paused || 0) + ' paused)']]) as [string, string][])]} />}
      {a.type === 'Customer' && (canSusp || canBan) ? (
        <Section title="Wallet controls">
          {walletControls.unconfirmed ? <>
            <Txt size={12} mut>The last Wallet change could not be confirmed.</Txt>
            <OutlineBtn disabled={walletControls.busy} onPress={() => { void walletControls.refresh(); }}>Refresh Wallet status</OutlineBtn>
          </> : walletControls.checking ? <Txt size={12} mut>Checking Wallet controls…</Txt> : walletControls.available ? <>
            <StatusPill label={walletBlocked ? 'Blocked' : walletOnHold ? 'Under review' : 'Active'}
              tone={walletBlocked ? 'or' : walletOnHold ? 'ye' : 'gr'} />
            {canSusp && a.id !== session.userId && !walletBlocked && !walletOnHold ? (
              <OutlineBtn disabled={walletControls.busy} onPress={() => restrictFeature('Suspension', 'Wallet')}>Place Wallet on hold for review</OutlineBtn>
            ) : null}
            {canBan && a.id !== session.userId && !walletBlocked && !walletRestrictions.some(r => r.scope === 'all') ? (
              <OutlineBtn disabled={walletControls.busy} onPress={() => restrictFeature('Ban', 'Wallet')}>Block Wallet</OutlineBtn>
            ) : null}
          </> : <Txt size={12} mut>Wallet controls are unavailable on this backend.</Txt>}
        </Section>
      ) : null}
      <Section title="Restrictions in force">
        <ListRows empty="None." rows={a.r.map((r) => ({
          key: r.id, main: r.scope === 'Wallet' ? (r.kind === 'Ban' ? 'Wallet blocked' : 'Wallet under review') : r.kind + ' · ' + scopeTxt(r), sub: r.reason + ' · ' + r.start + ' to ' + (r.end || 'until lifted') + ' · by ' + r.by,
          right: r.scope === 'Wallet' && (!walletControls.available || walletControls.busy || walletControls.unconfirmed) ? undefined : r.kind === 'Suspension'
            ? (canSusp ? <View style={{ flexDirection: 'row' }}><OutlineBtn onPress={() => editSusp(r)} style={{ marginRight: 4, marginBottom: 0 }}>Edit</OutlineBtn><OutlineBtn primary onPress={() => lift(r)} style={{ marginRight: 0, marginBottom: 0 }}>{r.scope === 'Wallet' ? 'Release hold' : 'Lift'}</OutlineBtn></View> : undefined)
            : (canBan ? <OutlineBtn primary onPress={() => lift(r)} style={{ marginRight: 0, marginBottom: 0 }}>Reinstate</OutlineBtn> : <Txt size={9.5} mut>Super Admin only</Txt>),
        }))} />
      </Section>
      <Section title="What this means"><Txt size={12} lh={1.4}>{what}</Txt></Section>
      {customerDirectory ? null : <Section title="Activity">
        <ListRows rows={[{ main: tx.length + ' transactions', right: <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>Open in Finance<AppIcon name="chevron-right" size={12} /></View>, onPress: () => { closeAll(); nav.go('finance', { fv: 'Transactions', fs: 'All', fq: a.n }); } }]} />
      </Section>}
      <Section title="Status history (append only)">
        <ListRows empty="No history yet." rows={a.hist.slice().reverse().map((h, i) => ({ key: String(i), main: h.action, sub: h.txt + ' · ' + h.by + (h.internal && canSusp ? ' · internal note: ' + h.internal : ''), right: h.when }))} />
      </Section>
    </DrawerBody>
  );
}

export function CustomerDrawer({ id, close }: { id: string; close: () => void }) {
  if (session.userId) {
    const account = db.ACC.find(row => row.id === id && row.type === 'Customer');
    if (!account || !hasServerPermission('people', 'view')) return null;
    if (hasServerPermission('accounts.restrict', 'view')) return <AccountDrawer id={account.id} close={close} customerDirectory />;
    return <DrawerBody title={account.n} onClose={close}>
      <Txt size={10.6} mut>{account.type + ' · ' + account.id}</Txt>
      {account.joinedAt ? <KeyValue rows={[[ 'Joined', account.joinedAt ]]} /> : null}
    </DrawerBody>;
  }
  const a = db.ACC.find((x) => x.n === id);
  return a ? <AccountDrawer id={a.id} close={close} /> : null;
}

export function AuditDrawer({ id, close }: { id: string; close: () => void }) {
  const a = db.AUD[+id];
  if (!a) return null;
  return (
    <DrawerBody title="Audit event" onClose={close}>
      <View style={{ marginVertical: 4 }}><StatusPill label="Completed" /></View>
      <KeyValue rows={[['Action', a[0]], ['Actor', a[1]], ['When', a[2]], ['Result', 'Success']]} />
    </DrawerBody>
  );
}

drawers.staff = (id, close) => <StaffDrawer id={id} close={close} />;
drawers.acc = (id, close) => <AccountDrawer id={id} close={close} />;
drawers.cust = (id, close) => <CustomerDrawer id={id} close={close} />;
drawers.aud = (id, close) => <AuditDrawer id={id} close={close} />;
