import {useEffect, useRef, useState} from 'react';
import {readWalletRestriction, walletAccountControlsAvailable} from '../lib/adminBackend';
import {hydrateAdminState} from '../lib/hydrateAdminState';
import {hasServerPermission, session} from '../state/access';
import {adminSnapshotStatus} from '../state/db';

type ExpectedRestriction = {
  kind: 'Suspension' | 'Ban';
  status: 'active' | 'lifted';
  endsAt?: string | null;
};

const changeUnconfirmed = 'The Wallet restriction could not be confirmed. Refresh Wallet status before retrying.';
const scopeChanged = 'Reopen this Wallet control with your current staff access.';
const sameEnd = (actual: string | null, expected: string | null) =>
  expected === null ? actual === null : actual !== null && Date.parse(actual) === Date.parse(expected);

export function useWalletRestrictionScope(target: string) {
  const owner = session.userId;
  const permitted = !!owner && !!target && hasServerPermission('accounts.restrict', 'manage');
  const scope = JSON.stringify([owner, target]);
  const latest = useRef<string | null>(scope);
  latest.current = scope;
  const operation = useRef(false);
  const needsRefresh = useRef<string | null>(null);
  const [probe, setProbe] = useState<{scope: string; available: boolean} | null>(null);
  const [busyScope, setBusyScope] = useState<string | null>(null);
  const [refreshScope, setRefreshScope] = useState<string | null>(null);

  const isCurrent = () => latest.current === scope && session.userId === owner && !!owner && !!target
    && hasServerPermission('accounts.restrict', 'manage');
  useEffect(() => {
    latest.current = scope;
    setProbe(null);
    let active = true;
    if (permitted) {
      void walletAccountControlsAvailable().then(value => {
        if (active && session.userId === owner && hasServerPermission('accounts.restrict', 'manage')) {
          setProbe({scope, available: value});
        }
      }, () => { if (active) setProbe({scope, available: false}); });
    }
    return () => {
      active = false;
      if (latest.current === scope) latest.current = null;
    };
  }, [owner, permitted, scope]);

  const available = permitted && probe?.scope === scope && probe.available;
  const checking = permitted && probe?.scope !== scope;
  const busy = busyScope === scope;
  const unconfirmed = refreshScope === scope;
  const canBegin = (kind: ExpectedRestriction['kind']) => isCurrent() && available
    && !operation.current && needsRefresh.current !== scope
    && adminSnapshotStatus.restrictions === 'ready' && (kind !== 'Ban' || session.role === 'super_admin');

  async function run(write: () => Promise<string>, expected: ExpectedRestriction, completed: () => void) {
    if (!canBegin(expected.kind) || !target) return scopeChanged;
    operation.current = true;
    setBusyScope(scope);
    try {
      const id = await write();
      if (!isCurrent()) return scopeChanged;
      const row = await readWalletRestriction(id, target);
      if (!isCurrent()) return scopeChanged;
      if (!row || row.kind !== expected.kind || row.status !== expected.status
        || (expected.endsAt !== undefined && !sameEnd(row.ends_at, expected.endsAt))) throw new Error(changeUnconfirmed);
      await hydrateAdminState();
      if (!isCurrent()) return scopeChanged;
      if (adminSnapshotStatus.restrictions !== 'ready') throw new Error(changeUnconfirmed);
      completed();
    } catch {
      if (isCurrent()) {
        needsRefresh.current = scope;
        setRefreshScope(scope);
      }
      return changeUnconfirmed;
    } finally {
      operation.current = false;
      if (latest.current !== null) setBusyScope(null);
    }
  }

  async function refresh() {
    if (!isCurrent() || operation.current) return;
    operation.current = true;
    setBusyScope(scope);
    try {
      await hydrateAdminState();
      if (!isCurrent() || adminSnapshotStatus.restrictions !== 'ready') return;
      const available = await walletAccountControlsAvailable();
      if (!isCurrent()) return;
      setProbe({scope, available});
      if (available) {
        needsRefresh.current = null;
        setRefreshScope(null);
      }
    } catch {
      if (isCurrent()) setProbe({scope, available: false});
    } finally {
      operation.current = false;
      if (latest.current !== null) setBusyScope(null);
    }
  }

  return {available, checking, busy, unconfirmed, canBegin, run, refresh};
}
