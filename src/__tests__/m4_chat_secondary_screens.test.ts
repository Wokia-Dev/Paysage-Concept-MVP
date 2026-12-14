import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readChantiersBundle, readChatBundle, readPlusBundle } from './helpers/sourceReader.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = resolve(__dirname, '../..');

describe('Milestone 4: Chat UI & Secondary Screens Polish (R6 & R2)', () => {
  const chatRoomViewPath = resolve(projectRoot, 'src/components/modules/ChatRoomView.tsx');
  const chatTypesPath = resolve(projectRoot, 'src/types/chat.ts');
  const equipePath = resolve(projectRoot, 'src/pages/Equipe.tsx');
  const formattersPath = resolve(projectRoot, 'src/lib/formatters.ts');

  const chatPreviewContent = readChatBundle();
  const chatRoomViewContent = readFileSync(chatRoomViewPath, 'utf-8');
  const chatTypesContent = readFileSync(chatTypesPath, 'utf-8');
  const equipeContent = readFileSync(equipePath, 'utf-8');
  const formattersContent = readFileSync(formattersPath, 'utf-8');
  const plusContent = readPlusBundle();
  const chantiersContent = readChantiersBundle();

  describe('Tier 1: Feature Coverage — Chat UI Redesign (R6)', () => {
    it('declares static chat types with channel categories and message models', () => {
      assert.ok(existsSync(chatTypesPath), 'src/types/chat.ts must exist');
      assert.match(
        chatTypesContent,
        /ChannelCategory\s*=\s*['"]equipe['"]\s*\|\s*['"]chantier['"]/,
        'chat.ts must define ChannelCategory with equipe and chantier (without direction)'
      );
      assert.match(chatTypesContent, /ChatMessage/, 'chat.ts must define ChatMessage');
      assert.match(chatTypesContent, /ChatConversation/, 'chat.ts must define ChatConversation');
    });

    it('renders main team channel first on top followed by chantier channels without Direction or filter/search clutter', () => {
      assert.match(chatPreviewContent, /Canal principal/, 'ChatPreview must render Canal principal section first');
      assert.match(chatPreviewContent, /Canaux par chantier/, 'ChatPreview must render Canaux par chantier section below');
      assert.match(chatPreviewContent, /equipeChannels/, 'ChatPreview must render main equipe channel(s) on top');
      assert.match(chatPreviewContent, /chantierChannels/, 'ChatPreview must render chantier channels below');
      assert.doesNotMatch(chatPreviewContent, /Direction/i, 'ChatPreview must not expose Direction tab or channel');
    });

    it('renders Accent Terracotta unread counter badges with exact design specification', () => {
      assert.match(
        chatPreviewContent,
        /bg-terracotta text-white text-\[11px\] font-bold px-2 py-0\.5 rounded-full/,
        'Unread badges must strictly match the exact Terracotta pill specification'
      );
    });

    it('renders channel cards with outdoor-friendly >= 56px touch target height', () => {
      assert.match(
        chatPreviewContent,
        /min-h-\[56px\]/,
        'Channel cards in ChatPreview must enforce min 56px height'
      );
    });

    it('renders interactive preview room with Forest Green and Warm Sand bubbles', () => {
      assert.ok(existsSync(chatRoomViewPath), 'ChatRoomView component must exist');

      // Outgoing bubble: Forest Green
      assert.match(
        chatRoomViewContent,
        /bg-foret text-blanc rounded-2xl rounded-tr-xs shadow-xs/,
        'Outgoing message bubble must match exact Forest Green specification'
      );

      // Incoming bubble: Warm Light Sand
      assert.match(
        chatRoomViewContent,
        /bg-sable\/80 text-foret rounded-2xl rounded-tl-xs border border-sable/,
        'Incoming message bubble must match exact Warm Sand specification'
      );
    });

    it('provides minimum 48x48px hit area on Chat preview room Back button', () => {
      assert.match(
        chatRoomViewContent,
        /min-w-\[48px\]\s+min-h-\[48px\]/,
        'Back button in Chat preview room must enforce minimum 48x48px touch target'
      );
    });

    it('provides ergonomic input form with minimum 48px send button and text box', () => {
      assert.match(
        chatRoomViewContent,
        /<input[\s\S]*?min-h-\[48px\]/,
        'Chat input field must satisfy min 48px height'
      );
      assert.match(
        chatRoomViewContent,
        /<button[\s\S]*?min-w-\[48px\]\s+min-h-\[48px\]/,
        'Send button in Chat room must satisfy min 48x48px touch target'
      );
    });

    it('delegates Supabase & Dexie access to useChat / chatService rather than calling them in presentation components', () => {
      const chatPageOnly = readFileSync(resolve(projectRoot, 'src/pages/ChatPreview.tsx'), 'utf-8');
      assert.doesNotMatch(
        chatPageOnly,
        /supabase\.channel|supabase\.from\(/i,
        'ChatPreview presentation component must NOT call Supabase directly'
      );
      assert.doesNotMatch(
        chatRoomViewContent,
        /supabase\.channel|supabase\.from\(/i,
        'ChatRoomView presentation component must NOT call Supabase directly'
      );
      assert.match(chatPageOnly, /useChat/, 'ChatPreview must delegate state & sync to useChat');
    });
  });

  describe('Tier 2: Feature Coverage — Secondary Screens Polish (R2)', () => {
    describe('Équipe Screen (Equipe.tsx)', () => {
      it('applies biophilic styling with organic rounded borders and soft shadows', () => {
        assert.match(equipeContent, /text-foret/, 'Équipe must use text-foret');
        assert.match(equipeContent, /rounded-2xl sm:rounded-3xl/, 'Cards must use rounded-2xl/3xl');
        assert.match(equipeContent, /shadow-soft/, 'Cards must use soft diffuse shadows');
      });

      it('enforces minimum 48px touch targets on search and role filter tabs', () => {
        assert.match(
          equipeContent,
          /<input[\s\S]*?min-h-\[48px\]/,
          'Search input must enforce min 48px height'
        );
        assert.match(
          equipeContent,
          /min-h-\[48px\]\s+px-4\s+rounded-2xl/,
          'Filter tabs must enforce min 48px height'
        );
      });

      it('enforces minimum 48x48px touch targets for direct phone and SMS quick actions', () => {
        assert.match(
          equipeContent,
          /href=\{`tel:\$\{member\.telephone\}`\}[\s\S]*?min-w-\[48px\]\s+min-h-\[48px\]/,
          'Call action button must have min 48x48px hit area'
        );
        assert.match(
          equipeContent,
          /href=\{`sms:\$\{member\.telephone\}`\}[\s\S]*?min-w-\[48px\]\s+min-h-\[48px\]/,
          'SMS action button must have min 48x48px hit area'
        );
      });

      it('guarantees high contrast role badges compliant with WCAG AA', () => {
        assert.match(formattersContent, /text-amber-950/, 'Chef d equipe badge must use high contrast text');
        assert.match(formattersContent, /text-emerald-950/, 'Ouvrier badge must use high contrast text');
        assert.match(formattersContent, /text-sky-950/, 'Apprenti badge must use high contrast text');
        assert.match(formattersContent, /text-violet-950/, 'Stagiaire badge must use high contrast text');
        assert.doesNotMatch(equipeContent, /Direction\s*\/\s*Conducteur|label:\s*'Direction'/, 'Equipe must not display Direction');
      });
    });

    describe('Plus Screen (Plus.tsx)', () => {
      it('applies brand design tokens across profile and diagnostic cards', () => {
        assert.match(plusContent, /text-foret/, 'Plus must use text-foret');
        assert.match(plusContent, /rounded-2xl sm:rounded-3xl/, 'Cards must use rounded-2xl/3xl');
        assert.match(plusContent, /shadow-soft/, 'Cards must use shadow-soft');
      });

      it('enforces minimum 48px touch targets on all interactive buttons', () => {
        assert.match(
          plusContent,
          /onClick=\{handleSyncNow\}[\s\S]*?min-h-\[48px\]/,
          'Force sync button must have min-h-[48px]'
        );
        assert.match(
          plusContent,
          /onClick=\{handleResetDemoData\}[\s\S]*?min-h-\[48px\]/,
          'Reset demo data button must have min-h-[48px]'
        );
        assert.match(
          plusContent,
          /onClick=\{handleLogout\}[\s\S]*?min-h-\[48px\]/,
          'Logout button must have min-h-[48px]'
        );
      });
    });

    describe('Chantiers Screen (Chantiers.tsx)', () => {
      it('applies brand design tokens across header and site cards', () => {
        assert.match(chantiersContent, /text-foret/, 'Chantiers must use text-foret');
        assert.match(chantiersContent, /rounded-2xl sm:rounded-3xl/, 'Cards must use rounded-2xl/3xl');
        assert.match(chantiersContent, /shadow-soft/, 'Cards must use shadow-soft');
      });

      it('enforces minimum 48px touch targets on primary actions, search and filters', () => {
        assert.match(
          chantiersContent,
          /onClick=\{\(\) => catalog\.setIsCreateModalOpen\(true\)\}[\s\S]*?min-h-\[48px\]/,
          'Create chantier button must have min-h-[48px]'
        );
        assert.match(
          chantiersContent,
          /<input[\s\S]*?min-h-\[48px\]/,
          'Search input in Chantiers must have min-h-[48px]'
        );
        assert.match(
          chantiersContent,
          /catalog\.statusFilter === tab\.key[\s\S]*?min-h-\[48px\]/,
          'Status filter tabs must have min-h-[48px]'
        );
      });

      it('enforces minimum 48px touch targets on card quick actions (Modifier, Affecter, Détails)', () => {
        assert.match(
          chantiersContent,
          /onClick=\{\(\) => onEdit\(chantier\)\}[\s\S]*?min-h-\[48px\]/,
          'Modifier button must have min-h-[48px]'
        );
        assert.match(
          chantiersContent,
          /onClick=\{\(\) => onAssign\(chantier\)\}[\s\S]*?min-h-\[48px\]/,
          'Affecter button must have min-h-[48px]'
        );
        assert.match(
          chantiersContent,
          /<Link[\s\S]*?to=\{`\/chantier\/\$\{chantier\.id\}`\}[\s\S]*?min-h-\[48px\]/,
          'Details link must have min-h-[48px]'
        );
      });

      it('enforces minimum 48px touch targets on address GPS link', () => {
        assert.match(
          chantiersContent,
          /href=\{getMapsUrl\(chantier\.adresse\)\}[\s\S]*?min-h-\[48px\]/,
          'GPS navigation link must have min-h-[48px]'
        );
      });

      it('enforces minimum 48x48px touch targets on modal close buttons and form controls', () => {
        assert.match(
          chantiersContent,
          /onClick=\{onClose\}[\s\S]*?min-w-\[48px\]\s+min-h-\[48px\]/,
          'Modal close button must have min 48x48px hit area'
        );
      });
    });
  });

  describe('Tier 3: Cross-Feature Interactions — Real Chat State Transitions & Deep Linking', () => {
    it('supports deep linking to site chat channel via search params', () => {
      assert.match(
        chatPreviewContent,
        /searchParams\.get\(['"]channel['"]\)\s*\|\|\s*searchParams\.get\(['"]chantier['"]\)/,
        'Chat must read channel or chantier query param'
      );
    });

    it('marks channel as read via markChannelAsRead when user selects conversation', () => {
      assert.match(
        chatPreviewContent,
        /handleSelectConversation[\s\S]*?markChannelAsRead\(/,
        'Selecting a channel must persist last_read_at via markChannelAsRead'
      );
    });

    it('dispatches outgoing messages optimistically via sendMessage service', () => {
      assert.match(
        chatPreviewContent,
        /handleSendMessage[\s\S]*?sendMessage\(/,
        'Sending message must delegate to optimistic sendMessage service'
      );
      assert.match(
        chatRoomViewContent,
        /msg\.isOutgoing/,
        'ChatRoomView must differentiate outgoing messages'
      );
    });
  });
});
