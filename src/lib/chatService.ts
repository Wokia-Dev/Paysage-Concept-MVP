import type { RealtimeChannel } from '@supabase/supabase-js';
import { db } from './db.ts';
import { supabase } from './supabase.ts';
import { generateUUID } from './formatters.ts';
import { buildChatConversations, getTotalUnreadCount } from './chatUtils.ts';
import type {
  ChatChannelMemberRecord,
  ChatChannelRecord,
  ChatConversation,
  ChatMessageRecord,
} from '../types/chat';
import type { Chantier, UserRole } from '../types/database';

interface RemoteChatChannelRow {
  id: string;
  title: string;
  category: 'equipe' | 'chantier';
  chantier_id?: string | null;
  is_archived?: boolean;
  created_at?: string;
  updated_at?: string;
}

interface RemoteChatMemberRow {
  channel_id: string;
  profile_id: string;
  last_read_at: string;
}

interface RemoteChatMessageRow {
  id: string;
  channel_id: string;
  sender_id: string;
  content: string;
  created_at: string;
}

export interface SendMessageResult {
  record: ChatMessageRecord;
  synced: boolean;
  error?: string;
}

const chatListeners = new Set<() => void>();
let activeOpenChannel: { channelId: string; profileId: string; isDemo: boolean } | null = null;

let realtimeRefCount = 0;
let realtimeChannel: RealtimeChannel | null = null;
let realtimeProfileId: string | null = null;
let pullInFlight: Promise<void> | null = null;
let syncMessagesInFlight: Promise<{ success: number; failed: number; lastError?: string | null }> | null = null;

function isDemoStorageFlag(): boolean {
  return typeof localStorage !== 'undefined' && localStorage.getItem('paysage_is_demo') === 'true';
}

function isNavigatorOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

export function subscribeChatUpdates(listener: () => void): () => void {
  chatListeners.add(listener);
  return () => {
    chatListeners.delete(listener);
  };
}

export function notifyChatUpdates(): void {
  chatListeners.forEach((listener) => listener());
}

export function setActiveOpenChannel(
  ctx: { channelId: string; profileId: string; isDemo: boolean } | null
): void {
  activeOpenChannel = ctx;
}

async function safeLoadChantiers(): Promise<Chantier[]> {
  try {
    return await db.chantiers.toArray();
  } catch {
    return [];
  }
}

async function isChannelArchivedLocally(channelId: string): Promise<boolean> {
  try {
    const localChannel = await db.chat_channels.get(channelId);
    if (!localChannel || localChannel.category !== 'chantier') return false;
    if (localChannel.is_archived) return true;
    if (localChannel.chantier_id) {
      const linkedChantier = await db.chantiers.get(localChannel.chantier_id);
      return linkedChantier?.statut === 'termine';
    }
    return false;
  } catch {
    return false;
  }
}

async function reconcileLinkedChantiers(channels: ChatChannelRecord[]): Promise<void> {
  const chantierChannels = channels.filter(
    (ch): ch is ChatChannelRecord & { chantier_id: string } =>
      ch.category === 'chantier' && typeof ch.chantier_id === 'string' && ch.chantier_id.length > 0
  );
  if (chantierChannels.length === 0) return;

  try {
    const localChantiers = await safeLoadChantiers();
    const localById = new Map(localChantiers.map((c) => [c.id, c]));
    const mismatchedIds: string[] = [];

    for (const ch of chantierChannels) {
      const local = localById.get(ch.chantier_id);
      const channelArchived = Boolean(ch.is_archived);
      if (
        !local ||
        (local.statut === 'termine') !== channelArchived ||
        local.nom_client !== ch.title
      ) {
        mismatchedIds.push(ch.chantier_id);
      }
    }

    if (mismatchedIds.length === 0) return;

    try {
      const { data: remoteChantiers } = await supabase
        .from('chantiers')
        .select('*')
        .in('id', mismatchedIds);

      if (Array.isArray(remoteChantiers) && remoteChantiers.length > 0) {
        await db.chantiers.bulkPut(remoteChantiers as Chantier[]);
        return;
      }
    } catch {
      // Fallback local ci-dessous
    }

    for (const ch of chantierChannels) {
      if (!mismatchedIds.includes(ch.chantier_id)) continue;
      const local = localById.get(ch.chantier_id);
      if (!local) continue;
      const channelArchived = Boolean(ch.is_archived);
      if (!channelArchived && local.statut === 'termine') {
        await db.chantiers.update(ch.chantier_id, { statut: 'en_cours' }).catch(() => {});
      } else if (channelArchived && local.statut !== 'termine') {
        await db.chantiers.update(ch.chantier_id, { statut: 'termine' }).catch(() => {});
      }
    }
  } catch {
    // Ignore si Dexie indisponible
  }
}

async function resolveArchivedRejectionError(
  channelId: string,
  rawError: string
): Promise<string> {
  if (!/row-level security/i.test(rawError)) {
    return rawError;
  }

  try {
    const localChannel = await db.chat_channels.get(channelId);
    if (!localChannel || localChannel.category !== 'chantier') {
      return rawError;
    }

    if (localChannel.is_archived) {
      return 'Ce chantier est terminé : la discussion est archivée en lecture seule.';
    }

    if (isNavigatorOnline()) {
      const { data: remoteChannel } = await supabase
        .from('chat_channels')
        .select('id, is_archived')
        .eq('id', channelId)
        .maybeSingle();

      if (remoteChannel?.is_archived) {
        await db.chat_channels.update(channelId, { is_archived: true }).catch(() => {});
        return 'Ce chantier est terminé : la discussion est archivée en lecture seule.';
      }
    }
  } catch {
    // Garde l'erreur d'origine si impossible de vérifier
  }

  return rawError;
}

/**
 * Supprime un brouillon de message local non synchronisé (`!synced`).
 */
export async function deleteLocalChatMessage(messageId: string): Promise<void> {
  const existing = await db.chat_messages.get(messageId);
  if (!existing || existing.synced) return;
  await db.chat_messages.delete(messageId);
  notifyChatUpdates();
}

/**
 * Charge immédiatement les conversations assemblées depuis Dexie (offline-first).
 */
export async function loadLocalConversations(params: {
  profileId: string;
  role: UserRole | string;
  isDemo: boolean;
}): Promise<ChatConversation[]> {
  const [channels, messages, members, profiles, affectations, chantiers] = await Promise.all([
    db.chat_channels.toArray(),
    db.chat_messages.toArray(),
    db.chat_channel_members.toArray(),
    db.profiles.toArray(),
    db.affectations.toArray(),
    safeLoadChantiers(),
  ]);

  return buildChatConversations({
    channels,
    messages,
    members,
    profiles,
    affectations,
    chantiers,
    currentUserId: params.profileId,
    currentUserRole: params.role,
    filterByAccess: params.isDemo,
  });
}

/**
 * Calcule rapidement le compteur global de messages non lus depuis Dexie.
 */
export async function loadLocalTotalUnreadCount(params: {
  profileId: string;
  role: UserRole | string;
  isDemo: boolean;
}): Promise<number> {
  const conversations = await loadLocalConversations(params);
  return getTotalUnreadCount(conversations);
}

/**
 * Télécharge et réconcilie les canaux, statuts de lecture et messages depuis Supabase.
 * Ne fait rien en mode Démo locale ou hors-ligne.
 */
export async function pullRemoteChat(): Promise<void> {
  if (!isNavigatorOnline() || isDemoStorageFlag()) return;

  if (pullInFlight) {
    return pullInFlight;
  }

  pullInFlight = (async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.user || isDemoStorageFlag()) return;
      const userId = session.user.id;

      // 1. Canaux accessibles (filtrés par RLS)
      let remoteChannelIds: Set<string> | null = null;
      const { data: remoteChannels, error: chErr } = await supabase
        .from('chat_channels')
        .select('*');

      if (!chErr && Array.isArray(remoteChannels)) {
        if (isDemoStorageFlag()) return;
        const typedChannels: ChatChannelRecord[] = (remoteChannels as RemoteChatChannelRow[]).map(
          (ch) => ({
            id: ch.id,
            title: ch.title,
            category: ch.category,
            chantier_id: ch.chantier_id ?? null,
            is_archived: Boolean(ch.is_archived),
            created_at: ch.created_at,
            updated_at: ch.updated_at,
          })
        );
        remoteChannelIds = new Set(typedChannels.map((c) => c.id));
        const existingKeys = await db.chat_channels.toCollection().primaryKeys();
        const staleChannelIds = existingKeys.filter((id) => !remoteChannelIds!.has(id));
        if (staleChannelIds.length > 0) {
          await db.chat_channels.bulkDelete(staleChannelIds);
          const staleMsgIds = (await db.chat_messages.toArray())
            .filter((m) => staleChannelIds.includes(m.channel_id) && m.synced)
            .map((m) => m.id);
          if (staleMsgIds.length > 0) {
            await db.chat_messages.bulkDelete(staleMsgIds);
          }
        }
        if (typedChannels.length > 0) {
          await db.chat_channels.bulkPut(typedChannels);
          await reconcileLinkedChantiers(typedChannels);
        }
      }

      // 2. Statuts de lecture de l'utilisateur courant (réconciliation bidirectionnelle)
      const { data: remoteMembers, error: memErr } = await supabase
        .from('chat_channel_members')
        .select('channel_id, profile_id, last_read_at')
        .eq('profile_id', userId);

      if (!memErr && Array.isArray(remoteMembers)) {
        if (isDemoStorageFlag()) return;
        const remoteMemberChannelIds = new Set<string>();

        for (const rm of remoteMembers as RemoteChatMemberRow[]) {
          remoteMemberChannelIds.add(rm.channel_id);
          const localId = `${rm.channel_id}:${rm.profile_id}`;
          const local = await db.chat_channel_members.get(localId);
          const remoteMs = Date.parse(rm.last_read_at) || 0;
          const localMs = local ? Date.parse(local.last_read_at) || 0 : 0;

          if (local && localMs > remoteMs) {
            // Garde le last_read_at local le plus récent et le pousse vers Supabase
            await supabase.from('chat_channel_members').upsert(
              {
                channel_id: local.channel_id,
                profile_id: local.profile_id,
                last_read_at: local.last_read_at,
              },
              { onConflict: 'channel_id,profile_id' }
            );
          } else {
            await db.chat_channel_members.put({
              id: localId,
              channel_id: rm.channel_id,
              profile_id: rm.profile_id,
              last_read_at: rm.last_read_at,
            });
          }
        }

        // Pousse les lectures locales effectuées hors-ligne avant création de ligne distante
        const localMembers = (await db.chat_channel_members.toArray()).filter(
          (m) =>
            m.profile_id === userId &&
            !remoteMemberChannelIds.has(m.channel_id) &&
            (!remoteChannelIds || remoteChannelIds.has(m.channel_id))
        );
        for (const localMem of localMembers) {
          await supabase.from('chat_channel_members').upsert(
            {
              channel_id: localMem.channel_id,
              profile_id: localMem.profile_id,
              last_read_at: localMem.last_read_at,
            },
            { onConflict: 'channel_id,profile_id' }
          );
        }
      }

      // 3. Messages récents des canaux accessibles
      const { data: remoteMessages, error: msgErr } = await supabase
        .from('chat_messages')
        .select('id, channel_id, sender_id, content, created_at')
        .order('created_at', { ascending: false })
        .limit(500);

      if (!msgErr && Array.isArray(remoteMessages)) {
        if (isDemoStorageFlag()) return;
        const profiles = await db.profiles.toArray();
        const profileNameMap = new Map<string, string>(
          profiles.map((p) => [p.id, `${p.prenom} ${p.nom}`.trim()])
        );

        const typedRemote = remoteMessages as RemoteChatMessageRow[];
        const remoteMsgIds = new Set(typedRemote.map((m) => m.id));

        if (typedRemote.length < 500) {
          const syncedLocalStaleIds = (await db.chat_messages.toArray())
            .filter((m) => m.synced && !remoteMsgIds.has(m.id))
            .map((m) => m.id);
          if (syncedLocalStaleIds.length > 0) {
            await db.chat_messages.bulkDelete(syncedLocalStaleIds);
          }
        }

        const unsyncedIds = new Set(
          (await db.chat_messages.filter((m) => !m.synced).toArray()).map((m) => m.id)
        );

        const toPut: ChatMessageRecord[] = typedRemote
          .filter((m) => !unsyncedIds.has(m.id))
          .map((m) => ({
            id: m.id,
            channel_id: m.channel_id,
            sender_id: m.sender_id,
            sender_name: profileNameMap.get(m.sender_id) || undefined,
            content: m.content,
            created_at: m.created_at,
            synced: true,
            error: null,
          }));

        if (toPut.length > 0) {
          await db.chat_messages.bulkPut(toPut);
        }
      }

      notifyChatUpdates();
    } catch (err) {
      console.warn('Erreur lors de la synchronisation distante du chat:', err);
    } finally {
      pullInFlight = null;
    }
  })();

  return pullInFlight;
}

/**
 * Charge l'historique d'un canal spécifique depuis Supabase (utile à l'ouverture d'un fil).
 */
export async function pullChannelMessages(channelId: string): Promise<void> {
  if (!isNavigatorOnline() || isDemoStorageFlag()) return;

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.user) return;

    const { data, error } = await supabase
      .from('chat_messages')
      .select('id, channel_id, sender_id, content, created_at')
      .eq('channel_id', channelId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error || !Array.isArray(data)) return;

    const profiles = await db.profiles.toArray();
    const profileNameMap = new Map<string, string>(
      profiles.map((p) => [p.id, `${p.prenom} ${p.nom}`.trim()])
    );

    const unsyncedIds = new Set(
      (
        await db.chat_messages
          .where('channel_id')
          .equals(channelId)
          .filter((m) => !m.synced)
          .toArray()
      ).map((m) => m.id)
    );

    const toPut: ChatMessageRecord[] = (data as RemoteChatMessageRow[])
      .filter((m) => !unsyncedIds.has(m.id))
      .map((m) => ({
        id: m.id,
        channel_id: m.channel_id,
        sender_id: m.sender_id,
        sender_name: profileNameMap.get(m.sender_id) || undefined,
        content: m.content,
        created_at: m.created_at,
        synced: true,
        error: null,
      }));

    if (toPut.length > 0) {
      await db.chat_messages.bulkPut(toPut);
      notifyChatUpdates();
    }
  } catch (err) {
    console.warn('Erreur chargement messages canal:', err);
  }
}

/**
 * Marque un canal comme lu dans Dexie puis sur Supabase (si session authentifiée en ligne).
 */
export async function markChannelAsRead(params: {
  channelId: string;
  profileId: string;
  isDemo: boolean;
  latestMessageAt?: string;
}): Promise<void> {
  const latestMs = params.latestMessageAt ? Date.parse(params.latestMessageAt) || 0 : 0;
  const readAtIso = new Date(Math.max(Date.now(), latestMs)).toISOString();

  const memberRecord: ChatChannelMemberRecord = {
    id: `${params.channelId}:${params.profileId}`,
    channel_id: params.channelId,
    profile_id: params.profileId,
    last_read_at: readAtIso,
  };

  await db.chat_channel_members.put(memberRecord);
  notifyChatUpdates();

  if (params.isDemo || !isNavigatorOnline()) return;

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (session?.user?.id !== params.profileId) return;

    await supabase.from('chat_channel_members').upsert(
      {
        channel_id: params.channelId,
        profile_id: params.profileId,
        last_read_at: readAtIso,
      },
      { onConflict: 'channel_id,profile_id' }
    );
  } catch (err) {
    console.warn('Erreur mise à jour last_read_at Supabase:', err);
  }
}

const MAX_CHAT_MESSAGE_LENGTH = 4000;

async function persistRemoteChatMessage(msg: {
  id: string;
  channel_id: string;
  sender_id: string;
  content: string;
  created_at: string;
}): Promise<{ createdAt: string; error: string | null }> {
  const { data, error } = await supabase
    .from('chat_messages')
    .insert({
      id: msg.id,
      channel_id: msg.channel_id,
      sender_id: msg.sender_id,
      content: msg.content,
      created_at: msg.created_at,
    })
    .select('id, created_at')
    .single();

  if (!error) {
    return {
      createdAt: typeof data?.created_at === 'string' ? data.created_at : msg.created_at,
      error: null,
    };
  }

  const isDuplicate =
    error.code === '23505' || /duplicate key/i.test(error.message ?? '');
  if (isDuplicate) {
    try {
      const { data: existing } = await supabase
        .from('chat_messages')
        .select('id, created_at')
        .eq('id', msg.id)
        .maybeSingle();

      return {
        createdAt:
          typeof existing?.created_at === 'string' ? existing.created_at : msg.created_at,
        error: null,
      };
    } catch {
      return { createdAt: msg.created_at, error: null };
    }
  }

  return { createdAt: msg.created_at, error: error.message };
}

/**
 * Envoie un message de manière optimiste :
 * - Mode Démo : écrit immédiatement dans Dexie avec synced: true sans appeler Supabase.
 * - Session Supabase : écrit immédiatement dans Dexie (synced: false) puis tente l'insert Supabase.
 *   Si hors-ligne ou erreur réseau, le message reste en attente pour reprise par syncEngine.
 */
export async function sendMessage(params: {
  channelId: string;
  senderId: string;
  senderName: string;
  content: string;
  isDemo: boolean;
}): Promise<SendMessageResult> {
  const trimmed = params.content.trim();
  if (!trimmed) {
    throw new Error('Le message ne peut pas être vide.');
  }
  if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
    throw new Error(`Le message ne peut pas dépasser ${MAX_CHAT_MESSAGE_LENGTH} caractères.`);
  }

  if (await isChannelArchivedLocally(params.channelId)) {
    throw new Error('Ce chantier est terminé : la discussion est archivée en lecture seule.');
  }

  const nowIso = new Date().toISOString();
  const record: ChatMessageRecord = {
    id: generateUUID(),
    channel_id: params.channelId,
    sender_id: params.senderId,
    sender_name: params.senderName,
    content: trimmed,
    created_at: nowIso,
    synced: params.isDemo,
    error: null,
  };

  await db.chat_messages.put(record);
  await markChannelAsRead({
    channelId: params.channelId,
    profileId: params.senderId,
    isDemo: true,
    latestMessageAt: nowIso,
  });
  notifyChatUpdates();

  if (params.isDemo) {
    return { record, synced: true };
  }

  if (!isNavigatorOnline()) {
    return { record, synced: false };
  }

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.user || session.user.id !== params.senderId) {
      return {
        record,
        synced: false,
        error: 'Session Supabase requise pour synchroniser ce message.',
      };
    }

    const { createdAt, error } = await persistRemoteChatMessage(record);

    if (!error) {
      const syncedRecord: ChatMessageRecord = {
        ...record,
        created_at: createdAt,
        synced: true,
        error: null,
      };
      await db.chat_messages.put(syncedRecord);
      await markChannelAsRead({
        channelId: params.channelId,
        profileId: params.senderId,
        isDemo: false,
        latestMessageAt: syncedRecord.created_at,
      });
      notifyChatUpdates();
      return { record: syncedRecord, synced: true };
    }

    const friendlyError = await resolveArchivedRejectionError(params.channelId, error);
    const failedRecord: ChatMessageRecord = {
      ...record,
      synced: false,
      error: friendlyError,
    };
    await db.chat_messages.put(failedRecord);
    notifyChatUpdates();
    return { record: failedRecord, synced: false, error: friendlyError };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur réseau';
    await db.chat_messages.update(record.id, { error: message }).catch(() => {});
    notifyChatUpdates();
    return { record: { ...record, error: message }, synced: false, error: message };
  }
}

/**
 * Synchronise tous les messages locaux en attente (`!synced`) vers Supabase.
 */
export async function syncPendingChatMessages(): Promise<{
  success: number;
  failed: number;
  lastError?: string | null;
}> {
  if (!isNavigatorOnline() || isDemoStorageFlag()) {
    return { success: 0, failed: 0, lastError: null };
  }

  if (syncMessagesInFlight) {
    return syncMessagesInFlight;
  }

  syncMessagesInFlight = (async () => {
    try {
      const pending = (await db.chat_messages.filter((m) => !m.synced).toArray()).sort(
        (a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0)
      );

      if (pending.length === 0) {
        return { success: 0, failed: 0, lastError: null };
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.user) {
        return {
          success: 0,
          failed: pending.length,
          lastError: 'Session Supabase requise pour synchroniser les messages.',
        };
      }

      let success = 0;
      let failed = 0;
      let lastError: string | null = null;

      for (const msg of pending) {
        if (msg.sender_id !== session.user.id) {
          continue;
        }

        if (await isChannelArchivedLocally(msg.channel_id)) {
          const archivedError =
            'Ce chantier est terminé : la discussion est archivée en lecture seule.';
          lastError = archivedError;
          await db.chat_messages.update(msg.id, { error: archivedError }).catch(() => {});
          failed++;
          continue;
        }

        try {
          const { createdAt, error } = await persistRemoteChatMessage(msg);

          if (!error) {
            await db.chat_messages.put({
              ...msg,
              created_at: createdAt,
              synced: true,
              error: null,
            });
            success++;
          } else {
            const friendlyError = await resolveArchivedRejectionError(msg.channel_id, error);
            lastError = friendlyError;
            await db.chat_messages.update(msg.id, { error: friendlyError });
            failed++;
          }
        } catch (err) {
          const errorMsg = err instanceof Error ? err.message : 'Erreur réseau';
          lastError = errorMsg;
          await db.chat_messages.update(msg.id, { error: errorMsg }).catch(() => {});
          failed++;
        }
      }

      if (success > 0 || failed > 0) {
        notifyChatUpdates();
      }

      return { success, failed, lastError };
    } finally {
      syncMessagesInFlight = null;
    }
  })();

  return syncMessagesInFlight;
}

async function resolveProfileName(senderId: string): Promise<string | undefined> {
  const cached = await db.profiles.get(senderId);
  if (cached) {
    return `${cached.prenom} ${cached.nom}`.trim();
  }
  if (!isNavigatorOnline()) return undefined;

  try {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', senderId)
      .maybeSingle();

    if (data) {
      await db.profiles.put(data);
      return `${data.prenom} ${data.nom}`.trim();
    }
  } catch {
    // Fallback silencieux sur 'Équipier'
  }
  return undefined;
}

/**
 * Démarre un abonnement Realtime singleton (avec comptage de références) sur toute l'application.
 */
export function startRealtimeChat(profileId: string): () => void {
  if (!profileId || isDemoStorageFlag() || !isNavigatorOnline()) {
    return () => {};
  }

  if (realtimeChannel && realtimeProfileId !== profileId) {
    void supabase.removeChannel(realtimeChannel);
    realtimeChannel = null;
    realtimeProfileId = null;
    realtimeRefCount = 0;
  }

  realtimeRefCount++;

  if (!realtimeChannel) {
    realtimeProfileId = profileId;
    realtimeChannel = supabase
      .channel(`paysage-chat-realtime-${profileId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_messages' },
        async (payload) => {
          if (isDemoStorageFlag()) return;

          if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string } | undefined;
            if (oldRow?.id) {
              await db.chat_messages.delete(oldRow.id);
              notifyChatUpdates();
            }
            return;
          }

          if (payload.eventType !== 'INSERT' && payload.eventType !== 'UPDATE') return;

          const row = payload.new as RemoteChatMessageRow | undefined;
          if (!row?.id || !row.channel_id) return;

          const senderName = await resolveProfileName(row.sender_id);
          await db.chat_messages.put({
            id: row.id,
            channel_id: row.channel_id,
            sender_id: row.sender_id,
            sender_name: senderName,
            content: row.content,
            created_at: row.created_at,
            synced: true,
            error: null,
          });

          if (
            activeOpenChannel &&
            activeOpenChannel.channelId === row.channel_id &&
            activeOpenChannel.profileId === profileId
          ) {
            await markChannelAsRead({
              channelId: row.channel_id,
              profileId,
              isDemo: activeOpenChannel.isDemo,
              latestMessageAt: row.created_at,
            });
          } else {
            notifyChatUpdates();
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_channels' },
        async (payload) => {
          if (isDemoStorageFlag()) return;

          if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string } | undefined;
            if (oldRow?.id) {
              await db.chat_channels.delete(oldRow.id);
              const msgIds = (
                await db.chat_messages.where('channel_id').equals(oldRow.id).toArray()
              ).map((m) => m.id);
              if (msgIds.length > 0) {
                await db.chat_messages.bulkDelete(msgIds);
              }
              const memberIds = (
                await db.chat_channel_members.where('channel_id').equals(oldRow.id).toArray()
              ).map((m) => m.id);
              if (memberIds.length > 0) {
                await db.chat_channel_members.bulkDelete(memberIds);
              }
              notifyChatUpdates();
            }
            return;
          }

          const row = payload.new as RemoteChatChannelRow | undefined;
          if (row?.id) {
            const channelRecord: ChatChannelRecord = {
              id: row.id,
              title: row.title,
              category: row.category,
              chantier_id: row.chantier_id ?? null,
              is_archived: Boolean(row.is_archived),
              created_at: row.created_at,
              updated_at: row.updated_at,
            };
            await db.chat_channels.put(channelRecord);
            await reconcileLinkedChantiers([channelRecord]);
            notifyChatUpdates();
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chat_channel_members',
          filter: `profile_id=eq.${profileId}`,
        },
        async (payload) => {
          if (isDemoStorageFlag()) return;

          const row = payload.new as RemoteChatMemberRow | undefined;
          if (!row?.channel_id || !row.profile_id) return;
          const localId = `${row.channel_id}:${row.profile_id}`;
          const local = await db.chat_channel_members.get(localId);
          const remoteMs = Date.parse(row.last_read_at) || 0;
          const localMs = local ? Date.parse(local.last_read_at) || 0 : 0;
          if (!local || remoteMs >= localMs) {
            await db.chat_channel_members.put({
              id: localId,
              channel_id: row.channel_id,
              profile_id: row.profile_id,
              last_read_at: row.last_read_at,
            });
            notifyChatUpdates();
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void pullRemoteChat().then(() => syncPendingChatMessages());
        }
      });
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    realtimeRefCount = Math.max(0, realtimeRefCount - 1);
    if (realtimeRefCount === 0 && realtimeChannel) {
      void supabase.removeChannel(realtimeChannel);
      realtimeChannel = null;
      realtimeProfileId = null;
    }
  };
}
