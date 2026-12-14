import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import type { ChatConversation } from '../types/chat';
import {
  deleteLocalChatMessage,
  loadLocalConversations,
  markChannelAsRead,
  pullChannelMessages,
  pullRemoteChat,
  sendMessage,
  setActiveOpenChannel,
  startRealtimeChat,
  subscribeChatUpdates,
  syncPendingChatMessages,
} from '../lib/chatService';
import { resolveChannelParam } from '../lib/chatUtils';
import { syncEngine } from '../lib/sync';

export function useChat() {
  const { profile, role, isDemo, isOnline } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const deepLinkParam = searchParams.get('channel') || searchParams.get('chantier');
  const activeConvIdRef = useRef<string | null>(null);
  const activeConvWasPendingRef = useRef(false);

  // Lecture immédiate depuis Dexie + abonnement mises à jour + Realtime Supabase
  useEffect(() => {
    if (!profile) return;

    let isMounted = true;
    const fetchLocal = () => {
      void loadLocalConversations({
        profileId: profile.id,
        role,
        isDemo,
      })
        .then((list) => {
          if (!isMounted) return;
          setConversations(list);
          setLoading(false);

          const currentId = activeConvIdRef.current;
          if (currentId) {
            const active = list.find((c) => c.id === currentId);
            const isPending = Boolean(active?.hasPendingMessages);
            if (activeConvWasPendingRef.current && !isPending) {
              setSendError(null);
            }
            activeConvWasPendingRef.current = isPending;
          }
        })
        .catch((err) => {
          console.warn('Erreur chargement conversations Dexie:', err);
          if (isMounted) setLoading(false);
        });
    };

    fetchLocal();

    const unsubChat = subscribeChatUpdates(fetchLocal);
    const unsubSync = syncEngine.subscribe(fetchLocal);

    let stopRealtime = () => {};
    if (!isDemo && isOnline) {
      stopRealtime = startRealtimeChat(profile.id);
      void pullRemoteChat().then(() => syncPendingChatMessages());
    }

    return () => {
      isMounted = false;
      unsubChat();
      unsubSync();
      stopRealtime();
    };
  }, [profile, role, isDemo, isOnline]);

  const effectiveConversationId = useMemo(() => {
    if (selectedConversationId) return selectedConversationId;
    if (!deepLinkParam || conversations.length === 0) return null;
    return resolveChannelParam(conversations, deepLinkParam);
  }, [selectedConversationId, deepLinkParam, conversations]);

  const activeConversation = useMemo(() => {
    if (!effectiveConversationId) return null;
    return conversations.find((c) => c.id === effectiveConversationId) || null;
  }, [conversations, effectiveConversationId]);

  const conversationsRef = useRef(conversations);
  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  const equipeChannels = useMemo(
    () => conversations.filter((c) => c.category === 'equipe'),
    [conversations]
  );

  const chantierChannels = useMemo(
    () => conversations.filter((c) => c.category === 'chantier' && !c.isArchived),
    [conversations]
  );

  const archivedChantierChannels = useMemo(
    () => conversations.filter((c) => c.category === 'chantier' && Boolean(c.isArchived)),
    [conversations]
  );

  // Suivi du canal ouvert : charge l'historique distant et maintient activeOpenChannel
  useEffect(() => {
    if (!profile || !effectiveConversationId) {
      setActiveOpenChannel(null);
      return;
    }

    setActiveOpenChannel({
      channelId: effectiveConversationId,
      profileId: profile.id,
      isDemo,
    });

    if (!isDemo && isOnline) {
      void pullChannelMessages(effectiveConversationId);
    }

    return () => {
      setActiveOpenChannel(null);
    };
  }, [effectiveConversationId, profile, isDemo, isOnline]);

  const activeConvId = activeConversation?.id ?? null;
  const activeConvUnreadCount = activeConversation?.unreadCount ?? 0;
  const activeConvLastMessageAt = activeConversation?.lastMessageAt;
  const activeConvHasPending = activeConversation?.hasPendingMessages ?? false;

  useEffect(() => {
    activeConvIdRef.current = activeConvId;
    activeConvWasPendingRef.current = activeConvHasPending;
  }, [activeConvId, activeConvHasPending]);

  // Marque automatiquement comme lu dès que la conversation ouverte contient des messages non lus
  useEffect(() => {
    if (!profile || !activeConvId || activeConvUnreadCount <= 0) return;

    void markChannelAsRead({
      channelId: activeConvId,
      profileId: profile.id,
      isDemo,
      latestMessageAt: activeConvLastMessageAt,
    });
  }, [profile, isDemo, activeConvId, activeConvUnreadCount, activeConvLastMessageAt]);

  const handleSelectConversation = useCallback(
    (id: string) => {
      setSendError(null);
      setSelectedConversationId(id);
      if (profile) {
        const conv = conversationsRef.current.find((c) => c.id === id);
        void markChannelAsRead({
          channelId: id,
          profileId: profile.id,
          isDemo,
          latestMessageAt: conv?.lastMessageAt,
        });
      }
    },
    [profile, isDemo]
  );

  const handleBackFromRoom = useCallback(() => {
    setSelectedConversationId(null);
    setSendError(null);
    if (searchParams.get('channel') || searchParams.get('chantier')) {
      const next = new URLSearchParams(searchParams);
      next.delete('channel');
      next.delete('chantier');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleSendMessage = useCallback(
    async (conversationId: string, content: string) => {
      if (!profile) return;
      const targetConv = conversationsRef.current.find((c) => c.id === conversationId);
      if (targetConv?.isArchived) {
        setSendError('Ce chantier est terminé : la discussion est archivée en lecture seule.');
        return;
      }
      setSendError(null);
      try {
        const senderName = `${profile.prenom} ${profile.nom}`.trim() || 'Moi';
        const res = await sendMessage({
          channelId: conversationId,
          senderId: profile.id,
          senderName,
          content,
          isDemo,
        });
        if (!res.synced && res.error) {
          setSendError(res.error);
        }
      } catch (err) {
        setSendError(err instanceof Error ? err.message : "Erreur lors de l'envoi du message");
      }
    },
    [profile, isDemo]
  );

  const handleRetrySync = useCallback(async () => {
    if (isDemo || !isOnline) return;
    setSendError(null);
    const res = await syncPendingChatMessages();
    if (res.failed > 0) {
      setSendError(res.lastError || 'Impossible de synchroniser certains messages.');
    }
  }, [isDemo, isOnline]);

  const handleDiscardMessage = useCallback(async (messageId: string) => {
    setSendError(null);
    await deleteLocalChatMessage(messageId);
  }, []);

  return {
    conversations,
    equipeChannels,
    chantierChannels,
    archivedChantierChannels,
    activeConversation,
    loading,
    isDemo,
    isOnline,
    sendError,
    handleSelectConversation,
    handleBackFromRoom,
    handleSendMessage,
    handleRetrySync,
    handleDiscardMessage,
  };
}
