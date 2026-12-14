import { useCallback, useEffect, useState } from 'react';
import { syncEngine } from '../../lib/sync';
import { db } from '../../lib/db';
import { subscribeChatUpdates } from '../../lib/chatService';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';

export function NetworkBanner() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  const updateCounts = useCallback(async () => {
    try {
      const [pointagesPending, messagesPending] = await Promise.all([
        db.pointages.filter((pt) => !pt.synced).count(),
        db.chat_messages.filter((msg) => !msg.synced).count(),
      ]);
      setPendingCount(pointagesPending + messagesPending);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void updateCounts();
    };
    const handleOffline = () => {
      setIsOnline(false);
      void updateCounts();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    let isMounted = true;
    const refresh = () => {
      if (!isMounted) return;
      void updateCounts();
    };

    refresh();

    const unsubSync = syncEngine.subscribe(() => {
      const status = syncEngine.getStatus();
      setIsSyncing(status.isSyncing);
      setIsOnline(status.isOnline);
      refresh();
    });
    const unsubChat = subscribeChatUpdates(refresh);

    return () => {
      isMounted = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubSync();
      unsubChat();
    };
  }, [updateCounts]);

  const handleManualSync = async () => {
    if (!isOnline || isSyncing) return;
    setIsSyncing(true);
    await syncEngine.triggerSync();
    await updateCounts();
    setIsSyncing(false);
  };

  return (
    <div className="flex items-center gap-2">
      {/* Statut Réseau */}
      <div
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
          isOnline
            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/60 dark:bg-emerald-950/75 dark:text-emerald-300 dark:border-emerald-700/60'
            : 'bg-amber-50 text-amber-800 border border-amber-200/60 dark:bg-amber-950/75 dark:text-amber-300 dark:border-amber-700/60'
        }`}
      >
        {isOnline ? (
          <>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <Wifi className="w-3 h-3" />
            <span className="text-[11px] hidden xs:inline">En ligne</span>
          </>
        ) : (
          <>
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            <WifiOff className="w-3 h-3" />
            <span className="text-[11px]">Hors-ligne</span>
          </>
        )}
      </div>

      {/* Éléments en attente de synchro */}
      {pendingCount > 0 && (
        <button
          type="button"
          onClick={handleManualSync}
          disabled={!isOnline || isSyncing}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold shadow-xs transition-all active:scale-95 ${
            isOnline
              ? 'bg-terracotta/10 text-terracotta border border-terracotta/30 hover:bg-terracotta/20 cursor-pointer dark:bg-terracotta/20 dark:text-[#F0A07E] dark:border-terracotta/40 dark:hover:bg-terracotta/30'
              : 'bg-sable/70 text-foret/70 border border-sable dark:bg-[#263A37] dark:text-[#B8C7C2] dark:border-[#354F4C]'
          }`}
          title={isOnline ? 'Cliquer pour synchroniser immédiatement' : 'Éléments stockés localement'}
        >
          <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin text-terracotta dark:text-[#F0A07E]' : ''}`} />
          <span>{pendingCount} en attente</span>
        </button>
      )}
    </div>
  );
}
