import { loadAdminDomain, listStaff, listAccountRestrictions } from './adminBackend';
import { supabase } from './supabase';
import { adminSnapshotStatus, db, bump, setDataMode, type AdminSnapshotDomain } from '../state/db';
import { session } from '../state/access';
import { GRANTS, REQUESTS } from '../state/grants';
import type { Account, Application, ServiceRow, StaffMember, SupportCase, Transaction } from '../data/types';

const str = (v: unknown) => v == null ? '' : String(v);
const date = (v: unknown) => v ? new Date(String(v)).toLocaleDateString() : '';
const num = (v: unknown) => Number(v || 0);
const normalizedStatus = (value: unknown) => {
  const raw = str(value).trim().toLowerCase().replace(/[_-]+/g, ' ');
  const known: Record<string, string> = {
    completed: 'Completed', succeeded: 'Completed', success: 'Completed',
    pending: 'Pending', processing: 'Pending', failed: 'Failed', refunded: 'Refunded',
    'refund pending': 'Refund pending', paid: 'Paid', cancelled: 'Cancelled', canceled: 'Cancelled',
    'pending provider': 'Pending provider', 'pending settlement': 'Pending settlement',
  };
  return known[raw] || raw.replace(/\b\w/g, (letter) => letter.toUpperCase());
};
const applicationStage = (value: unknown) => {
  const raw = str(value).trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (raw === 'approved') return 3;
  if (raw === 'rejected' || raw === 'declined' || raw === 'restricted') return 4;
  if (raw.includes('needs info') || raw.includes('need information')) return 2;
  if (raw.includes('review')) return 1;
  if (raw === 'submitted' || raw === 'pending' || raw === 'new') return 0;
  return 1;
};

function clearDemoRecords() {
  db.APPS = []; db.INV = []; db.BIZ = []; db.STAFF = []; db.CASES = []; db.NS = [];
  db.ROLES = {}; db.RR = {}; GRANTS.splice(0, GRANTS.length); REQUESTS.splice(0, REQUESTS.length);
  db.CUST = []; db.BN = []; db.PRM = []; db.ANN = []; db.MEDIA = []; db.CH = []; db.AUD = [];
  db.SET = []; db.PAYO = []; db.RECO = []; db.ACC = []; db.PCS = []; db.PZS = []; db.WINS = [];
  db.PSUB = []; db.CSUBS = []; db.GM = []; db.GD = []; db.GN = [];
}

// A slow or unavailable optional snapshot must not trap a staff member on sign-in.
const SNAPSHOT_TIMEOUT_MS = 12000;
async function snapshotWithDeadline<T>(task: PromiseLike<T> | Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(task),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Admin snapshot timed out')), SNAPSHOT_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
let hydrationGeneration = 0;
export async function hydrateAdminState() {
  const request = ++hydrationGeneration, owner = session.userId;
  const failed = new Set<AdminSnapshotDomain>();
  const scoped = async <T,>(domain: AdminSnapshotDomain, load: () => Promise<T[]>): Promise<T[]> => {
    try { const rows = await snapshotWithDeadline(load()); if (!Array.isArray(rows)) throw new Error('Snapshot unavailable'); return rows; }
    catch { failed.add(domain); return []; }
  };
  clearDemoRecords();
  for (const domain of Object.keys(adminSnapshotStatus) as AdminSnapshotDomain[]) adminSnapshotStatus[domain] = 'loading';
  bump();
  const [applications, businesses, transactions, profiles, support, staff, audit, restrictions] = await Promise.all([
    scoped('operations', () => loadAdminDomain('operations')),
    scoped('ecosystem', () => loadAdminDomain('ecosystem')),
    snapshotWithDeadline(loadAdminDomain('finance')).catch(() => []),
    scoped('people', () => loadAdminDomain('people')),
    snapshotWithDeadline(loadAdminDomain('support')).catch(() => []),
    snapshotWithDeadline(listStaff()).catch(() => []),
    snapshotWithDeadline(supabase.rpc('wantiss_admin_audit_read')).then(({ data, error }) => error ? [] : (data || [])).catch(() => []),
    scoped('restrictions', listAccountRestrictions),
  ]);
  if (request !== hydrationGeneration || owner !== session.userId) return;
  for (const domain of Object.keys(adminSnapshotStatus) as AdminSnapshotDomain[]) adminSnapshotStatus[domain] = failed.has(domain) ? 'error' : 'ready';

  db.APPS = applications.map((x): Application => ({
    id: str(x.id), userId: str(x.user_id), businessId: str(x.business_id), n: str(x.business_name), s: normalizedStatus(x.status), st: applicationStage(x.status),
    age: Math.max(0, Math.floor((Date.now() - Date.parse(str(x.created_at))) / 86400000)),
    createdAt: str(x.created_at), reviewedAt: str(x.reviewed_at || ''),
    o: (staff.find((staffRecord) => staffRecord.user_id === str(x.reviewed_by))?.display_name || (x.reviewed_by ? 'Reviewed' : 'Unassigned')), d: (Array.isArray(x.documents) ? x.documents : []).map((doc: any) => [doc.document_type === 'business_licence' ? 'Business licence' : doc.document_type === 'tax_id' ? 'Tax ID' : doc.document_type === 'owner_id' ? 'Owner ID' : str(doc.document_type), str(doc.status)] as [string, Application['d'][number][1]]), hold: 0, esc: 0, due: '',
    notes: x.review_note ? [{ by: 'Reviewer', when: date(x.reviewed_at), txt: str(x.review_note) }] : [],
    log: [],
  }));

  db.BIZ = businesses.map((x) => ({
    id: str(x.id),
    name: str(x.name),
    verification: str(x.verification || 'pending'),
    is_live: Boolean(x.is_live),
    city: str(x.city),
    country: str(x.country),
    payout_ready: Boolean(x.payout_ready),
  }));

  db.INV = transactions.map((x): Transaction => ({
    id: str(x.id), f: str(x.feature_name || x.activity_type || 'Wallet'), u: str(x.user_id),
    d: date(x.created_at), createdAt: str(x.created_at), n: str(x.description), a: num(x.amount), s: normalizedStatus(x.status),
    ref: num(x.ref), rq: num(x.rq), log: [],
  }));

  db.ACC = profiles.map((x): Account => ({
    id: str(x.id), n: str(x.full_name || x.email || 'Account'), type: x.role === 'vendor' ? 'Vendor' : x.role === 'seller' ? 'Seller' : 'Customer',
    joinedAt: date(x.created_at),
    svc: [], orders: 0, wallet: 0, listings: 0, r: [], hist: [], appeal: 0, paused: 0,
  }));

  const snapshotTime = Date.now();
  db.ACC.forEach(account => {
    const accountRestrictions = restrictions.filter(r => r.target_user_id === account.id);
    const active = accountRestrictions.filter(r => r.status === 'active' && Date.parse(r.starts_at) <= snapshotTime
      && (!r.ends_at || Date.parse(r.ends_at) > snapshotTime));
    account.r = active.map(r => ({
      id: r.id, kind: r.kind, scope: r.scope, reason: r.reason, notes: r.notes,
      start: r.starts_at.slice(0, 10), end: r.ends_at ? r.ends_at.slice(0, 10) : '',
      by: r.created_by, notified: r.notify_user ? 1 : 0,
    }));
    account.hist = accountRestrictions.flatMap(r => {
      const entries = [{
        when: r.starts_at.slice(0, 10), by: r.created_by,
        action: Date.parse(r.starts_at) > snapshotTime ? r.kind + ' scheduled' : r.kind === 'Ban' ? 'Banned' : 'Suspended',
        txt: r.reason, internal: r.notes,
      }];
      if (r.status === 'lifted' && r.lifted_at) {
        entries.push({
          when: r.lifted_at.slice(0, 10), by: r.lifted_by || 'System',
          action: 'Lifted ' + r.kind.toLowerCase(), txt: r.lift_reason || r.reason, internal: '',
        });
      } else if (r.status === 'active' && r.ends_at && Date.parse(r.ends_at) <= snapshotTime) {
        entries.push({ when: r.ends_at.slice(0, 10), by: 'System', action: 'Expired ' + r.kind.toLowerCase(), txt: r.reason, internal: '' });
      }
      return entries;
    }).sort((left, right) => left.when.localeCompare(right.when));
    account.appeal = active.some(r => r.kind === 'Ban' && r.scope === 'all' && r.appeal_status === 'open') ? 1 : 0;
    account.paused = account.r.some(r => r.kind === 'Suspension' && (r.scope === 'all' || r.scope === 'Entire Wantiss account')) ? 1 : 0;
  });

  db.CASES = support.map((x): SupportCase => ({
    id: str(x.id), t: str(x.subject), svc: 'Support', pri: 'Normal', o: str(x.email), st: str(x.status), msgs: [[str(x.created_at), str(x.message)]],
  }));

  db.STAFF = staff.map((x): StaffMember => ({
    userId: str(x.user_id), n: str(x.display_name), role: x.role === 'super_admin' ? 'Super Admin' : 'Staff',
    last: '', st: x.status === 'active' ? 'Active' : x.status === 'suspended' ? 'Suspended' : 'Revoked',
    x: 0, ov: { sec: {}, rights: {} }, scope: [], hist: [], until: '', susEnd: '',
  }));

  db.AUD = (audit as Record<string, unknown>[]).map(x => [
    str(x.action) + ' · ' + str(x.resource_type), str(x.actor_user_id || 'System'), date(x.created_at),
  ] as [string, string, string]);

  setDataMode('live');
  bump();
}
