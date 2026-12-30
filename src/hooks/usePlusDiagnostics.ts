import { useCallback, useEffect, useState } from 'react';
import { db } from '../lib/db';
import { syncEngine } from '../lib/sync';

const DEMO_ENABLED = import.meta.env.VITE_ENABLE_DEMO === 'true';

export interface DbStats {
  pointagesCount: number;
  unsyncedCount: number;
  chantiersCount: number;
  profilesCount: number;
}

export function usePlusDiagnostics(isOnline: boolean, isDemo = false) {
  const [dbStats, setDbStats] = useState<DbStats>({
    pointagesCount: 0,
    unsyncedCount: 0,
    chantiersCount: 0,
    profilesCount: 0,
  });
  const [isSyncing, setIsSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    try {
      const [ptCount, unsynced, chCount, prCount] = await Promise.all([
        db.pointages.count(),
        db.pointages.filter((pt) => !pt.synced).count(),
        db.chantiers.count(),
        db.profiles.count(),
      ]);
      setDbStats({
        pointagesCount: ptCount,
        unsyncedCount: unsynced,
        chantiersCount: chCount,
        profilesCount: prCount,
      });
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const fetchStats = () => {
      if (isMounted) void loadStats();
    };

    fetchStats();
    const unsub = syncEngine.subscribe(fetchStats);
    return () => {
      isMounted = false;
      unsub();
    };
  }, [loadStats]);

  const handleSyncNow = async () => {
    if (!isOnline) {
      setMessage('Impossible : vous êtes actuellement hors-ligne.');
      return;
    }

    setIsSyncing(true);
    setMessage(null);
    const res = await syncEngine.triggerSync();
    await loadStats();
    setIsSyncing(false);

    if (res.requiresRealAuth) {
      setMessage(`ℹ️ ${res.lastError}`);
    } else if (res.failed > 0) {
      setMessage(`⚠️ Échec sur ${res.failed} pointage(s) : ${res.lastError}`);
    } else if (res.success > 0) {
      setMessage(`✅ Succès : ${res.success} pointage(s) synchronisé(s).`);
    } else {
      setMessage('✅ Toutes vos données sont déjà synchronisées.');
    }
  };

  const handleResetDemoData = async () => {
    if (!DEMO_ENABLED) return;
    if (!isDemo) {
      setMessage(
        '⚠️ Réinitialisation démo disponible uniquement lorsque vous êtes en mode Démo locale.'
      );
      return;
    }
    if (confirm('Réinitialiser le cache local et recharger les données de démonstration ?')) {
      const { reseedDatabase } = await import('../lib/demoSeed');
      await reseedDatabase();
      await loadStats();
      setMessage('✅ Données de démonstration réinitialisées.');
    }
  };

  return {
    dbStats,
    isSyncing,
    message,
    handleSyncNow,
    handleResetDemoData,
  };
}
