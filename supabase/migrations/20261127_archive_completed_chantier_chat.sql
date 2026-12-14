-- ==============================================================================
-- PAYSAGE CONCEPT - ARCHIVAGE DES CANAUX DE CHANTIERS TERMINÉS (LECTURE SEULE)
-- Migration incrémentale idempotente pour projets ayant déjà exécuté
-- 20261127_create_real_chat.sql
--
-- À exécuter directement dans le "SQL Editor" de votre tableau de bord Supabase :
-- https://supabase.com/dashboard/project/cxcvngmniodppirpzzdz/sql
-- ==============================================================================

BEGIN;

-- 1. Colonne d'archivage sur public.chat_channels
ALTER TABLE public.chat_channels
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.chat_channels.is_archived
  IS 'Vrai lorsque le chantier associé est au statut termine (canal archivé en lecture seule)';

CREATE INDEX IF NOT EXISTS idx_chat_channels_archived
  ON public.chat_channels(category, is_archived);

-- 2. Mise à jour du trigger de cycle de vie sur public.chantiers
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

-- 3. Synchronisation immédiate des canaux existants (et backfill éventuel) avec le statut des chantiers
INSERT INTO public.chat_channels (title, category, chantier_id, is_archived)
SELECT c.nom_client, 'chantier', c.id, (c.statut = 'termine')
FROM public.chantiers c
ON CONFLICT (chantier_id) DO UPDATE
SET title = EXCLUDED.title,
    is_archived = EXCLUDED.is_archived,
    updated_at = now();

UPDATE public.chat_channels
SET is_archived = false,
    updated_at = now()
WHERE category = 'equipe'
  AND is_archived = true;

-- 4. Fonction helper & politique RLS bloquant l'écriture dans les canaux archivés / terminés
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

GRANT EXECUTE ON FUNCTION public.can_post_in_chat_channel(UUID) TO authenticated;

DROP POLICY IF EXISTS "chat_messages_insert_policy" ON public.chat_messages;
CREATE POLICY "chat_messages_insert_policy"
ON public.chat_messages FOR INSERT
TO authenticated
WITH CHECK (
  sender_id = auth.uid()
  AND public.can_post_in_chat_channel(channel_id)
);

COMMIT;
