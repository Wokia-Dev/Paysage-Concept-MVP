import type {
  ChatChannelMemberRecord,
  ChatChannelRecord,
  ChatConversation,
  ChatMessage,
  ChatMessageRecord,
} from '../types/chat';
import type { Affectation, Chantier, Profile, UserRole } from '../types/database';
import { isSupervisorRole } from './formatters.ts';

export const MAIN_TEAM_CHANNEL_ID = 'e0000000-0000-4000-8000-000000000001';
export const EPOCH_ISO = '1970-01-01T00:00:00.000Z';

function getLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatTimeHHMM(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Formate l'horodatage d'un message dans un fil de discussion.
 */
export function formatChatMessageTime(isoOrDisplay: string, now = new Date()): string {
  const parsedMs = Date.parse(isoOrDisplay);
  if (!Number.isFinite(parsedMs)) {
    return isoOrDisplay;
  }

  const d = new Date(parsedMs);
  const todayKey = getLocalDayKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = getLocalDayKey(yesterday);
  const targetKey = getLocalDayKey(d);
  const hm = formatTimeHHMM(d);

  if (targetKey === todayKey) {
    return hm;
  }
  if (targetKey === yesterdayKey) {
    return `Hier ${hm}`;
  }
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}/${month} ${hm}`;
}

/**
 * Formate l'horodatage résumé sur une carte de canal.
 */
export function formatConversationTime(isoString?: string, now = new Date()): string {
  if (!isoString) return '';
  const parsedMs = Date.parse(isoString);
  if (!Number.isFinite(parsedMs)) return isoString;

  const diffMs = now.getTime() - parsedMs;
  if (diffMs >= 0 && diffMs < 60_000) {
    return "À l'instant";
  }

  const d = new Date(parsedMs);
  const todayKey = getLocalDayKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = getLocalDayKey(yesterday);
  const targetKey = getLocalDayKey(d);

  if (targetKey === todayKey) {
    return formatTimeHHMM(d);
  }
  if (targetKey === yesterdayKey) {
    return 'Hier';
  }

  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

/**
 * Retourne le libellé de séparateur de jour pour un groupe de messages.
 */
export function formatDaySeparatorLabel(isoString?: string, now = new Date()): string {
  if (!isoString) return "Aujourd'hui";
  const parsedMs = Date.parse(isoString);
  if (!Number.isFinite(parsedMs)) return "Aujourd'hui";

  const d = new Date(parsedMs);
  const todayKey = getLocalDayKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = getLocalDayKey(yesterday);
  const targetKey = getLocalDayKey(d);

  if (targetKey === todayKey) return "Aujourd'hui";
  if (targetKey === yesterdayKey) return 'Hier';

  try {
    const formatted = new Intl.DateTimeFormat('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(d);
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
  } catch {
    return targetKey;
  }
}

/**
 * Vérifie si l'utilisateur a accès à un canal donné (miroir client des règles RLS).
 */
export function canUserAccessChannel(
  channel: ChatChannelRecord,
  userId: string,
  userRole: UserRole | string,
  affectations: Affectation[],
  memberships: ChatChannelMemberRecord[]
): boolean {
  if (channel.category === 'equipe') {
    return true;
  }
  if (isSupervisorRole(userRole)) {
    return true;
  }
  if (memberships.some((m) => m.channel_id === channel.id && m.profile_id === userId)) {
    return true;
  }
  if (
    channel.chantier_id &&
    affectations.some((a) => a.chantier_id === channel.chantier_id && a.profile_id === userId)
  ) {
    return true;
  }
  return false;
}

/**
 * Calcule le nombre de messages non lus d'un canal.
 * Si l'utilisateur n'a pas encore de ligne last_read_at, fallback sur epoch (0),
 * comptant ainsi tous les messages existants d'autres auteurs comme non lus.
 */
export function computeUnreadCount(
  messages: ChatMessageRecord[],
  currentUserId: string,
  lastReadAt?: string | null
): number {
  const thresholdMs = lastReadAt ? Date.parse(lastReadAt) : Date.parse(EPOCH_ISO);
  const safeThreshold = Number.isFinite(thresholdMs) ? thresholdMs : 0;

  let unread = 0;
  for (const msg of messages) {
    if (msg.sender_id === currentUserId) continue;
    const msgMs = Date.parse(msg.created_at);
    if (Number.isFinite(msgMs) && msgMs > safeThreshold) {
      unread++;
    }
  }
  return unread;
}

/**
 * Résout un paramètre URL `?channel=` ou `?chantier=` vers l'ID de conversation correspondant.
 */
export function resolveChannelParam(
  conversations: ChatConversation[],
  param: string | null
): string | null {
  if (!param) return null;
  const normalized = param.trim().toLowerCase();
  if (!normalized) return null;

  const match = conversations.find(
    (c) =>
      c.id.toLowerCase() === normalized ||
      (typeof c.chantierId === 'string' && c.chantierId.toLowerCase() === normalized)
  );
  return match ? match.id : null;
}

export interface BuildChatConversationsInput {
  channels: ChatChannelRecord[];
  messages: ChatMessageRecord[];
  members: ChatChannelMemberRecord[];
  profiles: Profile[];
  affectations: Affectation[];
  chantiers?: Chantier[];
  currentUserId: string;
  currentUserRole: UserRole | string;
  filterByAccess?: boolean;
  now?: Date;
}

/**
 * Assemble et trie les conversations :
 * 1. Canal principal d'équipe ('equipe') toujours tout en haut en premier.
 * 2. Canaux par chantier actifs ('chantier' non archivés) triés par activité récente puis titre.
 * 3. Canaux par chantier terminés / archivés tout en bas, triés par activité récente puis titre.
 */
export function buildChatConversations(
  input: BuildChatConversationsInput
): ChatConversation[] {
  const {
    channels,
    messages,
    members,
    profiles,
    affectations,
    chantiers = [],
    currentUserId,
    currentUserRole,
    filterByAccess = false,
    now = new Date(),
  } = input;

  const chantierById = new Map<string, Chantier>();
  for (const ch of chantiers) {
    chantierById.set(ch.id, ch);
  }

  const profileNameMap = new Map<string, string>();
  for (const p of profiles) {
    const fullName = `${p.prenom} ${p.nom}`.trim();
    if (fullName) {
      profileNameMap.set(p.id, fullName);
    }
  }

  const memberByChannel = new Map<string, ChatChannelMemberRecord>();
  const memberIdsByChannel = new Map<string, Set<string>>();
  for (const m of members) {
    if (m.profile_id === currentUserId) {
      const existing = memberByChannel.get(m.channel_id);
      if (
        !existing ||
        (Date.parse(m.last_read_at) || 0) > (Date.parse(existing.last_read_at) || 0)
      ) {
        memberByChannel.set(m.channel_id, m);
      }
    }
    let set = memberIdsByChannel.get(m.channel_id);
    if (!set) {
      set = new Set<string>();
      memberIdsByChannel.set(m.channel_id, set);
    }
    set.add(m.profile_id);
  }

  const messagesByChannel = new Map<string, ChatMessageRecord[]>();
  for (const msg of messages) {
    let arr = messagesByChannel.get(msg.channel_id);
    if (!arr) {
      arr = [];
      messagesByChannel.set(msg.channel_id, arr);
    }
    arr.push(msg);
  }

  const supervisorCount = profiles.filter((p) => isSupervisorRole(p.role)).length;

  const visibleChannels = filterByAccess
    ? channels.filter((ch) =>
        canUserAccessChannel(ch, currentUserId, currentUserRole, affectations, members)
      )
    : channels;

  const conversations: ChatConversation[] = visibleChannels.map((ch) => {
    const rawMsgs = [...(messagesByChannel.get(ch.id) ?? [])].sort((a, b) => {
      const diff = (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0);
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    });

    const uiMessages: ChatMessage[] = rawMsgs.map((m) => {
      const isOutgoing = m.sender_id === currentUserId;
      const senderName = isOutgoing
        ? 'Moi'
        : profileNameMap.get(m.sender_id) || m.sender_name || 'Équipier';

      return {
        id: m.id,
        channelId: m.channel_id,
        senderId: m.sender_id,
        senderName,
        content: m.content,
        timestamp: formatChatMessageTime(m.created_at, now),
        createdAt: m.created_at,
        isOutgoing,
        synced: m.synced,
        error: m.error ?? null,
      };
    });

    const lastMsg = uiMessages[uiMessages.length - 1];
    const member = memberByChannel.get(ch.id);
    const unreadCount = computeUnreadCount(rawMsgs, currentUserId, member?.last_read_at);
    const hasPendingMessages = rawMsgs.some((m) => !m.synced);

    const subtitle = lastMsg
      ? `${lastMsg.isOutgoing ? 'Moi' : lastMsg.senderName} : ${lastMsg.content}`
      : ch.category === 'equipe'
        ? "Canal général de toute l'équipe"
        : 'Aucun message pour le moment';

    const time = lastMsg ? formatConversationTime(lastMsg.createdAt, now) : '';

    let participantsCount: number | undefined;
    if (ch.category === 'equipe') {
      participantsCount = profiles.length > 0 ? profiles.length : undefined;
    } else if (ch.chantier_id) {
      const participantIds = new Set<string>();
      for (const aff of affectations) {
        if (aff.chantier_id === ch.chantier_id) {
          participantIds.add(aff.profile_id);
        }
      }
      const explicitMembers = memberIdsByChannel.get(ch.id);
      if (explicitMembers) {
        for (const id of explicitMembers) participantIds.add(id);
      }
      const count = participantIds.size + (participantIds.size === 0 ? supervisorCount : 0);
      participantsCount = count > 0 ? count : undefined;
    }

    const linkedChantier = ch.chantier_id ? chantierById.get(ch.chantier_id) : undefined;
    const isArchived =
      ch.category === 'chantier' &&
      (Boolean(ch.is_archived) || linkedChantier?.statut === 'termine');
    const chantierStatut = linkedChantier?.statut ?? (isArchived ? 'termine' : undefined);

    return {
      id: ch.id,
      title: ch.title,
      category: ch.category,
      subtitle,
      time,
      unreadCount,
      chantierId: ch.chantier_id ?? null,
      chantierStatut,
      isArchived,
      participantsCount,
      lastMessageAt: lastMsg?.createdAt,
      hasPendingMessages,
      messages: uiMessages,
    };
  });

  // Tri strict : canal principal 'equipe' tout en haut, puis chantiers actifs, puis chantiers archivés tout en bas
  conversations.sort((a, b) => {
    if (a.category !== b.category) {
      return a.category === 'equipe' ? -1 : 1;
    }
    const aArchived = Boolean(a.isArchived);
    const bArchived = Boolean(b.isArchived);
    if (aArchived !== bArchived) {
      return aArchived ? 1 : -1;
    }
    const aMs = a.lastMessageAt ? Date.parse(a.lastMessageAt) || 0 : 0;
    const bMs = b.lastMessageAt ? Date.parse(b.lastMessageAt) || 0 : 0;
    if (aMs !== bMs) {
      return bMs - aMs;
    }
    return a.title.localeCompare(b.title, 'fr');
  });

  return conversations;
}

/**
 * Calcule le total des messages non lus sur l'ensemble des conversations.
 */
export function getTotalUnreadCount(conversations: ChatConversation[]): number {
  return conversations.reduce((sum, ch) => sum + (ch.unreadCount > 0 ? ch.unreadCount : 0), 0);
}
