import { useCallback, useEffect, useRef, useState } from 'react';
import { AppData } from '../types';
import {
  getDefaultData,
  normalizeData,
  STORE_KEY,
  withSyncedAccruals,
} from './data';
import { loadOwnerAppDataFromCloud, syncAppDataDiff, uploadFullAppDataToCloud } from './cloudSync';

export function readLocalLegacyData(): AppData | null {
  try {
    const raw =
      localStorage.getItem(STORE_KEY) || localStorage.getItem('fleet_school_manager_v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const normalized = normalizeData(parsed);
    const hasRecords =
      normalized.vehicles.length > 0 ||
      normalized.students.length > 0 ||
      normalized.staff.length > 0 ||
      normalized.logs.length > 0 ||
      normalized.fees.length > 0 ||
      normalized.cashbook.length > 0;
    return hasRecords ? normalized : null;
  } catch {
    return null;
  }
}

export interface UndoToastState {
  message: string;
  canUndo: boolean;
}

export function useAppStore(ownerUid: string | null) {
  const [data, setData] = useState<AppData>(() => withSyncedAccruals(getDefaultData()));
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudError, setCloudError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [hasCloudData, setHasCloudData] = useState(true);
  const [localCandidate, setLocalCandidate] = useState<AppData | null>(null);
  const [migrating, setMigrating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<UndoToastState | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(() => new Date().toISOString());

  const toastTimerRef = useRef<number | null>(null);
  const undoSnapshotRef = useRef<AppData | null>(null);
  const dataRef = useRef<AppData>(data);
  const syncChainRef = useRef<Promise<void>>(Promise.resolve());
  const ownerUidRef = useRef<string | null>(ownerUid);

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  useEffect(() => {
    ownerUidRef.current = ownerUid;
  }, [ownerUid]);

  const showToast = useCallback((msg: string, withUndo = false) => {
    setToast({ message: msg, canUndo: withUndo });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      if (withUndo) undoSnapshotRef.current = null;
    }, withUndo ? 6000 : 2800);
  }, []);

  // Load Owner data from Firestore when authenticated as Owner
  useEffect(() => {
    if (!ownerUid) {
      setCloudReady(false);
      setCloudLoading(false);
      setCloudError('');
      return;
    }

    let cancelled = false;
    setCloudLoading(true);
    setCloudReady(false);
    setCloudError('');

    let timer: number | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = window.setTimeout(
        () => reject(new Error('Loading cloud records timed out. Check your internet connection and tap Retry.')),
        15000
      );
    });

    Promise.race([loadOwnerAppDataFromCloud(), timeoutPromise])
      .then(({ data: cloudData, hasCloudData: exists }) => {
        if (cancelled) return;
        setHasCloudData(exists);
        setData(cloudData);
        dataRef.current = cloudData;
        if (!exists) {
          setLocalCandidate(readLocalLegacyData());
        } else {
          setLocalCandidate(null);
        }
        setLastSyncedAt(new Date().toISOString());
        setCloudReady(true);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error(err);
        let msg = err instanceof Error ? err.message : 'Could not load cloud records. Please retry.';
        if (msg.startsWith('{') && msg.includes('operationType')) {
          try {
            const parsed = JSON.parse(msg) as { error?: string };
            msg = parsed.error || 'Permission or connection error loading cloud records.';
          } catch {
            // keep msg
          }
        }
        setCloudError(msg);
      })
      .finally(() => {
        if (timer !== undefined) window.clearTimeout(timer);
        if (!cancelled) setCloudLoading(false);
      });

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [ownerUid, reloadKey]);

  const reloadCloud = useCallback(() => {
    setReloadKey((k) => k + 1);
  }, []);

  const queueCloudDiff = useCallback(
    (prevSnap: AppData, nextSnap: AppData) => {
      const uid = ownerUidRef.current;
      if (!uid) return;
      setSyncing(true);
      syncChainRef.current = syncChainRef.current
        .then(() => syncAppDataDiff(prevSnap, nextSnap, uid))
        .then(() => {
          setHasCloudData(true);
          setLastSyncedAt(new Date().toISOString());
        })
        .catch((err) => {
          console.error('Cloud diff sync failed:', err);
          showToast('Cloud sync failed. Please check your connection.');
        })
        .finally(() => {
          setSyncing(false);
        });
    },
    [showToast]
  );

  const updateData = useCallback(
    (updater: (prev: AppData) => AppData, options?: { undoable?: boolean }) => {
      const prevSnap = dataRef.current;
      if (options?.undoable) {
        undoSnapshotRef.current = prevSnap;
      }
      const nextRaw = updater(prevSnap);
      const synced = withSyncedAccruals({
        ...nextRaw,
        schemaVersion: 8,
        updatedAt: new Date().toISOString(),
      });
      dataRef.current = synced;
      setData(synced);
      queueCloudDiff(prevSnap, synced);
    },
    [queueCloudDiff]
  );

  const undoLast = useCallback(() => {
    const snap = undoSnapshotRef.current;
    if (!snap) return;
    undoSnapshotRef.current = null;
    const prevSnap = dataRef.current;
    const restored: AppData = {
      ...snap,
      updatedAt: new Date().toISOString(),
    };
    dataRef.current = restored;
    setData(restored);
    queueCloudDiff(prevSnap, restored);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ message: 'Changes undone', canUndo: false });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, [queueCloudDiff]);

  const migrateLocalToCloud = useCallback(async () => {
    const uid = ownerUidRef.current;
    if (!uid || !localCandidate) return;
    setMigrating(true);
    try {
      await uploadFullAppDataToCloud(localCandidate, uid);
      setData(localCandidate);
      dataRef.current = localCandidate;
      setHasCloudData(true);
      setLocalCandidate(null);
      setLastSyncedAt(new Date().toISOString());
      showToast('Existing records uploaded to cloud');
    } catch {
      showToast('Could not upload local records. Please try again.');
    } finally {
      setMigrating(false);
    }
  }, [localCandidate, showToast]);

  const initializeSampleCloudData = useCallback(async () => {
    const uid = ownerUidRef.current;
    if (!uid) return;
    setMigrating(true);
    try {
      const defaults = withSyncedAccruals(getDefaultData());
      await uploadFullAppDataToCloud(defaults, uid);
      setData(defaults);
      dataRef.current = defaults;
      setHasCloudData(true);
      setLocalCandidate(null);
      showToast('Workspace initialized in cloud');
    } catch {
      showToast('Could not initialize cloud workspace.');
    } finally {
      setMigrating(false);
    }
  }, [showToast]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  return {
    data,
    updateData,
    cloudLoading,
    cloudReady,
    cloudError,
    reloadCloud,
    hasCloudData,
    localCandidate,
    migrating,
    syncing,
    migrateLocalToCloud,
    initializeSampleCloudData,
    dismissLocalCandidate: () => setLocalCandidate(null),
    toastMsg: toast?.message || '',
    toastCanUndo: Boolean(toast?.canUndo),
    undoLast,
    showToast,
    lastSyncedAt,
  };
}
