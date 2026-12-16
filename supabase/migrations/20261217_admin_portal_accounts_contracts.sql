-- ==============================================================================
-- PAYSAGE CONCEPT - PORTAIL ADMIN PC : CONTRATS HEBDO, ARCHIVAGE & SÉCURITÉ COMPTES
-- À exécuter dans le "SQL Editor" de votre tableau de bord Supabase :
-- https://supabase.com/dashboard/project/cxcvngmniodppirpzzdz/sql
--
-- Ce script est 100 % idempotent.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. COLONNES EMAIL, CONTRAT HEBDO & CYCLE DE VIE SUR PUBLIC.PROFILES
-- ------------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email TEXT NULL,
  ADD COLUMN IF NOT EXISTS heures_contrat_hebdo NUMERIC(4,2) NOT NULL DEFAULT 35.00,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Rétro-remplissage idempotent de profiles.email depuis auth.users lorsque manquant
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'auth' AND table_name = 'users'
  ) THEN
    UPDATE public.profiles p
    SET email = LOWER(BTRIM(u.email))
    FROM auth.users u
    WHERE p.id = u.id
      AND (p.email IS NULL OR BTRIM(p.email) = '')
      AND u.email IS NOT NULL
      AND BTRIM(u.email) <> '';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_heures_contrat_hebdo_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_heures_contrat_hebdo_check
      CHECK (heures_contrat_hebdo >= 1 AND heures_contrat_hebdo <= 60);
  END IF;
END $$;

COMMENT ON COLUMN public.profiles.email IS 'Adresse e-mail professionnelle du salarié (synchronisée depuis auth.users / admin-users)';
COMMENT ON COLUMN public.profiles.heures_contrat_hebdo IS 'Durée hebdomadaire contractuelle du salarié (ex: 35.00 ou 39.00)';
COMMENT ON COLUMN public.profiles.is_active IS 'Faux lorsque le compte est archivé/désactivé (connexion bloquée, historique conservé)';
COMMENT ON COLUMN public.profiles.archived_at IS 'Horodatage d''archivage du compte employé';

-- ------------------------------------------------------------------------------
-- 2. TRIGGER UPDATED_AT & PROTECTION DES COLONNES SENSIBLES
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.handle_updated_at();

-- Empêche toute élévation de privilège ou modification non autorisée côté client
CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS TRIGGER AS $$
DECLARE
  caller_is_admin BOOLEAN := false;
BEGIN
  -- Autorise service_role / postgres (Edge Functions, SQL Editor, migrations)
  IF current_user IN ('postgres', 'service_role', 'supabase_admin') OR auth.uid() IS NULL THEN
    RETURN NEW;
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

-- ------------------------------------------------------------------------------
-- 3. POLITIQUE RLS STRICTES SUR PUBLIC.PROFILES (CRÉATION / ÉDITION ADMIN UNIQUEMENT)
-- ------------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public profiles are viewable by everyone" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert_policy" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_policy" ON public.profiles;
DROP POLICY IF EXISTS "profiles_delete_policy" ON public.profiles;

-- Lecture : tout utilisateur authentifié actif (ou tous les utilisateurs authentifiés pour l'annuaire/historique)
CREATE POLICY "profiles_select_policy"
ON public.profiles FOR SELECT
TO authenticated
USING (true);

-- Insertion : uniquement un administrateur actif (ou Edge Function service_role qui contourne RLS)
CREATE POLICY "profiles_insert_policy"
ON public.profiles FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true
  )
);

-- Mise à jour : uniquement un administrateur actif
CREATE POLICY "profiles_update_policy"
ON public.profiles FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true
  )
);

-- Suppression directe bloquée côté client : préférer l'archivage (is_active = false)
CREATE POLICY "profiles_delete_policy"
ON public.profiles FOR DELETE
TO authenticated
USING (false);

-- ------------------------------------------------------------------------------
-- 4. COLONNES COMPLÉMENTAIRES CHANTIERS (SI ABSENTES)
-- ------------------------------------------------------------------------------

ALTER TABLE public.chantiers
  ADD COLUMN IF NOT EXISTS contact_client TEXT NULL,
  ADD COLUMN IF NOT EXISTS telephone_client TEXT NULL,
  ADD COLUMN IF NOT EXISTS consignes_securite TEXT NULL,
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION NULL,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION NULL;

-- Index utile pour l'archivage et les requêtes de pointages par plage de dates
CREATE INDEX IF NOT EXISTS idx_profiles_is_active ON public.profiles(is_active);
CREATE INDEX IF NOT EXISTS idx_pointages_date_profile ON public.pointages(date, profile_id);

COMMIT;
