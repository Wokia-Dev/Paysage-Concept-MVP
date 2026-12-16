import Dexie, { type Table } from 'dexie';
import type { Chantier, Affectation, Profile, PointageLocal, ChantierDocument } from '../types/database';
import type {
  ChatChannelMemberRecord,
  ChatChannelRecord,
  ChatMessageRecord,
} from '../types/chat';
import { getTodayDateString } from './dates.ts';
import { CHANTIER_IDS, DEMO_CHANNEL_IDS, PROFILE_IDS } from './seedIds.ts';
import { generateDemoChatSeed } from '../data/mockChannels.ts';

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

export const INITIAL_PROFILES: Profile[] = [
  {
    id: PROFILE_IDS.JEAN,
    nom: 'Dupont',
    prenom: 'Jean',
    role: 'ouvrier',
    telephone: '06 12 34 56 78',
    email: 'jean.dupont@paysageconcept.fr',
    heures_contrat_hebdo: 35,
    is_active: true,
  },
  {
    id: PROFILE_IDS.MARC,
    nom: 'Vasseur',
    prenom: 'Marc',
    role: 'chef_equipe',
    telephone: '06 98 76 54 32',
    email: 'marc.vasseur@paysageconcept.fr',
    heures_contrat_hebdo: 39,
    is_active: true,
  },
  {
    id: PROFILE_IDS.THOMAS,
    nom: 'Bernard',
    prenom: 'Thomas',
    role: 'ouvrier',
    telephone: '06 45 67 89 01',
    email: 'thomas.bernard@paysageconcept.fr',
    heures_contrat_hebdo: 35,
    is_active: true,
  },
  {
    id: PROFILE_IDS.LUCAS,
    nom: 'Moreau',
    prenom: 'Lucas',
    role: 'apprenti',
    telephone: '06 23 45 67 89',
    email: 'lucas.moreau@paysageconcept.fr',
    heures_contrat_hebdo: 35,
    is_active: true,
  },
  {
    id: PROFILE_IDS.ANTOINE,
    nom: 'Petit',
    prenom: 'Antoine',
    role: 'stagiaire',
    telephone: '06 34 56 78 90',
    email: 'antoine.petit@paysageconcept.fr',
    heures_contrat_hebdo: 35,
    is_active: true,
  },
  {
    id: PROFILE_IDS.ADMIN,
    nom: 'Martin',
    prenom: 'Claire',
    role: 'admin',
    telephone: '06 10 20 30 40',
    email: 'claire.martin@paysageconcept.fr',
    heures_contrat_hebdo: 35,
    is_active: true,
  },
];

export const INITIAL_CHANTIERS: Chantier[] = [
  {
    id: CHANTIER_IDS.LAURENT,
    nom_client: 'Villa Laurent - Jardin Zen & Terrasse Bois',
    adresse: "14 Chemin des Côtes, 69370 Saint-Didier-au-Mont-d'Or",
    statut: 'en_cours',
    date_debut: getTodayDateString(-3),
    date_fin: getTodayDateString(12),
    description: "Pose d'enrochements en granit, plantation d'érables du Japon et réalisation d'une terrasse en bois ipé de 45m². Prévoir motoculteur et mini-pelle.",
    latitude: 45.8166,
    longitude: 4.7983,
    contact_client: 'M. Philippe Laurent',
    telephone_client: '06 70 12 34 56',
  },
  {
    id: CHANTIER_IDS.CEDRES,
    nom_client: 'Résidence Les Cèdres - Taille & Engazonnement',
    adresse: '28 Avenue du Général Leclerc, 69300 Caluire-et-Cuire',
    statut: 'en_cours',
    date_debut: getTodayDateString(-2),
    date_fin: getTodayDateString(4),
    description: 'Rabattage de haie de thuyas sur 120m linéaires, broyage et évacuation des végétaux, préparation du sol et engazonnement rustique.',
    latitude: 45.7952,
    longitude: 4.8489,
    contact_client: 'Syndic Nexity - Mme Petit',
    telephone_client: '04 78 00 11 22',
  },
  {
    id: CHANTIER_IDS.BEAUVALLON,
    nom_client: 'Domaine Beauvallon - Arrosage & Massifs',
    adresse: '5 Rue des Écureuils, 69570 Dardilly',
    statut: 'en_attente',
    date_debut: getTodayDateString(4),
    date_fin: getTodayDateString(14),
    description: "Tranchées légères pour arrosage automatique Rain Bird 4 zones, raccordement électrovannes et plantations de 350 vivaces mellifères avec paillage chanvre.",
    latitude: 45.8055,
    longitude: 4.7521,
    contact_client: 'Mme Claire Beauvallon',
    telephone_client: '06 88 99 00 11',
  },
  {
    id: CHANTIER_IDS.TECHLID,
    nom_client: "Parc Techlid - Bassin d'agrément & Pavage",
    adresse: '120 Allée des Chênes, 69760 Limonest',
    statut: 'en_cours',
    date_debut: getTodayDateString(-1),
    date_fin: getTodayDateString(9),
    description: "Pavage carrossable en dalles grès cérame, création d'un bassin d'ornement avec cascade filtrée et plantations aquatiques.",
    latitude: 45.8360,
    longitude: 4.7730,
    contact_client: 'Techlid Entreprises - M. Voisin',
    telephone_client: '04 72 18 50 00',
  },
  {
    id: CHANTIER_IDS.FONTAINE,
    nom_client: 'Jardin Fontaine - Muret Pierre & Haie',
    adresse: '8 Impasse des Tilleuls, 69270 Fontaines-sur-Saône',
    statut: 'termine',
    date_debut: getTodayDateString(-14),
    date_fin: getTodayDateString(-4),
    description: 'Réfection de muret en pierre sèche et plantation de haie champêtre variée. Chantier réceptionné avec le client.',
    latitude: 45.8358,
    longitude: 4.8467,
    contact_client: 'Mme Sophie Fontaine',
    telephone_client: '06 55 44 33 22',
  },
];

/**
 * Génère le planning pour 1 bonne semaine (7 jours de J-1 à J+5)
 */
export function generateInitialAffectations(): Affectation[] {
  const affs: Affectation[] = [];
  let counter = 1;

  const add = (chantierId: string, profileId: string, dayOffset: number) => {
    const dateStr = getTodayDateString(dayOffset);
    affs.push({
      id: `a1000000-0000-4000-8000-${String(counter++).padStart(12, '0')}`,
      chantier_id: chantierId,
      profile_id: profileId,
      date_intervention: dateStr,
    });
  };

  // Chantier terminé (J-5) pour l'historique et la section archivée du chat démo
  add(CHANTIER_IDS.FONTAINE, PROFILE_IDS.JEAN, -5);
  add(CHANTIER_IDS.FONTAINE, PROFILE_IDS.MARC, -5);

  // Hier (J-1)
  add(CHANTIER_IDS.LAURENT, PROFILE_IDS.JEAN, -1);
  add(CHANTIER_IDS.LAURENT, PROFILE_IDS.THOMAS, -1);
  add(CHANTIER_IDS.CEDRES, PROFILE_IDS.LUCAS, -1);
  add(CHANTIER_IDS.CEDRES, PROFILE_IDS.ANTOINE, -1);
  add(CHANTIER_IDS.CEDRES, PROFILE_IDS.MARC, -1);

  // Aujourd'hui (J)
  add(CHANTIER_IDS.LAURENT, PROFILE_IDS.JEAN, 0);
  add(CHANTIER_IDS.LAURENT, PROFILE_IDS.THOMAS, 0);
  add(CHANTIER_IDS.LAURENT, PROFILE_IDS.MARC, 0);
  add(CHANTIER_IDS.CEDRES, PROFILE_IDS.LUCAS, 0);
  add(CHANTIER_IDS.CEDRES, PROFILE_IDS.ANTOINE, 0);

  // Demain (J+1)
  add(CHANTIER_IDS.LAURENT, PROFILE_IDS.JEAN, 1);
  add(CHANTIER_IDS.LAURENT, PROFILE_IDS.THOMAS, 1);
  add(CHANTIER_IDS.LAURENT, PROFILE_IDS.MARC, 1);
  add(CHANTIER_IDS.TECHLID, PROFILE_IDS.LUCAS, 1);
  add(CHANTIER_IDS.TECHLID, PROFILE_IDS.ANTOINE, 1);

  // J+2
  add(CHANTIER_IDS.LAURENT, PROFILE_IDS.JEAN, 2);
  add(CHANTIER_IDS.LAURENT, PROFILE_IDS.THOMAS, 2);
  add(CHANTIER_IDS.CEDRES, PROFILE_IDS.MARC, 2);
  add(CHANTIER_IDS.TECHLID, PROFILE_IDS.LUCAS, 2);
  add(CHANTIER_IDS.TECHLID, PROFILE_IDS.ANTOINE, 2);

  // J+3
  add(CHANTIER_IDS.LAURENT, PROFILE_IDS.JEAN, 3);
  add(CHANTIER_IDS.TECHLID, PROFILE_IDS.THOMAS, 3);
  add(CHANTIER_IDS.TECHLID, PROFILE_IDS.LUCAS, 3);
  add(CHANTIER_IDS.TECHLID, PROFILE_IDS.MARC, 3);
  add(CHANTIER_IDS.CEDRES, PROFILE_IDS.ANTOINE, 3);

  // J+4
  add(CHANTIER_IDS.LAURENT, PROFILE_IDS.JEAN, 4);
  add(CHANTIER_IDS.LAURENT, PROFILE_IDS.MARC, 4);
  add(CHANTIER_IDS.TECHLID, PROFILE_IDS.THOMAS, 4);
  add(CHANTIER_IDS.TECHLID, PROFILE_IDS.LUCAS, 4);
  add(CHANTIER_IDS.BEAUVALLON, PROFILE_IDS.ANTOINE, 4);

  // J+5
  add(CHANTIER_IDS.BEAUVALLON, PROFILE_IDS.JEAN, 5);
  add(CHANTIER_IDS.BEAUVALLON, PROFILE_IDS.ANTOINE, 5);
  add(CHANTIER_IDS.BEAUVALLON, PROFILE_IDS.MARC, 5);
  add(CHANTIER_IDS.TECHLID, PROFILE_IDS.THOMAS, 5);
  add(CHANTIER_IDS.TECHLID, PROFILE_IDS.LUCAS, 5);

  return affs;
}

/**
 * Génère des déclarations d'heures de test avec plages horaires (heure_debut, heure_fin).
 */
export function generateSamplePointages(): PointageLocal[] {
  const yesterday = getTodayDateString(-1);
  const today = getTodayDateString(0);
  const now = new Date().toISOString();

  return [
    // Hier
    {
      id: 'pt-sample-jean-hier',
      profile_id: PROFILE_IDS.JEAN,
      chantier_id: CHANTIER_IDS.LAURENT,
      date: yesterday,
      heure_debut: '08:00',
      heure_fin: '16:30',
      heures_totales: 8.0,
      temps_pause: 0.5,
      heures_sup: 1.0,
      synchronise_le: now,
      synced: true,
      error: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'pt-sample-marc-hier',
      profile_id: PROFILE_IDS.MARC,
      chantier_id: CHANTIER_IDS.LAURENT,
      date: yesterday,
      heure_debut: '07:30',
      heure_fin: '17:00',
      heures_totales: 9.0,
      temps_pause: 0.5,
      heures_sup: 2.0,
      synchronise_le: now,
      synced: true,
      error: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'pt-sample-thomas-hier',
      profile_id: PROFILE_IDS.THOMAS,
      chantier_id: CHANTIER_IDS.LAURENT,
      date: yesterday,
      heure_debut: '08:00',
      heure_fin: '15:30',
      heures_totales: 7.0,
      temps_pause: 0.5,
      heures_sup: 0.0,
      synchronise_le: now,
      synced: true,
      error: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'pt-sample-lucas-hier',
      profile_id: PROFILE_IDS.LUCAS,
      chantier_id: CHANTIER_IDS.CEDRES,
      date: yesterday,
      heure_debut: '08:00',
      heure_fin: '16:30',
      heures_totales: 8.0,
      temps_pause: 0.5,
      heures_sup: 1.0,
      synchronise_le: now,
      synced: true,
      error: null,
      created_at: now,
      updated_at: now,
    },
    // Aujourd'hui (Thomas & Lucas ont déjà pointé, Jean est non pointé pour tester la saisie neuve)
    {
      id: 'pt-sample-thomas-today',
      profile_id: PROFILE_IDS.THOMAS,
      chantier_id: CHANTIER_IDS.LAURENT,
      date: today,
      heure_debut: '08:00',
      heure_fin: '15:30',
      heures_totales: 7.0,
      temps_pause: 0.5,
      heures_sup: 0.0,
      synchronise_le: now,
      synced: true,
      error: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'pt-sample-lucas-today',
      profile_id: PROFILE_IDS.LUCAS,
      chantier_id: CHANTIER_IDS.CEDRES,
      date: today,
      heure_debut: '07:30',
      heure_fin: '16:30',
      heures_totales: 8.5,
      temps_pause: 0.5,
      heures_sup: 1.5,
      synchronise_le: now,
      synced: true,
      error: null,
      created_at: now,
      updated_at: now,
    },
  ];
}

/**
 * Initialise ou recharge le jeu de pointages d'exemple pour le dev.
 */
export async function seedSamplePointages(): Promise<void> {
  const samples = generateSamplePointages();
  await db.pointages.bulkPut(samples);
}

/**
 * Initialise le cache local Dexie si la base est vide.
 */
export async function ensureSeedData() {
  const chantiersCount = await db.chantiers.count();
  if (chantiersCount === 0 || !(await db.chantiers.get(CHANTIER_IDS.LAURENT))) {
    await db.chantiers.bulkPut(INITIAL_CHANTIERS);
  } else if (!(await db.chantiers.get(CHANTIER_IDS.FONTAINE))) {
    const fontaineChantier = INITIAL_CHANTIERS.find((c) => c.id === CHANTIER_IDS.FONTAINE);
    if (fontaineChantier) {
      await db.chantiers.put(fontaineChantier);
      const fontaineAffs = generateInitialAffectations().filter(
        (a) => a.chantier_id === CHANTIER_IDS.FONTAINE
      );
      if (fontaineAffs.length > 0) {
        await db.affectations.bulkPut(fontaineAffs);
      }
    }
  }

  const profilesCount = await db.profiles.count();
  if (profilesCount === 0 || !(await db.profiles.get(PROFILE_IDS.JEAN))) {
    await db.profiles.bulkPut(INITIAL_PROFILES);
  }

  const hasDemoChannels = Boolean(await db.chat_channels.get(DEMO_CHANNEL_IDS.LAURENT));
  const affectationsCount = await db.affectations.count();
  if (affectationsCount === 0 || !hasDemoChannels) {
    await db.affectations.bulkPut(generateInitialAffectations());
  }

  const chatChannelsCount = await db.chat_channels.count();
  if (chatChannelsCount === 0 || !hasDemoChannels) {
    if (chatChannelsCount > 0 && !hasDemoChannels) {
      // Transition depuis une session réelle vers la Démo : nettoie les canaux et messages distants synchronisés
      const demoChannelIdSet = new Set(Object.values(DEMO_CHANNEL_IDS));
      const allChannelKeys = await db.chat_channels.toCollection().primaryKeys();
      const nonDemoKeys = allChannelKeys.filter((id) => !demoChannelIdSet.has(id));
      if (nonDemoKeys.length > 0) {
        await db.chat_channels.bulkDelete(nonDemoKeys);
      }
      const syncedMsgs = (await db.chat_messages.toArray())
        .filter((m) => m.synced)
        .map((m) => m.id);
      if (syncedMsgs.length > 0) {
        await db.chat_messages.bulkDelete(syncedMsgs);
      }
      // Isole le cache local des documents chantier lors du passage en mode Démo
      if (typeof indexedDB !== 'undefined') {
        await db.chantier_documents.clear().catch(() => {});
      }
    }

    const chatSeed = generateDemoChatSeed();
    await db.chat_channels.bulkPut(chatSeed.channels);
    if ((await db.chat_messages.filter((m) => m.synced).count()) === 0) {
      await db.chat_messages.bulkPut(chatSeed.messages);
    }
    if ((await db.chat_channel_members.count()) === 0 || !hasDemoChannels) {
      await db.chat_channel_members.bulkPut(chatSeed.members);
    }
  } else if (!(await db.chat_channels.get(DEMO_CHANNEL_IDS.FONTAINE))) {
    const chatSeed = generateDemoChatSeed();
    const fontaineChannel = chatSeed.channels.find((c) => c.id === DEMO_CHANNEL_IDS.FONTAINE);
    const fontaineMessages = chatSeed.messages.filter(
      (m) => m.channel_id === DEMO_CHANNEL_IDS.FONTAINE
    );
    const fontaineMembers = chatSeed.members.filter(
      (m) => m.channel_id === DEMO_CHANNEL_IDS.FONTAINE
    );
    if (fontaineChannel) {
      await db.chat_channels.put(fontaineChannel);
    }
    if (fontaineMessages.length > 0) {
      await db.chat_messages.bulkPut(fontaineMessages);
    }
    if (fontaineMembers.length > 0) {
      await db.chat_channel_members.bulkPut(fontaineMembers);
    }
  }
}

/**
 * Réinitialise complètement le cache local Dexie aux données propres.
 */
export async function reseedDatabase() {
  await db.pointages.clear();
  await db.chantiers.clear();
  await db.affectations.clear();
  await db.profiles.clear();
  await db.chat_messages.clear();
  await db.chat_channel_members.clear();
  await db.chat_channels.clear();
  if (typeof indexedDB !== 'undefined') {
    await db.chantier_documents.clear().catch(() => {});
  }

  const chatSeed = generateDemoChatSeed();
  await db.chantiers.bulkPut(INITIAL_CHANTIERS);
  await db.profiles.bulkPut(INITIAL_PROFILES);
  await db.affectations.bulkPut(generateInitialAffectations());
  await db.chat_channels.bulkPut(chatSeed.channels);
  await db.chat_messages.bulkPut(chatSeed.messages);
  await db.chat_channel_members.bulkPut(chatSeed.members);
}
