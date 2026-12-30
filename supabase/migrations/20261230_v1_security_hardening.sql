-- ==============================================================================
-- PAYSAGE CONCEPT V1 - MIGRATION ADDITIVE DE DURCISSEMENT SÉCURITÉ & RLS
--
-- Objectifs (sans aucune suppression de données réelles) :
--   1. Exiger is_active = true sur les helpers d'accès et politiques RLS
--      (profiles, chantiers, affectations, pointages, chat_*, chantier_documents,
--      storage.objects).
--   2. Supprimer les anciennes politiques permissives héritées détectées par
--      l'audit live (profiles, chantiers, affectations).
--   2. Restreindre la lecture SELECT de public.pointages à ses propres lignes
--      pour ouvrier, apprenti et stagiaire (lecture complète conservée pour
--      chef_equipe et admin actifs).
--   3. Révoquer l'accès aux salons de chantier lorsqu'un employé non-superviseur
--      n'est plus affecté (public.affectations).
--   4. Resserrer le trigger guard_profile_sensitive_columns() (suppression du
--      bypass OR auth.uid() IS NULL et correction du test SECURITY DEFINER).
--
-- Script 100 % additif et idempotent à exécuter dans le "SQL Editor" Supabase
-- APRÈS avoir vérifié les migrations précédentes (voir docs/RELEASE_CHECKLIST_V1.md).
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. HELPERS D'AUTORISATION BASÉS SUR LE STATUT ACTIF (is_active = true)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_supervisor()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role IN ('chef_equipe', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND p.role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_active_supervisor() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_active_admin() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.is_active_user() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_supervisor() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_admin() TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. DURCISSEMENT DU TRIGGER & DES POLITIQUES RLS SUR PUBLIC.PROFILES
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS TRIGGER AS $$
DECLARE
  caller_is_admin BOOLEAN := false;
  jwt_role TEXT := '';
  raw_claims TEXT := NULLIF(current_setting('request.jwt.claims', true), '');
BEGIN
  jwt_role := NULLIF(current_setting('request.jwt.claim.role', true), '');
  IF jwt_role IS NULL AND raw_claims IS NOT NULL THEN
    BEGIN
      jwt_role := raw_claims::jsonb ->> 'role';
    EXCEPTION WHEN invalid_text_representation THEN
      jwt_role := '';
    END;
  END IF;
  jwt_role := COALESCE(jwt_role, '');

  -- Autorise explicitement service_role (Edge Functions) et les migrations / SQL Editor locaux.
  -- Ne se fie plus à `current_user` (toujours propriétaire dans SECURITY DEFINER)
  -- ni à `OR auth.uid() IS NULL` (qui laissait passer des appels non authentifiés).
  IF jwt_role = 'service_role'
     OR (jwt_role = '' AND session_user IN ('postgres', 'supabase_admin')) THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentification requise pour modifier un profil.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true
  ) INTO caller_is_admin;

  IF NOT caller_is_admin THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
       OR NEW.archived_at IS DISTINCT FROM OLD.archived_at
       OR NEW.heures_contrat_hebdo IS DISTINCT FROM OLD.heures_contrat_hebdo
    THEN
      RAISE EXCEPTION 'Seul un administrateur actif peut modifier le rôle, le statut actif ou le contrat hebdomadaire.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_guard_profile_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_guard_profile_sensitive_columns
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.guard_profile_sensitive_columns();

REVOKE ALL ON FUNCTION public.guard_profile_sensitive_columns() FROM PUBLIC;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert_policy" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_policy" ON public.profiles;
DROP POLICY IF EXISTS "profiles_delete_policy" ON public.profiles;
-- Anciennes politiques permissives détectées par l'audit live (SELECT USING true)
DROP POLICY IF EXISTS "Authenticated users can view profiles" ON public.profiles;
DROP POLICY IF EXISTS "Lecture des profils pour membres connectés" ON public.profiles;

-- Lecture : uniquement un utilisateur authentifié actif (bloque les JWT en cache après archivage)
CREATE POLICY "profiles_select_policy"
ON public.profiles FOR SELECT
TO authenticated
USING (public.is_active_user() OR id = auth.uid());

-- Note : permettre `id = auth.uid()` sur SELECT permet au client de lire son propre flag
-- `is_active = false` au moment du login/init afin d'afficher le message de compte désactivé
-- et de déclencher le signOut immédiat côté client, sans exposer l'annuaire.

CREATE POLICY "profiles_insert_policy"
ON public.profiles FOR INSERT
TO authenticated
WITH CHECK (public.is_active_admin());

CREATE POLICY "profiles_update_policy"
ON public.profiles FOR UPDATE
TO authenticated
USING (public.is_active_admin())
WITH CHECK (public.is_active_admin());

CREATE POLICY "profiles_delete_policy"
ON public.profiles FOR DELETE
TO authenticated
USING (false);

-- ------------------------------------------------------------------------------
-- 2b. DURCISSEMENT RLS SUR PUBLIC.CHANTIERS & PUBLIC.AFFECTATIONS
--     Supprime les anciennes politiques permissives héritées (`ALL USING (true)`,
--     `INSERT WITH CHECK (true)`, `UPDATE USING (true)`, `SELECT USING (true)`).
--     - SELECT : tout utilisateur authentifié actif (nécessaire au planning,
--       au sélecteur de pointage et à l'historique).
--     - INSERT / UPDATE / DELETE : superviseurs actifs (chef_equipe, admin).
-- ------------------------------------------------------------------------------

ALTER TABLE public.chantiers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can insert chantiers" ON public.chantiers;
DROP POLICY IF EXISTS "Authenticated users can update chantiers" ON public.chantiers;
DROP POLICY IF EXISTS "Authenticated users can view chantiers" ON public.chantiers;
DROP POLICY IF EXISTS "Lecture chantiers assignés ou admin" ON public.chantiers;
DROP POLICY IF EXISTS "chantiers_select_policy" ON public.chantiers;
DROP POLICY IF EXISTS "chantiers_insert_policy" ON public.chantiers;
DROP POLICY IF EXISTS "chantiers_update_policy" ON public.chantiers;
DROP POLICY IF EXISTS "chantiers_delete_policy" ON public.chantiers;

CREATE POLICY "chantiers_select_policy"
ON public.chantiers FOR SELECT
TO authenticated
USING (public.is_active_user());

CREATE POLICY "chantiers_insert_policy"
ON public.chantiers FOR INSERT
TO authenticated
WITH CHECK (public.is_active_supervisor());

CREATE POLICY "chantiers_update_policy"
ON public.chantiers FOR UPDATE
TO authenticated
USING (public.is_active_supervisor())
WITH CHECK (public.is_active_supervisor());

CREATE POLICY "chantiers_delete_policy"
ON public.chantiers FOR DELETE
TO authenticated
USING (public.is_active_supervisor());

ALTER TABLE public.affectations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can manage affectations" ON public.affectations;
DROP POLICY IF EXISTS "Authenticated users can view affectations" ON public.affectations;
DROP POLICY IF EXISTS "Lecture des affectations pour membres connectes" ON public.affectations;
DROP POLICY IF EXISTS "affectations_select_policy" ON public.affectations;
DROP POLICY IF EXISTS "affectations_insert_policy" ON public.affectations;
DROP POLICY IF EXISTS "affectations_update_policy" ON public.affectations;
DROP POLICY IF EXISTS "affectations_delete_policy" ON public.affectations;

CREATE POLICY "affectations_select_policy"
ON public.affectations FOR SELECT
TO authenticated
USING (public.is_active_user());

CREATE POLICY "affectations_insert_policy"
ON public.affectations FOR INSERT
TO authenticated
WITH CHECK (public.is_active_supervisor());

CREATE POLICY "affectations_update_policy"
ON public.affectations FOR UPDATE
TO authenticated
USING (public.is_active_supervisor())
WITH CHECK (public.is_active_supervisor());

CREATE POLICY "affectations_delete_policy"
ON public.affectations FOR DELETE
TO authenticated
USING (public.is_active_supervisor());

-- ------------------------------------------------------------------------------
-- 3. DURCISSEMENT RLS SUR PUBLIC.POINTAGES
--    - SELECT : propres pointages uniquement pour ouvrier/apprenti/stagiaire
--               tous les pointages pour chef_equipe/admin actifs
--    - INSERT / UPDATE / DELETE : is_active = true obligatoire
-- ------------------------------------------------------------------------------

ALTER TABLE public.pointages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pointages_select_policy" ON public.pointages;
DROP POLICY IF EXISTS "pointages_insert_policy" ON public.pointages;
DROP POLICY IF EXISTS "pointages_update_policy" ON public.pointages;
DROP POLICY IF EXISTS "pointages_delete_policy" ON public.pointages;

CREATE POLICY "pointages_select_policy"
ON public.pointages FOR SELECT
TO authenticated
USING (
  (auth.uid() = profile_id AND public.is_active_user())
  OR public.is_active_supervisor()
);

CREATE POLICY "pointages_insert_policy"
ON public.pointages FOR INSERT
TO authenticated
WITH CHECK (
  public.is_active_user()
  AND (
    auth.uid() = profile_id
    OR public.is_active_supervisor()
  )
);

CREATE POLICY "pointages_update_policy"
ON public.pointages FOR UPDATE
TO authenticated
USING (
  public.is_active_user()
  AND (
    auth.uid() = profile_id
    OR public.is_active_supervisor()
  )
)
WITH CHECK (
  public.is_active_user()
  AND (
    auth.uid() = profile_id
    OR public.is_active_supervisor()
  )
);

CREATE POLICY "pointages_delete_policy"
ON public.pointages FOR DELETE
TO authenticated
USING (
  public.is_active_user()
  AND (
    auth.uid() = profile_id
    OR public.is_active_supervisor()
  )
);

-- ------------------------------------------------------------------------------
-- 4. DURCISSEMENT DES HELPERS & POLITIQUES RLS CHAT
--    - is_active = true requis partout
--    - Désaffectation d'un chantier => révocation d'accès au salon chantier
--      pour les non-superviseurs (suppression du bypass via chat_channel_members)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.can_access_chat_channel(p_channel_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_active_user() AND EXISTS (
    SELECT 1
    FROM public.chat_channels c
    WHERE c.id = p_channel_id
      AND (
        c.category = 'equipe'
        OR public.is_active_supervisor()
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
  SELECT public.can_access_chat_channel(p_channel_id);
$$;

CREATE OR REPLACE FUNCTION public.can_post_in_chat_channel(p_channel_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_active_user()
    AND public.can_access_chat_channel(p_channel_id)
    AND EXISTS (
      SELECT 1
      FROM public.chat_channels c
      LEFT JOIN public.chantiers ch ON ch.id = c.chantier_id
      WHERE c.id = p_channel_id
        AND c.is_archived = false
        AND (ch.id IS NULL OR ch.statut <> 'termine')
    );
$$;

REVOKE ALL ON FUNCTION public.can_access_chat_channel(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_join_chat_channel(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_post_in_chat_channel(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.can_access_chat_channel(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_join_chat_channel(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_post_in_chat_channel(UUID) TO authenticated;

ALTER TABLE public.chat_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_channel_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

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
WITH CHECK (public.is_active_supervisor());

CREATE POLICY "chat_channels_update_policy"
ON public.chat_channels FOR UPDATE
TO authenticated
USING (public.is_active_supervisor())
WITH CHECK (public.is_active_supervisor());

CREATE POLICY "chat_channels_delete_policy"
ON public.chat_channels FOR DELETE
TO authenticated
USING (public.is_active_supervisor());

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
  OR public.is_active_supervisor()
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
USING (public.is_active_supervisor());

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
  (sender_id = auth.uid() AND public.is_active_user())
  OR public.is_active_supervisor()
);

-- ------------------------------------------------------------------------------
-- 5. DURCISSEMENT RLS SUR PUBLIC.CHANTIER_DOCUMENTS & STORAGE.OBJECTS
-- ------------------------------------------------------------------------------

ALTER TABLE public.chantier_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chantier_documents_select_policy" ON public.chantier_documents;
DROP POLICY IF EXISTS "chantier_documents_insert_policy" ON public.chantier_documents;
DROP POLICY IF EXISTS "chantier_documents_delete_policy" ON public.chantier_documents;

CREATE POLICY "chantier_documents_select_policy"
ON public.chantier_documents FOR SELECT
TO authenticated
USING (public.is_active_user());

CREATE POLICY "chantier_documents_insert_policy"
ON public.chantier_documents FOR INSERT
TO authenticated
WITH CHECK (
  public.is_active_user()
  AND uploaded_by = auth.uid()
);

CREATE POLICY "chantier_documents_delete_policy"
ON public.chantier_documents FOR DELETE
TO authenticated
USING (
  (uploaded_by = auth.uid() AND public.is_active_user())
  OR public.is_active_supervisor()
);

DROP POLICY IF EXISTS "chantier_documents_storage_select" ON storage.objects;
DROP POLICY IF EXISTS "chantier_documents_storage_insert" ON storage.objects;
DROP POLICY IF EXISTS "chantier_documents_storage_delete" ON storage.objects;

CREATE POLICY "chantier_documents_storage_select"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'chantier-documents'
  AND public.is_active_user()
);

CREATE POLICY "chantier_documents_storage_insert"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'chantier-documents'
  AND public.is_active_user()
  AND EXISTS (
    SELECT 1 FROM public.chantiers c
    WHERE c.id::text = (storage.foldername(name))[1]
  )
);

CREATE POLICY "chantier_documents_storage_delete"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'chantier-documents'
  AND (
    ((owner = auth.uid() OR owner_id = auth.uid()::text) AND public.is_active_user())
    OR public.is_active_supervisor()
  )
);

COMMIT;
