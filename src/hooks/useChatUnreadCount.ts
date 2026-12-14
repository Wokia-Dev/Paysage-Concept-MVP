import { useEffect, useState } from 'react';
import type { Profile } from '../types/database';
import {
  loadLocalTotalUnreadCount,
  pullRemoteChat,
  startRealtimeChat,
  subscribeChatUpdates,
} from '../lib/chatService';
import { syncEngine } from '../lib/sync';

/**
 * Maintient le compteur global de messages non lus en temps réel sur toute l'application.
 * En mode Démo locale (isDemo === true), lit uniquement Dexie sans appeler Supabase.
 */
export function useChatUnreadCount(
  profile: Profile | null,
  isDemo: boolean,
  isOnline: boolean
): number {
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!profile) return;

    let isMounted = true;

    const refreshCount = () => {
      void loadLocalTotalUnreadCount({
        profileId: profile.id,
        role: profile.role,
        isDemo,
      })
        .then((count) => {
          if (isMounted) setUnreadCount(count);
        })
        .catch(() => {});
    };

    refreshCount();

    const unsubChat = subscribeChatUpdates(refreshCount);
    const unsubSync = syncEngine.subscribe(refreshCount);

    let stopRealtime = () => {};
    if (!isDemo && isOnline) {
      stopRealtime = startRealtimeChat(profile.id);
      void pullRemoteChat();
    }

    return () => {
      isMounted = false;
      unsubChat();
      unsubSync();
      stopRealtime();
    };
  }, [profile, isDemo, isOnline]);

  return profile ? unreadCount : 0;
}
