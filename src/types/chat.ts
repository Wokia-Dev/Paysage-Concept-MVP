import type { ChantierStatut } from './database';

export type ChannelCategory = 'equipe' | 'chantier';

export type FilterCategory = 'tous' | ChannelCategory;

export interface ChatChannelRecord {
  id: string;
  title: string;
  category: ChannelCategory;
  chantier_id?: string | null;
  is_archived?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ChatChannelMemberRecord {
  id: string; // `${channel_id}:${profile_id}`
  channel_id: string;
  profile_id: string;
  last_read_at: string; // ISO 8601
}

export interface ChatMessageRecord {
  id: string;
  channel_id: string;
  sender_id: string;
  sender_name?: string;
  content: string;
  created_at: string; // ISO 8601
  synced: boolean;
  error?: string | null;
}

export interface ChatMessage {
  id: string;
  channelId?: string;
  senderId: string;
  senderName: string;
  content: string;
  timestamp: string;
  createdAt?: string;
  isOutgoing: boolean;
  synced?: boolean;
  error?: string | null;
  avatar?: string;
}

export interface ChatConversation {
  id: string;
  title: string;
  category: ChannelCategory;
  subtitle: string;
  time: string;
  unreadCount: number;
  chantierId?: string | null;
  chantierStatut?: ChantierStatut;
  isArchived?: boolean;
  participantsCount?: number;
  lastMessageAt?: string;
  hasPendingMessages?: boolean;
  messages: ChatMessage[];
}
