/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildChatConversations,
  canUserAccessChannel,
  computeUnreadCount,
  formatChatMessageTime,
  formatConversationTime,
  formatDaySeparatorLabel,
  getTotalUnreadCount,
  MAIN_TEAM_CHANNEL_ID,
  resolveChannelParam,
} from '../lib/chatUtils.ts';
import {
  deleteLocalChatMessage,
  loadLocalConversations,
  markChannelAsRead,
  pullRemoteChat,
  sendMessage,
  subscribeChatUpdates,
  syncPendingChatMessages,
} from '../lib/chatService.ts';
import { generateDemoChatSeed } from '../data/mockChannels.ts';
import { CHANTIER_IDS, DEMO_CHANNEL_IDS, PROFILE_IDS } from '../lib/seedIds.ts';
import { db } from '../lib/db.ts';
import { ensureSeedData, INITIAL_CHANTIERS } from '../lib/demoSeed.ts';
import { updateChantier, updateChantierStatut } from '../lib/chantiersService.ts';
import { supabase } from '../lib/supabase.ts';
import type { Chantier, ChantierStatut } from '../types/database';
import type {
  ChatChannelMemberRecord,
  ChatChannelRecord,
  ChatMessageRecord,
} from '../types/chat';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = resolve(__dirname, '../..');

describe('Messagerie temps réel & architecture offline-first (Phase 2)', () => {
  const migrationPath = resolve(
    projectRoot,
    'supabase/migrations/20261127_create_real_chat.sql'
  );
  const viteConfigPath = resolve(projectRoot, 'vite.config.ts');
  const dbPath = resolve(projectRoot, 'src/lib/db.ts');
  const chatPreviewPath = resolve(projectRoot, 'src/pages/ChatPreview.tsx');
  const chatRoomViewPath = resolve(projectRoot, 'src/components/modules/ChatRoomView.tsx');
  const bottomNavPath = resolve(projectRoot, 'src/components/layout/BottomNav.tsx');

  describe('1. Migration SQL Supabase, RLS, Triggers & Realtime', () => {
    it('defines chat_channels, chat_channel_members (with last_read_at) and chat_messages tables', () => {
      assert.ok(existsSync(migrationPath), 'SQL migration file must exist');
      const sql = readFileSync(migrationPath, 'utf-8');

      assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.chat_channels/i);
      assert.match(sql, /category TEXT NOT NULL CHECK \(category IN \('equipe', 'chantier'\)\)/i);
      assert.match(
        sql,
        /chantier_id UUID UNIQUE REFERENCES public\.chantiers\(id\) ON DELETE CASCADE/i
      );

      assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.chat_channel_members/i);
      assert.match(sql, /last_read_at TIMESTAMPTZ NOT NULL DEFAULT now\(\)/i);
      assert.match(sql, /PRIMARY KEY \(channel_id, profile_id\)/i);

      assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.chat_messages/i);
      assert.match(sql, /channel_id UUID NOT NULL REFERENCES public\.chat_channels\(id\) ON DELETE CASCADE/i);
      assert.match(sql, /sender_id UUID NOT NULL REFERENCES public\.profiles\(id\) ON DELETE CASCADE/i);
    });

    it('enables RLS and role/affectation policies across all 3 chat tables', () => {
      const sql = readFileSync(migrationPath, 'utf-8');

      assert.match(sql, /ALTER TABLE public\.chat_channels ENABLE ROW LEVEL SECURITY;/);
      assert.match(sql, /ALTER TABLE public\.chat_channel_members ENABLE ROW LEVEL SECURITY;/);
      assert.match(sql, /ALTER TABLE public\.chat_messages ENABLE ROW LEVEL SECURITY;/);

      assert.match(sql, /CREATE OR REPLACE FUNCTION public\.can_access_chat_channel/);
      assert.match(sql, /c\.category = 'equipe'/);
      assert.match(sql, /role IN \('chef_equipe', 'admin'\)/);
      assert.match(sql, /FROM public\.affectations a/);
      assert.match(sql, /FROM public\.chat_channel_members m/);

      // Self-join prevention on chantier channels without affectation or supervisor role
      assert.match(sql, /CREATE OR REPLACE FUNCTION public\.can_join_chat_channel/);
    });

    it('defines chantier lifecycle trigger, backfill and main team channel seed', () => {
      const sql = readFileSync(migrationPath, 'utf-8');

      assert.match(sql, /CREATE OR REPLACE FUNCTION public\.sync_chantier_chat_channel\(\)/);
      assert.match(sql, /SECURITY DEFINER SET search_path = public/);
      assert.match(sql, /CREATE TRIGGER trg_chantiers_sync_chat_channel[\s\S]*?ON public\.chantiers/);
      assert.match(sql, /e0000000-0000-4000-8000-000000000001/);
      assert.match(sql, /FROM public\.chantiers c/);
    });

    it('enables Supabase Realtime publication on chat_messages and chat_channels', () => {
      const sql = readFileSync(migrationPath, 'utf-8');

      assert.match(sql, /ALTER TABLE public\.chat_messages REPLICA IDENTITY FULL;/);
      assert.match(sql, /ALTER TABLE public\.chat_channels REPLICA IDENTITY FULL;/);
      assert.match(sql, /ALTER PUBLICATION supabase_realtime ADD TABLE public\.chat_messages;/);
      assert.match(sql, /ALTER PUBLICATION supabase_realtime ADD TABLE public\.chat_channels;/);
    });
  });

  describe('2. Infrastructure Vite WS Proxy, Dexie v3 & UI Layout Contracts', () => {
    it('enables ws: true on /supabase-proxy in vite.config.ts for Realtime in dev', () => {
      const viteConfig = readFileSync(viteConfigPath, 'utf-8');
      assert.match(viteConfig, /\[proxyPrefix\]:\s*\{[\s\S]*?ws:\s*true/);
    });

    it('upgrades PaysageConceptDB to version 3 while preserving v2 [profile_id+date] index', () => {
      const dbSource = readFileSync(dbPath, 'utf-8');
      assert.match(
        dbSource,
        /version\(2\)[\s\S]*?pointages:\s*['"][^'"]*\[profile_id\+date\][^'"]*['"]/
      );
      assert.match(
        dbSource,
        /version\(3\)\.stores\(\{[\s\S]*?pointages:\s*['"][^'"]*\[profile_id\+date\][^'"]*['"][\s\S]*?chat_channels:[\s\S]*?chat_messages:[\s\S]*?synced[\s\S]*?chat_channel_members:/
      );
    });

    it('removes filter tabs and search input from ChatPreview while keeping Canal principal first', () => {
      const chatPreview = readFileSync(chatPreviewPath, 'utf-8');
      const chatRoom = readFileSync(chatRoomViewPath, 'utf-8');
      const bottomNav = readFileSync(bottomNavPath, 'utf-8');

      assert.doesNotMatch(chatPreview, /FILTER_TABS/);
      assert.doesNotMatch(chatPreview, /Rechercher une conversation/);
      assert.doesNotMatch(chatPreview, /Aperçu Haute Fidélité \(Phase 2\)/);
      assert.doesNotMatch(chatRoom, /Mock R6/);

      const mainIdx = chatPreview.indexOf('Canal principal');
      const chantierIdx = chatPreview.indexOf('Canaux par chantier');
      assert.ok(mainIdx !== -1 && chantierIdx !== -1 && mainIdx < chantierIdx);

      assert.match(bottomNav, /useChatUnreadCount/);
      assert.match(bottomNav, /unreadChatCount\s*>\s*0/);
    });
  });

  describe('3. Pure Chat Logic (src/lib/chatUtils.ts & Demo Seed)', () => {
    const fixedNow = new Date('2026-11-27T14:00:00.000Z');

    it('computes unread counts with epoch fallback when last_read_at is absent', () => {
      const messages: ChatMessageRecord[] = [
        {
          id: 'm1',
          channel_id: 'ch-1',
          sender_id: 'other-1',
          content: 'Salut',
          created_at: '2026-11-27T10:00:00.000Z',
          synced: true,
        },
        {
          id: 'm2',
          channel_id: 'ch-1',
          sender_id: 'me',
          content: 'Moi aussi',
          created_at: '2026-11-27T11:00:00.000Z',
          synced: true,
        },
        {
          id: 'm3',
          channel_id: 'ch-1',
          sender_id: 'other-2',
          content: 'Info importante',
          created_at: '2026-11-27T12:00:00.000Z',
          synced: true,
        },
      ];

      // Aucune ligne last_read_at -> fallback epoch -> compte tous les messages d'autres auteurs (2)
      assert.equal(computeUnreadCount(messages, 'me', null), 2);
      assert.equal(computeUnreadCount(messages, 'me', undefined), 2);

      // Lu à 10:30 -> seul m3 (12:00) est non lu
      assert.equal(computeUnreadCount(messages, 'me', '2026-11-27T10:30:00.000Z'), 1);

      // Lu à 12:00 -> 0 non lu
      assert.equal(computeUnreadCount(messages, 'me', '2026-11-27T12:00:00.000Z'), 0);

      // Timestamps invalides ignorés sans NaN
      assert.equal(
        computeUnreadCount(
          [
            {
              id: 'bad',
              channel_id: 'ch-1',
              sender_id: 'other-1',
              content: 'bad date',
              created_at: 'not-a-date',
              synced: true,
            },
          ],
          'me',
          null
        ),
        0
      );
    });

    it('always sorts main equipe channel first on top and chantier channels below by activity/title', () => {
      const channels: ChatChannelRecord[] = [
        {
          id: 'ch-z',
          title: 'Zeta Chantier',
          category: 'chantier',
          chantier_id: 'cz',
        },
        {
          id: 'ch-a',
          title: 'Alpha Chantier',
          category: 'chantier',
          chantier_id: 'ca',
        },
        {
          id: MAIN_TEAM_CHANNEL_ID,
          title: 'Équipe Paysage Concept',
          category: 'equipe',
          chantier_id: null,
        },
        {
          id: 'ch-recent',
          title: 'Villa Récente',
          category: 'chantier',
          chantier_id: 'cr',
        },
      ];

      const messages: ChatMessageRecord[] = [
        {
          id: 'msg-recent',
          channel_id: 'ch-recent',
          sender_id: PROFILE_IDS.MARC,
          content: 'Dernier message chantier',
          created_at: '2026-11-27T13:55:00.000Z',
          synced: false,
        },
        {
          id: 'msg-equipe',
          channel_id: MAIN_TEAM_CHANNEL_ID,
          sender_id: PROFILE_IDS.THOMAS,
          content: 'Message plus ancien sur équipe',
          created_at: '2026-11-26T09:00:00.000Z',
          synced: true,
        },
      ];

      const convs = buildChatConversations({
        channels,
        messages,
        members: [],
        profiles: [
          { id: PROFILE_IDS.JEAN, nom: 'Dupont', prenom: 'Jean', role: 'ouvrier' },
          { id: PROFILE_IDS.MARC, nom: 'Vasseur', prenom: 'Marc', role: 'chef_equipe' },
          { id: PROFILE_IDS.THOMAS, nom: 'Bernard', prenom: 'Thomas', role: 'ouvrier' },
        ],
        affectations: [],
        currentUserId: PROFILE_IDS.JEAN,
        currentUserRole: 'chef_equipe',
        now: fixedNow,
      });

      assert.equal(convs.length, 4);
      // Même si le message du chantier est plus récent, le canal principal équipe reste TOUT EN HAUT
      assert.equal(convs[0].id, MAIN_TEAM_CHANNEL_ID);
      assert.equal(convs[0].category, 'equipe');
      assert.equal(convs[0].unreadCount, 1);

      // Ensuite les canaux chantiers : le plus actif d'abord, puis ordre alphabétique FR
      assert.equal(convs[1].id, 'ch-recent');
      assert.equal(convs[1].hasPendingMessages, true);
      assert.equal(convs[2].id, 'ch-a');
      assert.equal(convs[3].id, 'ch-z');

      assert.equal(getTotalUnreadCount(convs), 2);
    });

    it('enforces client access rules by role and affectations in Demo mode', () => {
      const equipeCh: ChatChannelRecord = {
        id: MAIN_TEAM_CHANNEL_ID,
        title: 'Équipe',
        category: 'equipe',
        chantier_id: null,
      };
      const laurentCh: ChatChannelRecord = {
        id: 'd1',
        title: 'Laurent',
        category: 'chantier',
        chantier_id: CHANTIER_IDS.LAURENT,
      };
      const cedresCh: ChatChannelRecord = {
        id: 'd2',
        title: 'Cèdres',
        category: 'chantier',
        chantier_id: CHANTIER_IDS.CEDRES,
      };

      const affs = [
        {
          id: 'a1',
          chantier_id: CHANTIER_IDS.LAURENT,
          profile_id: PROFILE_IDS.JEAN,
          date_intervention: '2026-11-27',
        },
      ];

      assert.equal(canUserAccessChannel(equipeCh, PROFILE_IDS.JEAN, 'ouvrier', affs, []), true);
      assert.equal(canUserAccessChannel(laurentCh, PROFILE_IDS.JEAN, 'ouvrier', affs, []), true);
      assert.equal(canUserAccessChannel(cedresCh, PROFILE_IDS.JEAN, 'ouvrier', affs, []), false);

      // Chef d'équipe / admin accède à tous les canaux chantier
      assert.equal(canUserAccessChannel(cedresCh, PROFILE_IDS.MARC, 'chef_equipe', affs, []), true);
      assert.equal(canUserAccessChannel(cedresCh, PROFILE_IDS.MARC, 'admin', affs, []), true);
    });

    it('normalizes demo chat seed with strict UUIDs, ISO timestamps and synced: true', () => {
      const seed = generateDemoChatSeed(fixedNow);
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      assert.ok(seed.channels.length >= 5);
      assert.equal(seed.channels[0].category, 'equipe');

      for (const ch of seed.channels) {
        assert.match(ch.id, uuidRegex);
        if (ch.category === 'chantier') {
          assert.ok(ch.chantier_id && Object.values(CHANTIER_IDS).includes(ch.chantier_id));
        }
      }

      for (const msg of seed.messages) {
        assert.match(msg.id, uuidRegex);
        assert.equal(msg.synced, true);
        assert.ok(Number.isFinite(Date.parse(msg.created_at)), 'Demo message created_at must be ISO');
      }
    });

    it('resolves deep link params and formats message/day labels cleanly', () => {
      const convs = buildChatConversations({
        channels: [
          {
            id: 'd1000000-0000-4000-8000-000000000001',
            title: 'Laurent',
            category: 'chantier',
            chantier_id: CHANTIER_IDS.LAURENT,
          },
        ],
        messages: [],
        members: [],
        profiles: [],
        affectations: [],
        currentUserId: 'u1',
        currentUserRole: 'ouvrier',
      });

      assert.equal(
        resolveChannelParam(convs, CHANTIER_IDS.LAURENT.toUpperCase()),
        'd1000000-0000-4000-8000-000000000001'
      );
      assert.equal(resolveChannelParam(convs, 'unknown'), null);
      assert.equal(formatDaySeparatorLabel(fixedNow.toISOString(), fixedNow), "Aujourd'hui");
      assert.equal(formatConversationTime(new Date(fixedNow.getTime() - 10_000).toISOString(), fixedNow), "À l'instant");
      assert.equal(formatChatMessageTime('invalid-date', fixedNow), 'invalid-date');
    });
  });

  describe('4. Offline-First Persistence, Demo Isolation & Sync (src/lib/chatService.ts)', () => {
    it('sends messages locally in Demo mode with synced: true and zero Supabase calls', async (t) => {
      const storedMessages: ChatMessageRecord[] = [];
      const storedMembers: ChatChannelMemberRecord[] = [];

      const fromStub = t.mock.method(supabase, 'from', () => {
        throw new Error('Supabase must not be called in Demo mode');
      });
      const putMsgStub = t.mock.method(db.chat_messages, 'put', async (msg: ChatMessageRecord) => {
        storedMessages.push(msg);
        return msg.id;
      });
      const putMemStub = t.mock.method(
        db.chat_channel_members,
        'put',
        async (mem: ChatChannelMemberRecord) => {
          storedMembers.push(mem);
          return mem.id;
        }
      );

      try {
        const res = await sendMessage({
          channelId: MAIN_TEAM_CHANNEL_ID,
          senderId: PROFILE_IDS.JEAN,
          senderName: 'Jean Dupont',
          content: '  Livraison ok  ',
          isDemo: true,
        });

        assert.equal(res.synced, true);
        assert.equal(res.record.synced, true);
        assert.equal(res.record.content, 'Livraison ok');
        assert.equal(fromStub.mock.callCount(), 0);
        assert.equal(storedMessages.length, 1);
        assert.equal(storedMembers.length, 1);

        await assert.rejects(
          () =>
            sendMessage({
              channelId: MAIN_TEAM_CHANNEL_ID,
              senderId: PROFILE_IDS.JEAN,
              senderName: 'Jean Dupont',
              content: '   ',
              isDemo: true,
            }),
          /ne peut pas être vide/
        );

        await assert.rejects(
          () =>
            sendMessage({
              channelId: MAIN_TEAM_CHANNEL_ID,
              senderId: PROFILE_IDS.JEAN,
              senderName: 'Jean Dupont',
              content: 'a'.repeat(4001),
              isDemo: true,
            }),
          /4000 caractères/
        );
      } finally {
        fromStub.mock.restore();
        putMsgStub.mock.restore();
        putMemStub.mock.restore();
      }
    });

    it('queues message in Dexie with synced: false when offline and flushes via syncPendingChatMessages when online', async (t) => {
      const origNav = globalThis.navigator;
      const origLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;

      const store = new Map<string, string>();
      Object.defineProperty(globalThis, 'localStorage', {
        value: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, v),
          removeItem: (k: string) => store.delete(k),
        },
        configurable: true,
      });

      const localMessages = new Map<string, ChatMessageRecord>();
      const putMsgStub = t.mock.method(db.chat_messages, 'put', async (msg: ChatMessageRecord) => {
        localMessages.set(msg.id, msg);
        return msg.id;
      });
      const updMsgStub = t.mock.method(
        db.chat_messages,
        'update',
        async (id: string, patch: Partial<ChatMessageRecord>) => {
          const cur = localMessages.get(id);
          if (cur) localMessages.set(id, { ...cur, ...patch });
          return 1;
        }
      );
      const filterMsgStub = t.mock.method(db.chat_messages, 'filter', (fn: (m: ChatMessageRecord) => boolean) => ({
        toArray: async () => [...localMessages.values()].filter(fn),
      }));
      const putMemStub = t.mock.method(
        db.chat_channel_members,
        'put',
        async (mem: ChatChannelMemberRecord) => mem.id
      );

      let insertCalls = 0;
      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: { user: { id: 'user-real-1' } } },
        error: null,
      }));
      const fromStub = t.mock.method(supabase, 'from', (table: string) => {
        if (table === 'chat_messages') {
          return {
            insert: (payload: { id: string; created_at: string }) => {
              insertCalls++;
              return {
                select: () => ({
                  single: async () => ({
                    data: { id: payload.id, created_at: payload.created_at },
                    error: null,
                  }),
                }),
              };
            },
          };
        }
        return {
          upsert: async () => ({ error: null }),
        };
      });

      try {
        // 1. Hors-ligne : envoi optimiste conservé dans Dexie avec synced: false
        Object.defineProperty(globalThis, 'navigator', {
          value: { onLine: false },
          configurable: true,
        });

        const offlineRes = await sendMessage({
          channelId: MAIN_TEAM_CHANNEL_ID,
          senderId: 'user-real-1',
          senderName: 'Jean Dupont',
          content: 'Message écrit dans le tunnel',
          isDemo: false,
        });

        assert.equal(offlineRes.synced, false);
        assert.equal(localMessages.get(offlineRes.record.id)?.synced, false);
        assert.equal(insertCalls, 0);

        // Ajout d'un brouillon d'un autre utilisateur qui ne doit pas être poussé par user-real-1
        localMessages.set('other-user-draft', {
          id: 'other-user-draft',
          channel_id: MAIN_TEAM_CHANNEL_ID,
          sender_id: 'other-user-2',
          content: 'Autre compte',
          created_at: '2026-11-27T10:00:00.000Z',
          synced: false,
        });

        // 2. Retour en ligne : syncPendingChatMessages pousse uniquement le message de user-real-1
        Object.defineProperty(globalThis, 'navigator', {
          value: { onLine: true },
          configurable: true,
        });

        const flushRes = await syncPendingChatMessages();
        assert.equal(flushRes.success, 1);
        assert.equal(flushRes.failed, 0);
        assert.equal(insertCalls, 1);
        assert.equal(localMessages.get(offlineRes.record.id)?.synced, true);
        assert.equal(localMessages.get('other-user-draft')?.synced, false);
      } finally {
        putMsgStub.mock.restore();
        updMsgStub.mock.restore();
        filterMsgStub.mock.restore();
        putMemStub.mock.restore();
        sessionStub.mock.restore();
        fromStub.mock.restore();
        Object.defineProperty(globalThis, 'navigator', {
          value: origNav,
          configurable: true,
        });
        Object.defineProperty(globalThis, 'localStorage', {
          value: origLocalStorage,
          configurable: true,
        });
      }
    });

    it('surfaces Supabase error on failed online send without losing local message', async (t) => {
      const origNav = globalThis.navigator;
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
      });

      const localMessages = new Map<string, ChatMessageRecord>();
      const putMsgStub = t.mock.method(db.chat_messages, 'put', async (msg: ChatMessageRecord) => {
        localMessages.set(msg.id, msg);
        return msg.id;
      });
      const putMemStub = t.mock.method(
        db.chat_channel_members,
        'put',
        async (mem: ChatChannelMemberRecord) => mem.id
      );
      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: { user: { id: 'user-real-1' } } },
        error: null,
      }));
      const fromStub = t.mock.method(supabase, 'from', (table: string) => {
        if (table === 'chat_messages') {
          return {
            insert: () => ({
              select: () => ({
                single: async () => ({
                  data: null,
                  error: { message: 'new row violates row-level security policy' },
                }),
              }),
            }),
          };
        }
        return { upsert: async () => ({ error: null }) };
      });

      try {
        const res = await sendMessage({
          channelId: 'restricted-channel',
          senderId: 'user-real-1',
          senderName: 'Jean Dupont',
          content: 'Tentative non autorisée',
          isDemo: false,
        });

        assert.equal(res.synced, false);
        assert.match(res.error || '', /row-level security/);
        assert.equal(localMessages.get(res.record.id)?.synced, false);
        assert.match(localMessages.get(res.record.id)?.error || '', /row-level security/);
      } finally {
        putMsgStub.mock.restore();
        putMemStub.mock.restore();
        sessionStub.mock.restore();
        fromStub.mock.restore();
        Object.defineProperty(globalThis, 'navigator', {
          value: origNav,
          configurable: true,
        });
      }
    });

    it('handles clock skew in markChannelAsRead and skips Supabase in Demo mode', async (t) => {
      const origNav = globalThis.navigator;
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
      });

      const savedMembers: ChatChannelMemberRecord[] = [];
      let supabaseUpserts = 0;

      const putMemStub = t.mock.method(
        db.chat_channel_members,
        'put',
        async (mem: ChatChannelMemberRecord) => {
          savedMembers.push(mem);
          return mem.id;
        }
      );
      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: { user: { id: 'user-real-1' } } },
        error: null,
      }));
      const fromStub = t.mock.method(supabase, 'from', () => ({
        upsert: async () => {
          supabaseUpserts++;
          return { error: null };
        },
      }));

      try {
        // Message du serveur 1 heure dans le futur (dérive d'horloge)
        const futureMsgIso = new Date(Date.now() + 3_600_000).toISOString();

        await markChannelAsRead({
          channelId: MAIN_TEAM_CHANNEL_ID,
          profileId: 'user-real-1',
          isDemo: false,
          latestMessageAt: futureMsgIso,
        });

        assert.equal(savedMembers.length, 1);
        assert.ok(Date.parse(savedMembers[0].last_read_at) >= Date.parse(futureMsgIso));
        assert.equal(supabaseUpserts, 1);

        // Mode Démo : ne doit jamais appeler Supabase
        await markChannelAsRead({
          channelId: MAIN_TEAM_CHANNEL_ID,
          profileId: PROFILE_IDS.JEAN,
          isDemo: true,
          latestMessageAt: futureMsgIso,
        });
        assert.equal(supabaseUpserts, 1);
      } finally {
        putMemStub.mock.restore();
        sessionStub.mock.restore();
        fromStub.mock.restore();
        Object.defineProperty(globalThis, 'navigator', {
          value: origNav,
          configurable: true,
        });
      }
    });

    it('loads local conversations from Dexie without network and skips pullRemoteChat in Demo mode', async (t) => {
      const origLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;
      const store = new Map<string, string>([['paysage_is_demo', 'true']]);
      Object.defineProperty(globalThis, 'localStorage', {
        value: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, v),
          removeItem: (k: string) => store.delete(k),
        },
        configurable: true,
      });

      const seed = generateDemoChatSeed();
      const chStub = t.mock.method(db.chat_channels, 'toArray', async () => seed.channels);
      const msgStub = t.mock.method(db.chat_messages, 'toArray', async () => seed.messages);
      const memStub = t.mock.method(db.chat_channel_members, 'toArray', async () => []);
      const prStub = t.mock.method(db.profiles, 'toArray', async () => [
        { id: PROFILE_IDS.JEAN, nom: 'Dupont', prenom: 'Jean', role: 'ouvrier' as const },
        { id: PROFILE_IDS.MARC, nom: 'Vasseur', prenom: 'Marc', role: 'chef_equipe' as const },
      ]);
      const affStub = t.mock.method(db.affectations, 'toArray', async () => [
        {
          id: 'a1',
          chantier_id: CHANTIER_IDS.LAURENT,
          profile_id: PROFILE_IDS.JEAN,
          date_intervention: '2026-11-27',
        },
      ]);
      const fromStub = t.mock.method(supabase, 'from', () => {
        throw new Error('pullRemoteChat must not query Supabase in Demo mode');
      });

      try {
        await pullRemoteChat();
        assert.equal(fromStub.mock.callCount(), 0);

        const convs = await loadLocalConversations({
          profileId: PROFILE_IDS.JEAN,
          role: 'ouvrier',
          isDemo: true,
        });

        assert.equal(convs.length, 2); // Équipe + Laurent uniquement
        assert.equal(convs[0].id, MAIN_TEAM_CHANNEL_ID);
        assert.equal(convs[1].chantierId, CHANTIER_IDS.LAURENT);
      } finally {
        chStub.mock.restore();
        msgStub.mock.restore();
        memStub.mock.restore();
        prStub.mock.restore();
        affStub.mock.restore();
        fromStub.mock.restore();
        Object.defineProperty(globalThis, 'localStorage', {
          value: origLocalStorage,
          configurable: true,
        });
      }
    });

    it('recovers idempotently from duplicate key 23505 on retry and surfaces lastError on real failures', async (t) => {
      const origNav = globalThis.navigator;
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
      });

      const localMessages = new Map<string, ChatMessageRecord>([
        [
          'dup-msg-1',
          {
            id: 'dup-msg-1',
            channel_id: MAIN_TEAM_CHANNEL_ID,
            sender_id: 'user-real-1',
            content: 'Déjà reçu par Supabase',
            created_at: '2026-11-27T12:00:00.000Z',
            synced: false,
            error: 'network timeout',
          },
        ],
        [
          'fail-msg-2',
          {
            id: 'fail-msg-2',
            channel_id: 'restricted',
            sender_id: 'user-real-1',
            content: 'Interdit RLS',
            created_at: '2026-11-27T12:01:00.000Z',
            synced: false,
            error: null,
          },
        ],
      ]);

      const filterStub = t.mock.method(db.chat_messages, 'filter', (fn: (m: ChatMessageRecord) => boolean) => ({
        toArray: async () => [...localMessages.values()].filter(fn),
      }));
      const putStub = t.mock.method(db.chat_messages, 'put', async (msg: ChatMessageRecord) => {
        localMessages.set(msg.id, msg);
        return msg.id;
      });
      const updStub = t.mock.method(
        db.chat_messages,
        'update',
        async (id: string, patch: Partial<ChatMessageRecord>) => {
          const cur = localMessages.get(id);
          if (cur) localMessages.set(id, { ...cur, ...patch });
          return 1;
        }
      );
      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: { user: { id: 'user-real-1' } } },
        error: null,
      }));
      const fromStub = t.mock.method(supabase, 'from', () => ({
        insert: (payload: { id: string }) => ({
          select: () => ({
            single: async () => {
              if (payload.id === 'dup-msg-1') {
                return {
                  data: null,
                  error: { code: '23505', message: 'duplicate key value violates unique constraint' },
                };
              }
              return {
                data: null,
                error: { code: '42501', message: 'new row violates row-level security policy' },
              };
            },
          }),
        }),
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: 'dup-msg-1', created_at: '2026-11-27T12:00:01.000Z' },
              error: null,
            }),
          }),
        }),
      }));

      try {
        const res = await syncPendingChatMessages();
        assert.equal(res.success, 1);
        assert.equal(res.failed, 1);
        assert.match(res.lastError || '', /row-level security/);
        assert.equal(localMessages.get('dup-msg-1')?.synced, true);
        assert.equal(localMessages.get('dup-msg-1')?.error, null);
        assert.equal(localMessages.get('dup-msg-1')?.created_at, '2026-11-27T12:00:01.000Z');
        assert.equal(localMessages.get('fail-msg-2')?.synced, false);
      } finally {
        filterStub.mock.restore();
        putStub.mock.restore();
        updStub.mock.restore();
        sessionStub.mock.restore();
        fromStub.mock.restore();
        Object.defineProperty(globalThis, 'navigator', {
          value: origNav,
          configurable: true,
        });
      }
    });

    it('pushes local-only offline read markers to Supabase during pullRemoteChat', async (t) => {
      const origNav = globalThis.navigator;
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
      });

      const pushedMembers: Array<{ channel_id: string; profile_id: string; last_read_at: string }> = [];

      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: { user: { id: 'user-real-1' } } },
        error: null,
      }));
      const fromStub = t.mock.method(supabase, 'from', (table: string) => {
        if (table === 'chat_channels') {
          return {
            select: async () => ({
              data: [{ id: MAIN_TEAM_CHANNEL_ID, title: 'Équipe', category: 'equipe', chantier_id: null }],
              error: null,
            }),
          };
        }
        if (table === 'chat_channel_members') {
          return {
            select: () => ({
              eq: async () => ({ data: [], error: null }),
            }),
            upsert: async (row: { channel_id: string; profile_id: string; last_read_at: string }) => {
              pushedMembers.push(row);
              return { error: null };
            },
          };
        }
        if (table === 'chat_messages') {
          return {
            select: () => ({
              order: () => ({
                limit: async () => ({ data: [], error: null }),
              }),
            }),
          };
        }
        return {};
      });

      const chColStub = t.mock.method(db.chat_channels, 'toCollection', () => ({
        primaryKeys: async () => [MAIN_TEAM_CHANNEL_ID],
      }));
      const chBulkPutStub = t.mock.method(db.chat_channels, 'bulkPut', async () => MAIN_TEAM_CHANNEL_ID);
      const memArrStub = t.mock.method(db.chat_channel_members, 'toArray', async () => [
        {
          id: `${MAIN_TEAM_CHANNEL_ID}:user-real-1`,
          channel_id: MAIN_TEAM_CHANNEL_ID,
          profile_id: 'user-real-1',
          last_read_at: '2026-11-27T13:30:00.000Z',
        },
      ]);
      const prArrStub = t.mock.method(db.profiles, 'toArray', async () => []);
      const msgArrStub = t.mock.method(db.chat_messages, 'toArray', async () => []);
      const msgFilterStub = t.mock.method(db.chat_messages, 'filter', () => ({
        toArray: async () => [],
      }));

      try {
        await pullRemoteChat();
        assert.equal(pushedMembers.length, 1);
        assert.equal(pushedMembers[0].channel_id, MAIN_TEAM_CHANNEL_ID);
        assert.equal(pushedMembers[0].profile_id, 'user-real-1');
        assert.equal(pushedMembers[0].last_read_at, '2026-11-27T13:30:00.000Z');
      } finally {
        sessionStub.mock.restore();
        fromStub.mock.restore();
        chColStub.mock.restore();
        chBulkPutStub.mock.restore();
        memArrStub.mock.restore();
        prArrStub.mock.restore();
        msgArrStub.mock.restore();
        msgFilterStub.mock.restore();
        Object.defineProperty(globalThis, 'navigator', {
          value: origNav,
          configurable: true,
        });
      }
    });

    it('re-seeds Demo channels in ensureSeedData when transitioning from a real session', async (t) => {
      const channels = new Map<string, ChatChannelRecord>([
        ['real-ch-1', { id: 'real-ch-1', title: 'Real Chantier', category: 'chantier', chantier_id: 'real-c1' }],
      ]);
      const messages = new Map<string, ChatMessageRecord>([
        [
          'real-synced',
          {
            id: 'real-synced',
            channel_id: 'real-ch-1',
            sender_id: 'real-u1',
            content: 'Synced real message',
            created_at: '2026-11-27T10:00:00.000Z',
            synced: true,
          },
        ],
        [
          'real-draft',
          {
            id: 'real-draft',
            channel_id: 'real-ch-1',
            sender_id: 'real-u1',
            content: 'Unsynced draft',
            created_at: '2026-11-27T10:05:00.000Z',
            synced: false,
          },
        ],
      ]);

      const chCountStub = t.mock.method(db.chantiers, 'count', async () => 1);
      const chGetStub = t.mock.method(db.chantiers, 'get', async () => ({ id: CHANTIER_IDS.LAURENT }));
      const prCountStub = t.mock.method(db.profiles, 'count', async () => 1);
      const prGetStub = t.mock.method(db.profiles, 'get', async () => ({ id: PROFILE_IDS.JEAN }));
      const affCountStub = t.mock.method(db.affectations, 'count', async () => 1);
      const affBulkPutStub = t.mock.method(db.affectations, 'bulkPut', async () => '');

      const ccCountStub = t.mock.method(db.chat_channels, 'count', async () => channels.size);
      const ccGetStub = t.mock.method(db.chat_channels, 'get', async (id: string) => channels.get(id));
      const ccColStub = t.mock.method(db.chat_channels, 'toCollection', () => ({
        primaryKeys: async () => [...channels.keys()],
      }));
      const ccDelStub = t.mock.method(db.chat_channels, 'bulkDelete', async (ids: string[]) => {
        ids.forEach((id) => channels.delete(id));
      });
      const ccBulkPutStub = t.mock.method(db.chat_channels, 'bulkPut', async (rows: ChatChannelRecord[]) => {
        rows.forEach((r) => channels.set(r.id, r));
        return '';
      });

      const cmArrStub = t.mock.method(db.chat_messages, 'toArray', async () => [...messages.values()]);
      const cmDelStub = t.mock.method(db.chat_messages, 'bulkDelete', async (ids: string[]) => {
        ids.forEach((id) => messages.delete(id));
      });
      const cmFilterStub = t.mock.method(db.chat_messages, 'filter', (fn: (m: ChatMessageRecord) => boolean) => ({
        count: async () => [...messages.values()].filter(fn).length,
      }));
      const cmBulkPutStub = t.mock.method(db.chat_messages, 'bulkPut', async (rows: ChatMessageRecord[]) => {
        rows.forEach((r) => messages.set(r.id, r));
        return '';
      });
      const memCountStub = t.mock.method(db.chat_channel_members, 'count', async () => 0);
      const memBulkPutStub = t.mock.method(db.chat_channel_members, 'bulkPut', async () => '');

      try {
        await ensureSeedData();
        assert.equal(channels.has('real-ch-1'), false);
        assert.equal(channels.has(DEMO_CHANNEL_IDS.LAURENT), true);
        assert.equal(messages.has('real-synced'), false);
        assert.equal(messages.has('real-draft'), true);
        assert.ok(messages.size > 1);
      } finally {
        chCountStub.mock.restore();
        chGetStub.mock.restore();
        prCountStub.mock.restore();
        prGetStub.mock.restore();
        affCountStub.mock.restore();
        affBulkPutStub.mock.restore();
        ccCountStub.mock.restore();
        ccGetStub.mock.restore();
        ccColStub.mock.restore();
        ccDelStub.mock.restore();
        ccBulkPutStub.mock.restore();
        cmArrStub.mock.restore();
        cmDelStub.mock.restore();
        cmFilterStub.mock.restore();
        cmBulkPutStub.mock.restore();
        memCountStub.mock.restore();
        memBulkPutStub.mock.restore();
      }
    });
  });

  describe('5. Archivage des chantiers terminés & lecture seule', () => {
    const archiveMigrationPath = resolve(
      projectRoot,
      'supabase/migrations/20261127_archive_completed_chantier_chat.sql'
    );
    const useChatPath = resolve(projectRoot, 'src/hooks/useChat.ts');

    it('enforces read-only RLS and automatic archiving on statut=termine in SQL migrations', () => {
      const mainSql = readFileSync(migrationPath, 'utf-8');
      assert.ok(existsSync(archiveMigrationPath), 'Incremental archive SQL migration must exist');
      const archiveSql = readFileSync(archiveMigrationPath, 'utf-8');

      for (const sql of [mainSql, archiveSql]) {
        assert.match(sql, /ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false/i);
        assert.match(sql, /AFTER INSERT OR UPDATE OF nom_client, statut ON public\.chantiers/i);
        assert.match(sql, /NEW\.statut = 'termine'/i);
        assert.match(sql, /CREATE OR REPLACE FUNCTION public\.can_post_in_chat_channel/i);
        assert.match(sql, /c\.is_archived = false/i);
        assert.match(sql, /ch\.statut <> 'termine'/i);
        assert.match(sql, /public\.can_post_in_chat_channel\(channel_id\)/i);
      }
    });

    it('renders collapsible Chantiers terminés / archivés section at bottom and read-only room UI', () => {
      const chatPreview = readFileSync(chatPreviewPath, 'utf-8');
      const chatRoom = readFileSync(chatRoomViewPath, 'utf-8');
      const useChatSrc = readFileSync(useChatPath, 'utf-8');

      assert.match(useChatSrc, /archivedChantierChannels/);
      assert.match(useChatSrc, /!c\.isArchived/);
      assert.match(useChatSrc, /Boolean\(c\.isArchived\)/);
      assert.match(useChatSrc, /targetConv\?\.isArchived/);

      const chantierIdx = chatPreview.indexOf('Canaux par chantier');
      const archivedIdx = chatPreview.indexOf('Chantiers terminés / archivés');
      assert.ok(
        chantierIdx !== -1 && archivedIdx !== -1 && chantierIdx < archivedIdx,
        'Archived section must appear after active chantier channels at the bottom'
      );
      assert.match(chatPreview, /useState\(false\)/, 'Archived section must be collapsed by default');
      assert.match(chatPreview, /aria-expanded=\{isArchivedExpanded\}/);
      assert.match(chatPreview, /archivedChantierChannels/);

      assert.match(chatRoom, /Lecture seule/);
      assert.match(chatRoom, /Chantier terminé — Discussion archivée/);
      assert.match(chatRoom, /if \(isArchived\) return;/);
      assert.match(chatRoom, /!isArchived/);
      assert.match(chatRoom, /onDiscardMessage/);
      assert.ok(
        chatRoom.split('\n').length <= 300,
        `ChatRoomView.tsx must stay <= 300 lines (got ${chatRoom.split('\n').length})`
      );
    });

    it('marks completed chantiers as archived, sorts them below active chantiers and keeps Demo seed consistent', () => {
      const fixedNow = new Date('2026-11-27T14:00:00.000Z');
      const seed = generateDemoChatSeed(fixedNow);

      const archivedDemoChantier = INITIAL_CHANTIERS.find((c) => c.statut === 'termine');
      assert.ok(archivedDemoChantier, 'Demo seed should include a completed chantier');
      assert.ok(
        seed.channels.some((ch) => ch.chantier_id === archivedDemoChantier.id && ch.is_archived === true),
        'Demo chat seed should mark the completed chantier channel as archived'
      );

      const channels: ChatChannelRecord[] = [
        {
          id: MAIN_TEAM_CHANNEL_ID,
          title: 'Équipe',
          category: 'equipe',
          chantier_id: null,
        },
        {
          id: 'ch-done-by-status',
          title: 'Chantier Terminé (via statut)',
          category: 'chantier',
          chantier_id: 'chantier-done',
          is_archived: false,
        },
        {
          id: 'ch-done-by-flag',
          title: 'Chantier Archivé (via flag)',
          category: 'chantier',
          chantier_id: 'chantier-flagged',
          is_archived: true,
        },
        {
          id: 'ch-active',
          title: 'Chantier Actif',
          category: 'chantier',
          chantier_id: 'chantier-active',
          is_archived: false,
        },
      ];

      const messages: ChatMessageRecord[] = [
        {
          id: 'm-done-recent',
          channel_id: 'ch-done-by-status',
          sender_id: PROFILE_IDS.MARC,
          content: 'Dernier message juste avant clôture',
          created_at: '2026-11-27T13:59:00.000Z',
          synced: true,
        },
        {
          id: 'm-active-older',
          channel_id: 'ch-active',
          sender_id: PROFILE_IDS.MARC,
          content: 'Message plus ancien sur chantier actif',
          created_at: '2026-11-27T08:00:00.000Z',
          synced: true,
        },
      ];

      const convs = buildChatConversations({
        channels,
        messages,
        members: [],
        profiles: [{ id: PROFILE_IDS.MARC, nom: 'Vasseur', prenom: 'Marc', role: 'chef_equipe' }],
        affectations: [],
        chantiers: [
          {
            id: 'chantier-done',
            nom_client: 'Chantier Terminé (via statut)',
            adresse: '1 rue A',
            statut: 'termine',
          },
          {
            id: 'chantier-active',
            nom_client: 'Chantier Actif',
            adresse: '2 rue B',
            statut: 'en_cours',
          },
        ],
        currentUserId: PROFILE_IDS.JEAN,
        currentUserRole: 'chef_equipe',
        now: fixedNow,
      });

      assert.equal(convs[0].id, MAIN_TEAM_CHANNEL_ID);
      assert.equal(convs[0].isArchived, false);
      // Même si le chantier terminé a un message plus récent, le chantier actif passe avant les archivés
      assert.equal(convs[1].id, 'ch-active');
      assert.equal(convs[1].isArchived, false);
      assert.equal(convs[2].id, 'ch-done-by-status');
      assert.equal(convs[2].isArchived, true);
      assert.equal(convs[2].chantierStatut, 'termine');
      assert.equal(convs[3].id, 'ch-done-by-flag');
      assert.equal(convs[3].isArchived, true);
    });

    it('blocks sendMessage on archived or completed chantier channels and syncs archive flag on updateChantierStatut', async (t) => {
      const origIndexedDB = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
      const origLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;

      const store = new Map<string, string>([['paysage_is_demo', 'true']]);
      Object.defineProperty(globalThis, 'localStorage', {
        value: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, v),
          removeItem: (k: string) => store.delete(k),
        },
        configurable: true,
      });
      Object.defineProperty(globalThis, 'indexedDB', {
        value: {},
        configurable: true,
      });

      const channelsMap = new Map<string, ChatChannelRecord>([
        [
          'ch-archived',
          {
            id: 'ch-archived',
            title: 'Chantier Clos',
            category: 'chantier',
            chantier_id: 'chantier-1',
            is_archived: true,
          },
        ],
        [
          'ch-linked-termine',
          {
            id: 'ch-linked-termine',
            title: 'Chantier Lié Terminé',
            category: 'chantier',
            chantier_id: 'chantier-2',
            is_archived: false,
          },
        ],
      ]);
      const chantiersMap = new Map<
        string,
        { id: string; nom_client: string; adresse: string; statut: ChantierStatut }
      >([
        [
          'chantier-1',
          { id: 'chantier-1', nom_client: 'Clos', adresse: '1 rue', statut: 'en_cours' },
        ],
        [
          'chantier-2',
          { id: 'chantier-2', nom_client: 'Terminé', adresse: '2 rue', statut: 'termine' },
        ],
      ]);

      let msgWrites = 0;
      const getChStub = t.mock.method(db.chat_channels, 'get', async (id: string) => channelsMap.get(id));
      const getChantierStub = t.mock.method(db.chantiers, 'get', async (id: string) => chantiersMap.get(id));
      const putMsgStub = t.mock.method(db.chat_messages, 'put', async () => {
        msgWrites++;
        return '';
      });
      const updChantierStub = t.mock.method(
        db.chantiers,
        'update',
        async (id: string, patch: { statut?: 'en_attente' | 'en_cours' | 'termine' }) => {
          const cur = chantiersMap.get(id);
          if (cur && patch.statut) chantiersMap.set(id, { ...cur, statut: patch.statut });
          return 1;
        }
      );
      const whereChStub = t.mock.method(db.chat_channels, 'where', () => ({
        equals: (chantierId: string) => ({
          first: async () => [...channelsMap.values()].find((c) => c.chantier_id === chantierId),
        }),
      }));
      const updChStub = t.mock.method(
        db.chat_channels,
        'update',
        async (id: string, patch: Partial<ChatChannelRecord>) => {
          const cur = channelsMap.get(id);
          if (cur) channelsMap.set(id, { ...cur, ...patch });
          return 1;
        }
      );
      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: null },
        error: null,
      }));

      try {
        await assert.rejects(
          () =>
            sendMessage({
              channelId: 'ch-archived',
              senderId: PROFILE_IDS.JEAN,
              senderName: 'Jean Dupont',
              content: 'Message tardif',
              isDemo: true,
            }),
          /lecture seule/
        );
        await assert.rejects(
          () =>
            sendMessage({
              channelId: 'ch-linked-termine',
              senderId: PROFILE_IDS.JEAN,
              senderName: 'Jean Dupont',
              content: 'Message sur chantier terminé',
              isDemo: true,
            }),
          /lecture seule/
        );
        assert.equal(msgWrites, 0);

        // Passer chantier-1 à 'termine' archive son canal automatiquement
        const resArchive = await updateChantierStatut('chantier-1', 'termine');
        assert.equal(resArchive.ok, true);
        assert.equal(channelsMap.get('ch-archived')?.is_archived, true);

        // Rouvrir chantier-2 à 'en_cours' désarchive son canal automatiquement
        const resReopen = await updateChantierStatut('chantier-2', 'en_cours');
        assert.equal(resReopen.ok, true);
        assert.equal(chantiersMap.get('chantier-2')?.statut, 'en_cours');
        assert.equal(channelsMap.get('ch-linked-termine')?.is_archived, false);
      } finally {
        getChStub.mock.restore();
        getChantierStub.mock.restore();
        putMsgStub.mock.restore();
        updChantierStub.mock.restore();
        whereChStub.mock.restore();
        updChStub.mock.restore();
        sessionStub.mock.restore();
        Object.defineProperty(globalThis, 'indexedDB', {
          value: origIndexedDB,
          configurable: true,
        });
        Object.defineProperty(globalThis, 'localStorage', {
          value: origLocalStorage,
          configurable: true,
        });
      }
    });

    it('updates db.chantiers before notifying chat on updateChantier reopen (online & fallback) and keeps ChatRoomView unarchived', async (t) => {
      const origNav = globalThis.navigator;
      const origIndexedDB = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
      const origLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;

      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
      });
      Object.defineProperty(globalThis, 'indexedDB', {
        value: {},
        configurable: true,
      });
      Object.defineProperty(globalThis, 'localStorage', {
        value: {
          getItem: () => null,
          setItem: () => {},
          removeItem: () => {},
        },
        configurable: true,
      });

      const chantiersMap = new Map<string, Chantier>([
        [
          'c-reopen',
          {
            id: 'c-reopen',
            nom_client: 'Parc Réouvert',
            adresse: '1 rue du Parc',
            statut: 'termine',
          },
        ],
      ]);
      const channelsMap = new Map<string, ChatChannelRecord>([
        [
          'ch-reopen',
          {
            id: 'ch-reopen',
            title: 'Parc Réouvert',
            category: 'chantier',
            chantier_id: 'c-reopen',
            is_archived: true,
          },
        ],
      ]);

      const snapshotsAtNotify: Array<{ chantierStatut?: ChantierStatut; channelArchived?: boolean }> = [];
      const unsub = subscribeChatUpdates(() => {
        snapshotsAtNotify.push({
          chantierStatut: chantiersMap.get('c-reopen')?.statut,
          channelArchived: channelsMap.get('ch-reopen')?.is_archived,
        });
      });

      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: { user: { id: 'sup-1' } } },
        error: null,
      }));
      const fromStub = t.mock.method(supabase, 'from', (table: string) => {
        if (table === 'chantiers') {
          return {
            update: () => ({
              eq: async () => ({ error: null }),
            }),
          };
        }
        if (table === 'chat_channels') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: 'ch-reopen',
                    title: 'Parc Réouvert v2',
                    category: 'chantier',
                    chantier_id: 'c-reopen',
                    is_archived: false,
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {};
      });
      const updChantierStub = t.mock.method(
        db.chantiers,
        'update',
        async (id: string, patch: Partial<Chantier>) => {
          const cur = chantiersMap.get(id);
          if (cur) chantiersMap.set(id, { ...cur, ...patch });
          return 1;
        }
      );
      const putChStub = t.mock.method(
        db.chat_channels,
        'put',
        async (row: ChatChannelRecord) => {
          channelsMap.set(row.id, row);
          return row.id;
        }
      );

      try {
        const res = await updateChantier('c-reopen', {
          nom_client: 'Parc Réouvert v2',
          adresse: '1 rue du Parc',
          statut: 'en_cours',
        });

        assert.equal(res.ok, true);
        assert.equal(snapshotsAtNotify.length, 1);
        assert.equal(snapshotsAtNotify[0].chantierStatut, 'en_cours');
        assert.equal(snapshotsAtNotify[0].channelArchived, false);
      } finally {
        unsub();
        sessionStub.mock.restore();
        fromStub.mock.restore();
        updChantierStub.mock.restore();
        putChStub.mock.restore();
        Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
        Object.defineProperty(globalThis, 'indexedDB', { value: origIndexedDB, configurable: true });
        Object.defineProperty(globalThis, 'localStorage', {
          value: origLocalStorage,
          configurable: true,
        });
      }
    });

    it('skips Supabase insert for locally archived drafts in syncPendingChatMessages, translates remote archive RLS, and discards only unsynced drafts', async (t) => {
      const origNav = globalThis.navigator;
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
      });

      const channelsMap = new Map<string, ChatChannelRecord>([
        [
          'ch-local-archived',
          {
            id: 'ch-local-archived',
            title: 'Local Clos',
            category: 'chantier',
            chantier_id: 'c-1',
            is_archived: true,
          },
        ],
        [
          'ch-remote-archived',
          {
            id: 'ch-remote-archived',
            title: 'Clos Côté Serveur',
            category: 'chantier',
            chantier_id: 'c-2',
            is_archived: false,
          },
        ],
      ]);
      const messagesMap = new Map<string, ChatMessageRecord>([
        [
          'draft-local-archived',
          {
            id: 'draft-local-archived',
            channel_id: 'ch-local-archived',
            sender_id: 'u1',
            content: 'Brouillon obsolète',
            created_at: '2026-11-27T10:00:00.000Z',
            synced: false,
            error: null,
          },
        ],
        [
          'draft-remote-archived',
          {
            id: 'draft-remote-archived',
            channel_id: 'ch-remote-archived',
            sender_id: 'u1',
            content: 'Brouillon avant clôture distante',
            created_at: '2026-11-27T10:01:00.000Z',
            synced: false,
            error: null,
          },
        ],
        [
          'msg-synced-keep',
          {
            id: 'msg-synced-keep',
            channel_id: 'ch-local-archived',
            sender_id: 'u1',
            content: 'Message validé serveur',
            created_at: '2026-11-27T09:00:00.000Z',
            synced: true,
            error: null,
          },
        ],
      ]);

      const insertedIds: string[] = [];
      const getChStub = t.mock.method(db.chat_channels, 'get', async (id: string) => channelsMap.get(id));
      const updChStub = t.mock.method(
        db.chat_channels,
        'update',
        async (id: string, patch: Partial<ChatChannelRecord>) => {
          const cur = channelsMap.get(id);
          if (cur) channelsMap.set(id, { ...cur, ...patch });
          return 1;
        }
      );
      const getChantierStub = t.mock.method(db.chantiers, 'get', async () => undefined);
      const filterMsgStub = t.mock.method(
        db.chat_messages,
        'filter',
        (fn: (m: ChatMessageRecord) => boolean) => ({
          toArray: async () => [...messagesMap.values()].filter(fn),
        })
      );
      const getMsgStub = t.mock.method(db.chat_messages, 'get', async (id: string) => messagesMap.get(id));
      const delMsgStub = t.mock.method(db.chat_messages, 'delete', async (id: string) => {
        messagesMap.delete(id);
      });
      const updMsgStub = t.mock.method(
        db.chat_messages,
        'update',
        async (id: string, patch: Partial<ChatMessageRecord>) => {
          const cur = messagesMap.get(id);
          if (cur) messagesMap.set(id, { ...cur, ...patch });
          return 1;
        }
      );
      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: { user: { id: 'u1' } } },
        error: null,
      }));
      const fromStub = t.mock.method(supabase, 'from', (table: string) => {
        if (table === 'chat_messages') {
          return {
            insert: (payload: { id: string }) => {
              insertedIds.push(payload.id);
              return {
                select: () => ({
                  single: async () => ({
                    data: null,
                    error: { code: '42501', message: 'new row violates row-level security policy' },
                  }),
                }),
              };
            },
          };
        }
        if (table === 'chat_channels') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: 'ch-remote-archived', is_archived: true },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {};
      });

      try {
        const res = await syncPendingChatMessages();
        assert.equal(res.success, 0);
        assert.equal(res.failed, 2);
        // Aucun appel insert pour draft-local-archived déjà connu comme archivé
        assert.deepEqual(insertedIds, ['draft-remote-archived']);
        assert.match(messagesMap.get('draft-local-archived')?.error || '', /archivée/);
        assert.match(messagesMap.get('draft-remote-archived')?.error || '', /lecture seule/);
        assert.equal(channelsMap.get('ch-remote-archived')?.is_archived, true);

        // Suppression uniquement des brouillons non synchronisés
        await deleteLocalChatMessage('draft-local-archived');
        await deleteLocalChatMessage('msg-synced-keep');
        assert.equal(messagesMap.has('draft-local-archived'), false);
        assert.equal(messagesMap.has('msg-synced-keep'), true);
      } finally {
        getChStub.mock.restore();
        updChStub.mock.restore();
        getChantierStub.mock.restore();
        filterMsgStub.mock.restore();
        getMsgStub.mock.restore();
        delMsgStub.mock.restore();
        updMsgStub.mock.restore();
        sessionStub.mock.restore();
        fromStub.mock.restore();
        Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
      }
    });

    it('reconciles stale local chantiers during pullRemoteChat when a chantier is reopened remotely', async (t) => {
      const origNav = globalThis.navigator;
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
      });

      const localChantiers = new Map<string, Chantier>([
        [
          'c-reopened',
          {
            id: 'c-reopened',
            nom_client: 'Villa Réouverte',
            adresse: '10 rue des Fleurs',
            statut: 'termine',
          },
        ],
      ]);
      const localChannels = new Map<string, ChatChannelRecord>();

      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: { user: { id: 'u1' } } },
        error: null,
      }));
      const fromStub = t.mock.method(supabase, 'from', (table: string) => {
        if (table === 'chat_channels') {
          return {
            select: async () => ({
              data: [
                {
                  id: 'ch-reopened',
                  title: 'Villa Réouverte',
                  category: 'chantier',
                  chantier_id: 'c-reopened',
                  is_archived: false,
                },
              ],
              error: null,
            }),
          };
        }
        if (table === 'chantiers') {
          return {
            select: () => ({
              in: async () => ({
                data: [
                  {
                    id: 'c-reopened',
                    nom_client: 'Villa Réouverte',
                    adresse: '10 rue des Fleurs',
                    statut: 'en_cours',
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'chat_channel_members') {
          return { select: () => ({ eq: async () => ({ data: [], error: null }) }) };
        }
        if (table === 'chat_messages') {
          return {
            select: () => ({ order: () => ({ limit: async () => ({ data: [], error: null }) }) }),
          };
        }
        return {};
      });

      const chColStub = t.mock.method(db.chat_channels, 'toCollection', () => ({
        primaryKeys: async () => [...localChannels.keys()],
      }));
      const chBulkPutStub = t.mock.method(db.chat_channels, 'bulkPut', async (rows: ChatChannelRecord[]) => {
        rows.forEach((r) => localChannels.set(r.id, r));
        return '';
      });
      const chantiersArrStub = t.mock.method(db.chantiers, 'toArray', async () => [
        ...localChantiers.values(),
      ]);
      const chantiersBulkPutStub = t.mock.method(db.chantiers, 'bulkPut', async (rows: Chantier[]) => {
        rows.forEach((r) => localChantiers.set(r.id, r));
        return '';
      });
      const memArrStub = t.mock.method(db.chat_channel_members, 'toArray', async () => []);
      const prArrStub = t.mock.method(db.profiles, 'toArray', async () => []);
      const msgArrStub = t.mock.method(db.chat_messages, 'toArray', async () => []);
      const msgFilterStub = t.mock.method(db.chat_messages, 'filter', () => ({
        toArray: async () => [],
      }));

      try {
        await pullRemoteChat();
        assert.equal(localChantiers.get('c-reopened')?.statut, 'en_cours');
        assert.equal(localChannels.get('ch-reopened')?.is_archived, false);
      } finally {
        sessionStub.mock.restore();
        fromStub.mock.restore();
        chColStub.mock.restore();
        chBulkPutStub.mock.restore();
        chantiersArrStub.mock.restore();
        chantiersBulkPutStub.mock.restore();
        memArrStub.mock.restore();
        prArrStub.mock.restore();
        msgArrStub.mock.restore();
        msgFilterStub.mock.restore();
        Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
      }
    });

    it('backfills completed demo chantier FONTAINE in ensureSeedData for existing Demo caches', async (t) => {
      const chantiers = new Map<string, Chantier>([
        [CHANTIER_IDS.LAURENT, INITIAL_CHANTIERS[0]],
      ]);
      const channels = new Map<string, ChatChannelRecord>([
        [
          DEMO_CHANNEL_IDS.LAURENT,
          {
            id: DEMO_CHANNEL_IDS.LAURENT,
            title: 'Villa Laurent',
            category: 'chantier',
            chantier_id: CHANTIER_IDS.LAURENT,
          },
        ],
      ]);
      const messages = new Map<string, ChatMessageRecord>();
      const members = new Map<string, ChatChannelMemberRecord>();

      const chCountStub = t.mock.method(db.chantiers, 'count', async () => chantiers.size);
      const chGetStub = t.mock.method(db.chantiers, 'get', async (id: string) => chantiers.get(id));
      const chPutStub = t.mock.method(db.chantiers, 'put', async (row: Chantier) => {
        chantiers.set(row.id, row);
        return row.id;
      });
      const prCountStub = t.mock.method(db.profiles, 'count', async () => 1);
      const prGetStub = t.mock.method(db.profiles, 'get', async () => ({ id: PROFILE_IDS.JEAN }));
      const affCountStub = t.mock.method(db.affectations, 'count', async () => 1);
      const affBulkPutStub = t.mock.method(db.affectations, 'bulkPut', async () => '');
      const ccCountStub = t.mock.method(db.chat_channels, 'count', async () => channels.size);
      const ccGetStub = t.mock.method(db.chat_channels, 'get', async (id: string) => channels.get(id));
      const ccPutStub = t.mock.method(db.chat_channels, 'put', async (row: ChatChannelRecord) => {
        channels.set(row.id, row);
        return row.id;
      });
      const cmBulkPutStub = t.mock.method(db.chat_messages, 'bulkPut', async (rows: ChatMessageRecord[]) => {
        rows.forEach((r) => messages.set(r.id, r));
        return '';
      });
      const memBulkPutStub = t.mock.method(
        db.chat_channel_members,
        'bulkPut',
        async (rows: ChatChannelMemberRecord[]) => {
          rows.forEach((r) => members.set(r.id, r));
          return '';
        }
      );

      try {
        await ensureSeedData();
        assert.equal(chantiers.get(CHANTIER_IDS.FONTAINE)?.statut, 'termine');
        assert.equal(channels.get(DEMO_CHANNEL_IDS.FONTAINE)?.is_archived, true);
        assert.ok(messages.size > 0);
        assert.ok(members.size > 0);
      } finally {
        chCountStub.mock.restore();
        chGetStub.mock.restore();
        chPutStub.mock.restore();
        prCountStub.mock.restore();
        prGetStub.mock.restore();
        affCountStub.mock.restore();
        affBulkPutStub.mock.restore();
        ccCountStub.mock.restore();
        ccGetStub.mock.restore();
        ccPutStub.mock.restore();
        cmBulkPutStub.mock.restore();
        memBulkPutStub.mock.restore();
      }
    });
  });
});
