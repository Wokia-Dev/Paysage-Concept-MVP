import type {
  ChatChannelMemberRecord,
  ChatChannelRecord,
  ChatConversation,
  ChatMessageRecord,
} from '../types/chat';
import { CHANTIER_IDS, DEMO_CHANNEL_IDS, PROFILE_IDS } from '../lib/seedIds.ts';
import { buildChatConversations } from '../lib/chatUtils.ts';

export interface DemoChatSeedBundle {
  channels: ChatChannelRecord[];
  messages: ChatMessageRecord[];
  members: ChatChannelMemberRecord[];
}

function isoMinutesAgo(baseMs: number, minutesAgo: number): string {
  return new Date(baseMs - minutesAgo * 60_000).toISOString();
}

/**
 * Génère le jeu de données démo normalisé (UUIDs stricts, timestamps ISO 8601, synced: true)
 * pour l'amorçage local Dexie en mode Démo.
 */
export function generateDemoChatSeed(now = new Date()): DemoChatSeedBundle {
  const baseMs = now.getTime();

  const channels: ChatChannelRecord[] = [
    {
      id: DEMO_CHANNEL_IDS.EQUIPE,
      title: 'Équipe Paysage Concept',
      category: 'equipe',
      chantier_id: null,
      created_at: isoMinutesAgo(baseMs, 60 * 48),
      updated_at: isoMinutesAgo(baseMs, 15),
    },
    {
      id: DEMO_CHANNEL_IDS.LAURENT,
      title: 'Villa Laurent - Jardin Zen & Terrasse Bois',
      category: 'chantier',
      chantier_id: CHANTIER_IDS.LAURENT,
      created_at: isoMinutesAgo(baseMs, 60 * 72),
      updated_at: isoMinutesAgo(baseMs, 60 * 18),
    },
    {
      id: DEMO_CHANNEL_IDS.CEDRES,
      title: 'Résidence Les Cèdres - Taille & Engazonnement',
      category: 'chantier',
      chantier_id: CHANTIER_IDS.CEDRES,
      created_at: isoMinutesAgo(baseMs, 60 * 48),
      updated_at: isoMinutesAgo(baseMs, 60 * 20),
    },
    {
      id: DEMO_CHANNEL_IDS.BEAUVALLON,
      title: 'Domaine Beauvallon - Arrosage & Massifs',
      category: 'chantier',
      chantier_id: CHANTIER_IDS.BEAUVALLON,
      created_at: isoMinutesAgo(baseMs, 60 * 96),
      updated_at: isoMinutesAgo(baseMs, 60 * 40),
    },
    {
      id: DEMO_CHANNEL_IDS.TECHLID,
      title: "Parc Techlid - Bassin d'agrément & Pavage",
      category: 'chantier',
      chantier_id: CHANTIER_IDS.TECHLID,
      is_archived: false,
      created_at: isoMinutesAgo(baseMs, 60 * 30),
      updated_at: isoMinutesAgo(baseMs, 60 * 30),
    },
    {
      id: DEMO_CHANNEL_IDS.FONTAINE,
      title: 'Jardin Fontaine - Muret Pierre & Haie',
      category: 'chantier',
      chantier_id: CHANTIER_IDS.FONTAINE,
      is_archived: true,
      created_at: isoMinutesAgo(baseMs, 60 * 24 * 10),
      updated_at: isoMinutesAgo(baseMs, 60 * 24 * 4),
    },
  ];

  const messages: ChatMessageRecord[] = [
    // Canal principal Équipe
    {
      id: 'f1000000-0000-4000-8000-000000000001',
      channel_id: DEMO_CHANNEL_IDS.EQUIPE,
      sender_id: PROFILE_IDS.MARC,
      sender_name: 'Marc Vasseur',
      content:
        'Bonjour à tous ! Petit rappel pour demain : livraison des 15m³ de terreau enrichi au dépôt à 7h30.',
      created_at: isoMinutesAgo(baseMs, 45),
      synced: true,
      error: null,
    },
    {
      id: 'f1000000-0000-4000-8000-000000000002',
      channel_id: DEMO_CHANNEL_IDS.EQUIPE,
      sender_id: PROFILE_IDS.JEAN,
      sender_name: 'Jean Dupont',
      content: "Super, j'ai préparé la bâche de protection au fond de l'atelier.",
      created_at: isoMinutesAgo(baseMs, 30),
      synced: true,
      error: null,
    },
    {
      id: 'f1000000-0000-4000-8000-000000000003',
      channel_id: DEMO_CHANNEL_IDS.EQUIPE,
      sender_id: PROFILE_IDS.THOMAS,
      sender_name: 'Thomas Bernard',
      content: 'Bien noté Marc, Lucas et moi on sera là pour décharger avec le godet.',
      created_at: isoMinutesAgo(baseMs, 15),
      synced: true,
      error: null,
    },

    // Chantier Villa Laurent
    {
      id: 'f2000000-0000-4000-8000-000000000001',
      channel_id: DEMO_CHANNEL_IDS.LAURENT,
      sender_id: PROFILE_IDS.MARC,
      sender_name: 'Marc Vasseur',
      content:
        'Enrochements terminés, la pente est bien calée. Demain on attaque les lambourdes de la terrasse ipé.',
      created_at: isoMinutesAgo(baseMs, 60 * 22),
      synced: true,
      error: null,
    },
    {
      id: 'f2000000-0000-4000-8000-000000000002',
      channel_id: DEMO_CHANNEL_IDS.LAURENT,
      sender_id: PROFILE_IDS.JEAN,
      sender_name: 'Jean Dupont',
      content: "Top ! Les vis inox et les cales d'écartement sont dans le fourgon.",
      created_at: isoMinutesAgo(baseMs, 60 * 20),
      synced: true,
      error: null,
    },
    {
      id: 'f2000000-0000-4000-8000-000000000003',
      channel_id: DEMO_CHANNEL_IDS.LAURENT,
      sender_id: PROFILE_IDS.MARC,
      sender_name: 'Marc Vasseur',
      content: 'Parfait, pensez aux niveaux laser et aux casques anti-bruit pour la découpe.',
      created_at: isoMinutesAgo(baseMs, 60 * 18),
      synced: true,
      error: null,
    },

    // Chantier Résidence Les Cèdres
    {
      id: 'f3000000-0000-4000-8000-000000000001',
      channel_id: DEMO_CHANNEL_IDS.CEDRES,
      sender_id: PROFILE_IDS.LUCAS,
      sender_name: 'Lucas Moreau',
      content:
        'La taille des haies de thuyas avance bien, mais la déchetterie pro est déjà pleine.',
      created_at: isoMinutesAgo(baseMs, 60 * 21),
      synced: true,
      error: null,
    },
    {
      id: 'f3000000-0000-4000-8000-000000000002',
      channel_id: DEMO_CHANNEL_IDS.CEDRES,
      sender_id: PROFILE_IDS.ANTOINE,
      sender_name: 'Antoine Petit',
      content: 'Prévoir une 2ème rotation avec le camion benne avant 17h si possible.',
      created_at: isoMinutesAgo(baseMs, 60 * 20),
      synced: true,
      error: null,
    },

    // Chantier Domaine Beauvallon
    {
      id: 'f4000000-0000-4000-8000-000000000001',
      channel_id: DEMO_CHANNEL_IDS.BEAUVALLON,
      sender_id: PROFILE_IDS.ANTOINE,
      sender_name: 'Antoine Petit',
      content: 'Matériel Rain Bird 4 zones vérifié, prêt pour le démarrage de la tranchée.',
      created_at: isoMinutesAgo(baseMs, 60 * 40),
      synced: true,
      error: null,
    },

    // Chantier terminé Jardin Fontaine (archivé)
    {
      id: 'f5000000-0000-4000-8000-000000000001',
      channel_id: DEMO_CHANNEL_IDS.FONTAINE,
      sender_id: PROFILE_IDS.JEAN,
      sender_name: 'Jean Dupont',
      content: 'Nettoyage complet de la terrasse et arrosage de la haie champêtre terminés.',
      created_at: isoMinutesAgo(baseMs, 60 * 24 * 4 + 90),
      synced: true,
      error: null,
    },
    {
      id: 'f5000000-0000-4000-8000-000000000002',
      channel_id: DEMO_CHANNEL_IDS.FONTAINE,
      sender_id: PROFILE_IDS.MARC,
      sender_name: 'Marc Vasseur',
      content: 'Chantier réceptionné avec Mme Fontaine sans réserve. Merci à l’équipe !',
      created_at: isoMinutesAgo(baseMs, 60 * 24 * 4),
      synced: true,
      error: null,
    },
  ];

  // Jean a déjà lu le canal Laurent, Beauvallon et Fontaine, mais pas encore le canal Équipe (1 message non lu)
  const members: ChatChannelMemberRecord[] = [
    {
      id: `${DEMO_CHANNEL_IDS.EQUIPE}:${PROFILE_IDS.JEAN}`,
      channel_id: DEMO_CHANNEL_IDS.EQUIPE,
      profile_id: PROFILE_IDS.JEAN,
      last_read_at: isoMinutesAgo(baseMs, 25),
    },
    {
      id: `${DEMO_CHANNEL_IDS.LAURENT}:${PROFILE_IDS.JEAN}`,
      channel_id: DEMO_CHANNEL_IDS.LAURENT,
      profile_id: PROFILE_IDS.JEAN,
      last_read_at: isoMinutesAgo(baseMs, 60 * 10),
    },
    {
      id: `${DEMO_CHANNEL_IDS.BEAUVALLON}:${PROFILE_IDS.JEAN}`,
      channel_id: DEMO_CHANNEL_IDS.BEAUVALLON,
      profile_id: PROFILE_IDS.JEAN,
      last_read_at: isoMinutesAgo(baseMs, 60 * 10),
    },
    {
      id: `${DEMO_CHANNEL_IDS.FONTAINE}:${PROFILE_IDS.JEAN}`,
      channel_id: DEMO_CHANNEL_IDS.FONTAINE,
      profile_id: PROFILE_IDS.JEAN,
      last_read_at: isoMinutesAgo(baseMs, 60 * 24 * 3),
    },
  ];

  return { channels, messages, members };
}

const initialSeed = generateDemoChatSeed();

/**
 * Représentation prête-à-l'emploi des canaux démo normalisés (ISO + UUIDs réels).
 */
export const INITIAL_CHANNELS: ChatConversation[] = buildChatConversations({
  channels: initialSeed.channels,
  messages: initialSeed.messages,
  members: initialSeed.members,
  profiles: [
    { id: PROFILE_IDS.JEAN, nom: 'Dupont', prenom: 'Jean', role: 'ouvrier' },
    { id: PROFILE_IDS.MARC, nom: 'Vasseur', prenom: 'Marc', role: 'chef_equipe' },
    { id: PROFILE_IDS.THOMAS, nom: 'Bernard', prenom: 'Thomas', role: 'ouvrier' },
    { id: PROFILE_IDS.LUCAS, nom: 'Moreau', prenom: 'Lucas', role: 'apprenti' },
    { id: PROFILE_IDS.ANTOINE, nom: 'Petit', prenom: 'Antoine', role: 'stagiaire' },
  ],
  affectations: [],
  currentUserId: PROFILE_IDS.JEAN,
  currentUserRole: 'chef_equipe',
  filterByAccess: false,
});
