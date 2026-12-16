import { useCallback, useEffect, useMemo, useState } from 'react';
import { db } from '../lib/db';
import { syncEngine } from '../lib/sync';
import { useAuth } from '../context/useAuth';
import { detectAdminAnomalies, type AdminAnomalyItem } from '../lib/adminAnomalies';
import { resolveAdminPeriodPreset } from '../lib/adminHours';
import { fetchAdminPointagesRange } from '../lib/adminUsersService';
import { getTodayDateString } from '../lib/dates';
import type { Affectation, Chantier, ChantierDocument, PointageLocal, Profile } from '../types/database';

export function useAdminPortalData(initialStartDate?: string, initialEndDate?: string) {
  const { profile, isDemo, isOnline } = useAuth();
  const defaultRange = useMemo(() => resolveAdminPeriodPreset('this_month'), []);

  const [rangeStart, setRangeStart] = useState(initialStartDate || defaultRange.startDate);
  const [rangeEnd, setRangeEnd] = useState(initialEndDate || defaultRange.endDate);

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [chantiers, setChantiers] = useState<Chantier[]>([]);
  const [affectations, setAffectations] = useState<Affectation[]>([]);
  const [pointages, setPointages] = useState<PointageLocal[]>([]);
  const [documents, setDocuments] = useState<ChantierDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const loadLocal = useCallback(async () => {
    try {
      const [prData, chData, affData, ptData, docData] = await Promise.all([
        db.profiles.toArray(),
        db.chantiers.toArray(),
        db.affectations.toArray(),
        db.pointages.toArray(),
        typeof indexedDB !== 'undefined' ? db.chantier_documents.toArray().catch(() => []) : Promise.resolve([]),
      ]);
      setProfiles(prData);
      setChantiers(chData);
      setAffectations(affData);
      setPointages(ptData);
      setDocuments(docData);
    } catch (err) {
      console.error('Erreur chargement portail admin:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshRangePointages = useCallback(
    async (start: string, end: string): Promise<void> => {
      if (!start || !end || start > end) return;
      await fetchAdminPointagesRange(start, end, isDemo);
      await loadLocal();
    },
    [isDemo, loadLocal]
  );

  const refreshAll = useCallback(async () => {
    setSyncing(true);
    try {
      if (!isDemo && isOnline) {
        await syncEngine.triggerSync();
        await fetchAdminPointagesRange(rangeStart, rangeEnd, false);
      }
      await loadLocal();
    } finally {
      setSyncing(false);
    }
  }, [isDemo, isOnline, loadLocal, rangeStart, rangeEnd]);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      if (mounted) await loadLocal();
      if (!isDemo && isOnline) {
        await syncEngine.pullRemoteData();
        await fetchAdminPointagesRange(rangeStart, rangeEnd, false);
        if (mounted) await loadLocal();
      }
    };
    void init();

    const unsub = syncEngine.subscribe(() => {
      if (mounted) void loadLocal();
    });
    return () => {
      mounted = false;
      unsub();
    };
    // Initial sync runs on session/network change; range changes go through setPointagesDateRange
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemo, isOnline, loadLocal]);

  const setPointagesDateRange = useCallback(
    (start: string, end: string): Promise<void> => {
      if (!start || !end || start > end) return Promise.resolve();
      setRangeStart((prevStart) => (prevStart === start ? prevStart : start));
      setRangeEnd((prevEnd) => (prevEnd === end ? prevEnd : end));
      return refreshRangePointages(start, end);
    },
    [refreshRangePointages]
  );

  // Anomalies sur les 30 derniers jours jusqu'à aujourd'hui pour le badge global
  const recentAnomalies: AdminAnomalyItem[] = useMemo(() => {
    const todayStr = getTodayDateString(0);
    const thirtyDaysAgo = getTodayDateString(-30);
    return detectAdminAnomalies({
      profiles,
      chantiers,
      affectations,
      pointages,
      startDate: thirtyDaysAgo,
      endDate: todayStr,
      todayStr,
    });
  }, [profiles, chantiers, affectations, pointages]);

  return {
    currentUser: profile,
    isDemo,
    isOnline,
    profiles,
    chantiers,
    affectations,
    pointages,
    documents,
    loading,
    syncing,
    rangeStart,
    rangeEnd,
    setPointagesDateRange,
    ensurePointagesDateRange: refreshRangePointages,
    recentAnomalies,
    refreshLocal: loadLocal,
    refreshAll,
  };
}
