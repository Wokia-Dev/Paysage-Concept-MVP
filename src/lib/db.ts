import Dexie, { type Table } from 'dexie';
import type {
  Chantier,
  Affectation,
  Profile,
  PointageLocal,
  ChantierDocument,
} from '../types/database';
import type {
  ChatChannelMemberRecord,
  ChatChannelRecord,
  ChatMessageRecord,
} from '../types/chat';
import { getTodayDateString } from './dates.ts';
import { CHANTIER_IDS, PROFILE_IDS } from './seedIds.ts';

export { getTodayDateString, CHANTIER_IDS, PROFILE_IDS };

export class PaysageDatabase extends Dexie {
  pointages!: Table<PointageLocal, string>;
  chantiers!: Table<Chantier, string>;
  affectations!: Table<Affectation, string>;
  profiles!: Table<Profile, string>;
  chat_channels!: Table<ChatChannelRecord, string>;
  chat_messages!: Table<ChatMessageRecord, string>;
  chat_channel_members!: Table<ChatChannelMemberRecord, string>;
  chantier_documents!: Table<ChantierDocument, string>;

  constructor() {
    super('PaysageConceptDB');
    this.version(1).stores({
      pointages: 'id, profile_id, chantier_id, type, horodatage, synced',
      chantiers: 'id, statut',
      affectations: 'id, chantier_id, profile_id, date_intervention',
      profiles: 'id, role',
    });

    this.version(2)
      .stores({
        pointages: 'id, profile_id, chantier_id, date, [profile_id+date], synchronise_le, synced',
        chantiers: 'id, statut',
        affectations: 'id, chantier_id, profile_id, date_intervention',
        profiles: 'id, role',
      })
      .upgrade(async (tx) => {
        await tx.table('pointages').clear();
      });

    this.version(3).stores({
      pointages: 'id, profile_id, chantier_id, date, [profile_id+date], synchronise_le, synced',
      chantiers: 'id, statut',
      affectations: 'id, chantier_id, profile_id, date_intervention',
      profiles: 'id, role',
      chat_channels: 'id, category, chantier_id',
      chat_messages: 'id, channel_id, sender_id, created_at, [channel_id+created_at], synced',
      chat_channel_members: 'id, channel_id, profile_id, [channel_id+profile_id]',
    });

    this.version(4).stores({
      pointages: 'id, profile_id, chantier_id, date, [profile_id+date], synchronise_le, synced',
      chantiers: 'id, statut',
      affectations: 'id, chantier_id, profile_id, date_intervention',
      profiles: 'id, role',
      chat_channels: 'id, category, chantier_id',
      chat_messages: 'id, channel_id, sender_id, created_at, [channel_id+created_at], synced',
      chat_channel_members: 'id, channel_id, profile_id, [channel_id+profile_id]',
      chantier_documents: 'id, chantier_id, uploaded_by, created_at, [chantier_id+created_at]',
    });
  }
}

export const db = new PaysageDatabase();

/**
 * Purge l'intégralité des données métier personnelles stockées localement dans IndexedDB.
 * Appelée lors de la déconnexion ou d'une révocation de session pour protéger les appareils partagés.
 */
export async function clearAllLocalData(): Promise<void> {
  if (typeof indexedDB === 'undefined') {
    return;
  }
  await Promise.all([
    db.pointages.clear().catch(() => {}),
    db.chantiers.clear().catch(() => {}),
    db.affectations.clear().catch(() => {}),
    db.profiles.clear().catch(() => {}),
    db.chat_messages.clear().catch(() => {}),
    db.chat_channel_members.clear().catch(() => {}),
    db.chat_channels.clear().catch(() => {}),
    db.chantier_documents.clear().catch(() => {}),
  ]);
}
