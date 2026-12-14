-- ==============================================================================
-- PAYSAGE CONCEPT - MESSAGERIE TEMPS RÉEL (PHASE 2)
-- Tables : chat_channels, chat_channel_members, chat_messages
-- Sécurité : RLS par rôle / affectation + Trigger auto sur public.chantiers
-- Temps réel : Publication Supabase Realtime sur chat_messages & chat_channels
--
-- À exécuter directement dans le "SQL Editor" de votre tableau de bord Supabase :
-- https://supabase.com/dashboard/project/cxcvngmniodppirpzzdz/sql
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. TABLES DE MESSAGERIE
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.chat_channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('equipe', 'chantier')),
  chantier_id UUID UNIQUE REFERENCES public.chantiers(id) ON DELETE CASCADE,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT chat_channels_category_chantier_check CHECK (
    (category = 'equipe' AND chantier_id IS NULL)
    OR (category = 'chantier' AND chantier_id IS NOT NULL)
  )
);

ALTER TABLE public.chat_channels
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false;

COMMENT ON TABLE public.chat_channels IS 'Canaux de discussion (canal principal équipe + 1 canal par chantier)';
COMMENT ON COLUMN public.chat_channels.is_archived IS 'Vrai lorsque le chantier associé est au statut termine (canal archivé en lecture seule)';

CREATE TABLE IF NOT EXISTS public.chat_channel_members (
  channel_id UUID NOT NULL REFERENCES public.chat_channels(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  PRIMARY KEY (channel_id, profile_id)
);

COMMENT ON TABLE public.chat_channel_members IS 'Membres explicites et horodatage de dernière lecture (last_read_at) pour le calcul des non-lus';

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id UUID NOT NULL REFERENCES public.chat_channels(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK (char_length(trim(content)) > 0 AND char_length(content) <= 4000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.chat_messages IS 'Messages texte des canaux de discussion équipe et chantiers';

-- ------------------------------------------------------------------------------
-- 2. INDEX DE PERFORMANCE
-- ------------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_chat_channels_category
  ON public.chat_channels(category);

CREATE INDEX IF NOT EXISTS idx_chat_channels_archived
  ON public.chat_channels(category, is_archived);

CREATE INDEX IF NOT EXISTS idx_chat_channels_chantier_id
  ON public.chat_channels(chantier_id);

CREATE INDEX IF NOT EXISTS idx_chat_channel_members_profile_id
  ON public.chat_channel_members(profile_id);

CREATE INDEX IF NOT EXISTS idx_chat_messages_channel_created
  ON public.chat_messages(channel_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_messages_sender_id
  ON public.chat_messages(sender_id);

-- ------------------------------------------------------------------------------
-- 3. TRIGGERS UPDATED_AT & CYCLE DE VIE AUTOMATIQUE DES CANAUX CHANTIER
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_chat_channels_updated_at ON public.chat_channels;
CREATE TRIGGER trg_chat_channels_updated_at
BEFORE UPDATE ON public.chat_channels
FOR EACH ROW
EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_chat_channel_members_updated_at ON public.chat_channel_members;
CREATE TRIGGER trg_chat_channel_members_updated_at
BEFORE UPDATE ON public.chat_channel_members
FOR EACH ROW
EXECUTE FUNCTION public.handle_updated_at();

-- Crée, met à jour ou archive automatiquement le canal associé lorsqu'un chantier est créé, renommé ou terminé
CREATE OR REPLACE FUNCTION public.sync_chantier_chat_channel()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.chat_channels (title, category, chantier_id, is_archived)
  VALUES (NEW.nom_client, 'chantier', NEW.id, (NEW.statut = 'termine'))
  ON CONFLICT (chantier_id) DO UPDATE
  SET title = EXCLUDED.title,
      is_archived = EXCLUDED.is_archived,
      updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_chantiers_sync_chat_channel ON public.chantiers;
CREATE TRIGGER trg_chantiers_sync_chat_channel
AFTER INSERT OR UPDATE OF nom_client, statut ON public.chantiers
FOR EACH ROW
EXECUTE FUNCTION public.sync_chantier_chat_channel();

-- ------------------------------------------------------------------------------
-- 4. INITIALISATION DU CANAL PRINCIPAL & BACKFILL DES CHANTIERS EXISTANTS
-- ------------------------------------------------------------------------------

-- Canal principal d'équipe (toujours affiché en premier tout en haut)
INSERT INTO public.chat_channels (id, title, category, chantier_id, is_archived)
VALUES (
  'e0000000-0000-4000-8000-000000000001',
  'Équipe Paysage Concept',
  'equipe',
  NULL,
  false
)
ON CONFLICT (id) DO UPDATE
SET title = EXCLUDED.title,
    category = 'equipe',
    is_archived = false;

-- Backfill automatique de tous les chantiers déjà présents en base
INSERT INTO public.chat_channels (title, category, chantier_id, is_archived)
SELECT c.nom_client, 'chantier', c.id, (c.statut = 'termine')
FROM public.chantiers c
ON CONFLICT (chantier_id) DO UPDATE
SET title = EXCLUDED.title,
    is_archived = EXCLUDED.is_archived,
    updated_at = now();

-- ------------------------------------------------------------------------------
-- 5. FONCTIONS HELPER & POLITIQUES ROW LEVEL SECURITY (RLS)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.can_access_chat_channel(p_channel_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.chat_channels c
    WHERE c.id = p_channel_id
      AND (
        c.category = 'equipe'
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid() AND p.role IN ('chef_equipe', 'admin')
        )
        OR EXISTS (
          SELECT 1 FROM public.chat_channel_members m
          WHERE m.channel_id = c.id AND m.profile_id = auth.uid()
        )
        OR (
          c.chantier_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.affectations a
            WHERE a.chantier_id = c.chantier_id AND a.profile_id = auth.uid()
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_join_chat_channel(p_channel_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.chat_channels c
    WHERE c.id = p_channel_id
      AND (
        c.category = 'equipe'
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid() AND p.role IN ('chef_equipe', 'admin')
        )
        OR (
          c.chantier_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.affectations a
            WHERE a.chantier_id = c.chantier_id AND a.profile_id = auth.uid()
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_post_in_chat_channel(p_channel_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.can_access_chat_channel(p_channel_id)
    AND EXISTS (
      SELECT 1
      FROM public.chat_channels c
      LEFT JOIN public.chantiers ch ON ch.id = c.chantier_id
      WHERE c.id = p_channel_id
        AND c.is_archived = false
        AND (ch.id IS NULL OR ch.statut <> 'termine')
    );
$$;

GRANT EXECUTE ON FUNCTION public.can_access_chat_channel(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_join_chat_channel(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_post_in_chat_channel(UUID) TO authenticated;

-- Activation RLS
ALTER TABLE public.chat_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_channel_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- Policies : chat_channels
DROP POLICY IF EXISTS "chat_channels_select_policy" ON public.chat_channels;
DROP POLICY IF EXISTS "chat_channels_insert_policy" ON public.chat_channels;
DROP POLICY IF EXISTS "chat_channels_update_policy" ON public.chat_channels;
DROP POLICY IF EXISTS "chat_channels_delete_policy" ON public.chat_channels;

CREATE POLICY "chat_channels_select_policy"
ON public.chat_channels FOR SELECT
TO authenticated
USING (public.can_access_chat_channel(id));

CREATE POLICY "chat_channels_insert_policy"
ON public.chat_channels FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role IN ('chef_equipe', 'admin')
  )
);

CREATE POLICY "chat_channels_update_policy"
ON public.chat_channels FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role IN ('chef_equipe', 'admin')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role IN ('chef_equipe', 'admin')
  )
);

CREATE POLICY "chat_channels_delete_policy"
ON public.chat_channels FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role IN ('chef_equipe', 'admin')
  )
);

-- Policies : chat_channel_members
DROP POLICY IF EXISTS "chat_channel_members_select_policy" ON public.chat_channel_members;
DROP POLICY IF EXISTS "chat_channel_members_insert_policy" ON public.chat_channel_members;
DROP POLICY IF EXISTS "chat_channel_members_update_policy" ON public.chat_channel_members;
DROP POLICY IF EXISTS "chat_channel_members_delete_policy" ON public.chat_channel_members;

CREATE POLICY "chat_channel_members_select_policy"
ON public.chat_channel_members FOR SELECT
TO authenticated
USING (public.can_access_chat_channel(channel_id));

CREATE POLICY "chat_channel_members_insert_policy"
ON public.chat_channel_members FOR INSERT
TO authenticated
WITH CHECK (
  (profile_id = auth.uid() AND public.can_join_chat_channel(channel_id))
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role IN ('chef_equipe', 'admin')
  )
);

CREATE POLICY "chat_channel_members_update_policy"
ON public.chat_channel_members FOR UPDATE
TO authenticated
USING (
  profile_id = auth.uid()
  AND public.can_access_chat_channel(channel_id)
)
WITH CHECK (
  profile_id = auth.uid()
  AND public.can_access_chat_channel(channel_id)
);

CREATE POLICY "chat_channel_members_delete_policy"
ON public.chat_channel_members FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role IN ('chef_equipe', 'admin')
  )
);

-- Policies : chat_messages
DROP POLICY IF EXISTS "chat_messages_select_policy" ON public.chat_messages;
DROP POLICY IF EXISTS "chat_messages_insert_policy" ON public.chat_messages;
DROP POLICY IF EXISTS "chat_messages_delete_policy" ON public.chat_messages;

CREATE POLICY "chat_messages_select_policy"
ON public.chat_messages FOR SELECT
TO authenticated
USING (public.can_access_chat_channel(channel_id));

CREATE POLICY "chat_messages_insert_policy"
ON public.chat_messages FOR INSERT
TO authenticated
WITH CHECK (
  sender_id = auth.uid()
  AND public.can_post_in_chat_channel(channel_id)
);

CREATE POLICY "chat_messages_delete_policy"
ON public.chat_messages FOR DELETE
TO authenticated
USING (
  sender_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role IN ('chef_equipe', 'admin')
  )
);

-- ------------------------------------------------------------------------------
-- 6. PUBLICATION SUPABASE REALTIME
-- ------------------------------------------------------------------------------

ALTER TABLE public.chat_messages REPLICA IDENTITY FULL;
ALTER TABLE public.chat_channels REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'chat_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'chat_channels'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_channels;
  END IF;
END $$;

COMMIT;
