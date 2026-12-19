import { useWantissLanguage } from '../../lib/wantissLanguage';
import { reviewText } from '../../lib/reviewText';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { bump, db, ui } from '../../state/db';
import { session } from '../../state/access';
import { listPermissionGrants, type PermissionGrant } from '../../lib/adminBackend';
import {
  grantLabel, grantsByPerson, grantsByTarget, grantStats, grantStatus, GRANTS, isLive, REQ_TONE, requestLabel, REQUESTS,
} from '../../state/grants';
import { useOpen } from '../../overlays/registry';
import { GrantList } from '../../overlays/GrantDrawers';
import { Section } from '../../ui/Card';
import { Chips, OutlineBtn, StatusPill } from '../../ui/Controls';
import { ListRows } from '../../ui/Lists';
import { Txt } from '../../ui/Txt';
import { useTheme } from '../../theme/ThemeContext';

const set = (k: string, v: unknown) => { ui[k] = v; bump(); };
const Chev = () => <Txt size={10.1}>›</Txt>;
const REQUEST_FILTERS = ['Pending', 'Approved', 'Declined', 'Cancelled', 'All'] as const;
const GRANT_FILTERS = ['All', 'Active', 'Expired', 'Revoked'] as const;

export function RequestsBody() {
  const {locale}=useWantissLanguage();
  const tr=(source:string)=>reviewText(locale,source);
  const open = useOpen();
  if (session.userId) {
    return <Section title={tr('Staff access requests')}>
      <Txt size={12} mut accessibilityLiveRegion="polite">
        {tr('The staff request queue is unavailable. Staff can contact a Super Admin for access changes.')}
      </Txt>
    </Section>;
  }
  const q = String(ui.pq).toLowerCase();
  const f: string = ui.rqf;
  const l = REQUESTS.filter((r) => (f === 'All' || r.st === f) && (!q || (r.by + ' ' + requestLabel(r) + ' ' + r.item).toLowerCase().includes(q)));
  // the pending queue is worked oldest first; the other lists show the newest first
  const rows = f === 'Pending' ? l : l.slice().reverse();
  return (
    <View>
      <Chips labelFor={tr} options={REQUEST_FILTERS} value={(f as (typeof REQUEST_FILTERS)[number])} onChange={(v) => set('rqf', v)} />
      <ListRows empty={f === 'Pending' ? tr('No requests are waiting.') : tr('No requests match.')} rows={rows.map((r) => ({
        key: r.id, main: r.by + ' · ' + requestLabel(r), sub: r.item + ' · asked ' + r.when + ' · suggests ' + r.ask,
        right: <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><StatusPill label={tr(r.st)} tone={REQ_TONE[r.st]} small /><Chev /></View>,
        onPress: () => open('req', r.id),
      }))} />
    </View>
  );
}

function Tile({ value, label, tone }: { value: number | string; label: string; tone?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ width: '48.5%', backgroundColor: c.card, borderColor: c.bd, borderWidth: 1, borderRadius: 18, padding: 12 }}>
      <Txt size={20} weight={500} color={tone === 'r' && value ? c.or : undefined}>{String(value)}</Txt>
      <Txt size={9.5} mut>{label}</Txt>
    </View>
  );
}

type DirectoryState = { status: 'loading' | 'error' } | { status: 'ready'; rows: PermissionGrant[] };

export function usePermissionDirectory(userId: string | null, enabled: boolean) {
  const [result, setResult] = useState<{ userId: string; value: DirectoryState } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const staff = db.STAFF;
  useEffect(() => {
    if (!enabled || !userId) return;
    let active = true;
    setResult({ userId, value: { status: 'loading' } });
    void listPermissionGrants().then(rows => {
      if (active) setResult({ userId, value: { status: 'ready', rows } });
    }, () => {
      if (active) setResult({ userId, value: { status: 'error' } });
    });
    return () => { active = false; };
  }, [userId, enabled, attempt, staff]);
  const state = enabled && result?.userId === userId ? result.value : { status: 'loading' as const };
  const rows = state.status === 'ready' ? state.rows : [];
  const now = Date.now();
  const status = (grant: PermissionGrant) => grant.revoked_at ? 'Revoked' : grant.expires_at && Date.parse(grant.expires_at) <= now ? 'Expired' : 'Active';
  const running = rows.filter(grant => status(grant) === 'Active');
  const soon = running.filter(grant => grant.expires_at && Date.parse(grant.expires_at) <= now + 3 * 86400000).length;
  return { state, rows, running, soon, status, retry: () => setAttempt(count => count + 1) };
}

export function LivePermissionsBody({ directory }: { directory: ReturnType<typeof usePermissionDirectory> }) {
  const {locale}=useWantissLanguage();
  const tr=(source:string)=>reviewText(locale,source);
  const open = useOpen();
  const { c } = useTheme();
  const { state, rows, running, soon, status, retry } = directory;
  if (state.status === 'loading') return <Txt size={12} mut>{tr('Loading permission grants…')}</Txt>;
  if (state.status === 'error') return <View accessibilityRole="alert"><Txt size={12}>{tr('Permission grants could not be loaded.')}</Txt><OutlineBtn onPress={retry}>{tr('Try again')}</OutlineBtn></View>;

  const staff = new Map(db.STAFF.filter(person => person.userId).map(person => [person.userId, person]));
  const name = (userId: string) => staff.get(userId)?.n || userId;
  const openStaff = (userId: string) => open('staff', userId);
  const query = String(ui.pq).trim().toLowerCase();
  const matches = (grant: PermissionGrant) => !query || `${name(grant.staff_user_id)} ${grant.permission_key} ${grant.access_level} ${grant.reason}`.toLowerCase().includes(query);
  const filter: string = ui.grf;
  const grantRows = (grants: PermissionGrant[]) => grants.filter(matches).map(grant => ({
    key: grant.id,
    main: `${name(grant.staff_user_id)} · ${grant.permission_key} · ${grant.access_level}`,
    sub: [grant.reason, grant.expires_at ? tr('Ends {date}').replace('{date}',new Date(grant.expires_at).toLocaleDateString(locale)) : tr('Permanent')].filter(Boolean).join(' · '),
    right: <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><StatusPill label={tr(status(grant))} tone={status(grant) === 'Active' ? 'gr' : 'grey'} small />{staff.has(grant.staff_user_id) ? <Chev /> : null}</View>,
    onPress: staff.has(grant.staff_user_id) ? () => openStaff(grant.staff_user_id) : undefined,
  }));
  const byPerson = new Map<string, { total: number; live: number }>();
  const byTarget = new Map<string, number>();
  for (const grant of rows) {
    const person = byPerson.get(grant.staff_user_id) ?? { total: 0, live: 0 };
    person.total++;
    if (status(grant) === 'Active') person.live++;
    byPerson.set(grant.staff_user_id, person);
    byTarget.set(grant.permission_key, (byTarget.get(grant.permission_key) ?? 0) + 1);
  }
  const people = [...byPerson].filter(([id]) => !query || name(id).toLowerCase().includes(query)).sort((a, b) => b[1].live - a[1].live || name(a[0]).localeCompare(name(b[0])));
  const targets = [...byTarget].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const most = targets[0]?.[1] ?? 1;
  const current = grantRows(running.slice().sort((a, b) => (a.expires_at || '9999').localeCompare(b.expires_at || '9999')));
  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 }}>
        <Tile value={running.length} label={tr('Running grants')} />
        <Tile value={running.filter(grant => !grant.expires_at).length} label={tr('Permanent (no end date)')} />
        <Tile value={soon} label={tr('Ending within 3 days')} />
        <Tile value="—" label={tr('Requests waiting')} tone="r" />
      </View>
      <Txt size={9.5} mut style={{ marginBottom: 4 }}>{tr('All time: {total} grants · {expired} expired · {revoked} revoked').replace('{total}',String(rows.length)).replace('{expired}',String(rows.filter(grant=>status(grant)==='Expired').length)).replace('{revoked}',String(rows.filter(grant=>status(grant)==='Revoked').length))}</Txt>
      <Section title={tr('Running now · ') + current.length}>
        <ListRows empty={tr('No grants are running.')} rows={current} />
        <Txt size={9.5} mut style={{ marginTop: 6 }}>{tr('Soonest to end first. Open a staff record and select Edit access to view its grants.')}</Txt>
      </Section>
      <Section title={tr('By person')}>
        <ListRows empty={tr('No staff grants match.')} rows={people.map(([id, counts]) => ({
          key: id, main: name(id), sub: tr('{live} running · {total} in total').replace('{live}',String(counts.live)).replace('{total}',String(counts.total)),
          right: staff.has(id) ? <Chev /> : null, onPress: staff.has(id) ? () => openStaff(id) : undefined,
        }))} />
      </Section>
      <Section title={tr('Most granted')}>
        {targets.length ? targets.map(([target, count]) => (
          <View key={target} style={{ marginBottom: 7 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Txt size={10.1}>{target}</Txt><Txt size={10.1} mut>{String(count)}</Txt></View>
            <View style={{ height: 5, borderRadius: 3, backgroundColor: c.inset, marginTop: 3, overflow: 'hidden' }}>
              <View style={{ width: `${Math.round(count * 100 / most)}%`, height: 5, backgroundColor: c.gr }} />
            </View>
          </View>
        )) : <Txt size={12} mut>{tr('Nothing granted yet.')}</Txt>}
      </Section>
      <Section title={tr('Grant history')}>
        <Chips labelFor={tr} options={GRANT_FILTERS} value={filter as (typeof GRANT_FILTERS)[number]} onChange={value => set('grf', value)} />
        <ListRows empty={tr('No grants match.')} rows={grantRows(rows.filter(grant => filter === 'All' || status(grant) === filter))} />
      </Section>
    </View>
  );
}

export function PermissionsBody() {
  const open = useOpen();
  const { c } = useTheme();
  const q = String(ui.pq).toLowerCase();
  const st = grantStats();
  const match = (who: string, g: (typeof GRANTS)[number]) => !q || (who + ' ' + grantLabel(g) + ' ' + g.item).toLowerCase().includes(q);
  const running = GRANTS.filter((g) => isLive(g) && match(g.who, g)).sort((a, b) => (a.end || '9999-12-31').localeCompare(b.end || '9999-12-31'));
  const gf: string = ui.grf;
  const history = GRANTS.filter((g) => (gf === 'All' || grantStatus(g) === gf) && match(g.who, g)).slice().reverse();
  const people = grantsByPerson().filter((p) => !q || p.n.toLowerCase().includes(q));
  const targets = grantsByTarget();
  const max = Math.max(1, ...targets.map((t) => t[1]));
  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 }}>
        <Tile value={st.live} label="Running grants" />
        <Tile value={st.permanent} label="Permanent (no end date)" />
        <Tile value={st.soon} label="Ending within 3 days" />
        <Tile value={st.pending} label="Requests waiting" tone="r" />
      </View>
      <Txt size={9.5} mut style={{ marginBottom: 4 }}>{'All time: ' + st.approved + ' approved · ' + st.declined + ' declined · ' + st.expired + ' ran to the end · ' + st.revoked + ' revoked early'}</Txt>

      <Section title={'Running now · ' + running.length}>
        <GrantList grants={running} showWho empty="No grants are running." onPress={(g) => open('grant', g.id)} />
        <Txt size={9.5} mut style={{ marginTop: 6 }}>Soonest to end first. Tap a grant to see its details or revoke it before the end date.</Txt>
      </Section>

      <Section title="By person">
        <ListRows empty="Nobody has had a grant yet." rows={people.map((p) => ({
          key: p.n, main: p.n,
          sub: p.live + ' running · ' + p.total + ' in total' + (p.next ? ' · next ends ' + p.next : p.permanent ? ' · has a permanent grant' : ''),
          right: <Chev />, onPress: () => open('staff', p.n),
        }))} />
      </Section>

      <Section title="Most granted">
        {targets.length ? targets.map(([name, n]) => (
          <View key={name} style={{ marginBottom: 7 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Txt size={10.1}>{name}</Txt><Txt size={10.1} mut>{String(n)}</Txt></View>
            <View style={{ height: 5, borderRadius: 3, backgroundColor: c.inset, marginTop: 3, overflow: 'hidden' }}>
              <View style={{ width: `${Math.round((n / max) * 100)}%`, height: 5, backgroundColor: c.gr }} />
            </View>
          </View>
        )) : <Txt size={12} mut>Nothing granted yet.</Txt>}
      </Section>

      <Section title="Grant history">
        <Chips options={GRANT_FILTERS} value={(gf as (typeof GRANT_FILTERS)[number])} onChange={(v) => set('grf', v)} />
        <GrantList grants={history} showWho empty="No grants match." onPress={(g) => open('grant', g.id)} />
      </Section>
    </View>
  );
}
