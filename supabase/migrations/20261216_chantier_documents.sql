-- ==============================================================================
-- PAYSAGE CONCEPT - DOCUMENTS PARTAGÉS PAR CHANTIER (STORAGE + MÉTADONNÉES)
-- Table : public.chantier_documents
-- Bucket Storage privé : chantier-documents (20 Mo max, documents + images plans)
-- Sécurité :
--   - Lecture & Upload : tout utilisateur authentifié (TO authenticated)
--   - Suppression : auteur (uploaded_by = auth.uid()) ou superviseur (chef_equipe, admin)
--
-- Script 100 % idempotent à exécuter directement dans le "SQL Editor" Supabase :
-- https://supabase.com/dashboard/project/cxcvngmniodppirpzzdz/sql
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. TABLE DES MÉTADONNÉES DE DOCUMENTS CHANTIER
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.chantier_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chantier_id UUID NOT NULL REFERENCES public.chantiers(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0 AND char_length(name) <= 160),
  file_name TEXT NOT NULL CHECK (char_length(trim(file_name)) > 0 AND char_length(file_name) <= 255),
  storage_path TEXT NOT NULL UNIQUE CHECK (char_length(trim(storage_path)) > 0),
  mime_type TEXT NOT NULL CHECK (char_length(trim(mime_type)) > 0),
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 20971520),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.chantier_documents IS 'Documents et plans partagés rattachés à un chantier (PDF, bureautique, images de plans)';
COMMENT ON COLUMN public.chantier_documents.name IS 'Nom personnalisé saisi par l''utilisateur lors de l''envoi';
COMMENT ON COLUMN public.chantier_documents.file_name IS 'Nom original du fichier sélectionné';
COMMENT ON COLUMN public.chantier_documents.storage_path IS 'Chemin de l''objet dans le bucket Supabase Storage chantier-documents';

-- ------------------------------------------------------------------------------
-- 2. INDEX DE PERFORMANCE
-- ------------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_chantier_documents_chantier_created
  ON public.chantier_documents(chantier_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_chantier_documents_uploaded_by
  ON public.chantier_documents(uploaded_by);

-- ------------------------------------------------------------------------------
-- 3. POLITIQUES ROW LEVEL SECURITY (RLS) SUR PUBLIC.CHANTIER_DOCUMENTS
-- ------------------------------------------------------------------------------

ALTER TABLE public.chantier_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chantier_documents_select_policy" ON public.chantier_documents;
DROP POLICY IF EXISTS "chantier_documents_insert_policy" ON public.chantier_documents;
DROP POLICY IF EXISTS "chantier_documents_delete_policy" ON public.chantier_documents;

-- Lecture : tout utilisateur authentifié de l'entreprise
CREATE POLICY "chantier_documents_select_policy"
ON public.chantier_documents FOR SELECT
TO authenticated
USING (true);

-- Ajout : tout utilisateur authentifié, avec auteur = auth.uid()
CREATE POLICY "chantier_documents_insert_policy"
ON public.chantier_documents FOR INSERT
TO authenticated
WITH CHECK (uploaded_by = auth.uid());

-- Suppression : auteur du document OU superviseur (chef_equipe / admin)
CREATE POLICY "chantier_documents_delete_policy"
ON public.chantier_documents FOR DELETE
TO authenticated
USING (
  uploaded_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role IN ('chef_equipe', 'admin')
  )
);

-- ------------------------------------------------------------------------------
-- 4. BUCKET SUPABASE STORAGE (PRIVÉ, 20 MO MAX, TYPES AUTORISÉS)
-- ------------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chantier-documents',
  'chantier-documents',
  false,
  20971520,
  ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv',
    'application/csv',
    'text/plain',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif'
  ]
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ------------------------------------------------------------------------------
-- 5. POLITIQUES ROW LEVEL SECURITY (RLS) SUR STORAGE.OBJECTS
-- ------------------------------------------------------------------------------
-- Note : RLS est déjà activé nativement sur storage.objects par Supabase.

DROP POLICY IF EXISTS "chantier_documents_storage_select" ON storage.objects;
DROP POLICY IF EXISTS "chantier_documents_storage_insert" ON storage.objects;
DROP POLICY IF EXISTS "chantier_documents_storage_delete" ON storage.objects;

-- Téléchargement / URL signée : tout utilisateur authentifié
CREATE POLICY "chantier_documents_storage_select"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'chantier-documents');

-- Upload : tout utilisateur authentifié dans un dossier correspondant à un chantier existant
CREATE POLICY "chantier_documents_storage_insert"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'chantier-documents'
  AND EXISTS (
    SELECT 1 FROM public.chantiers c
    WHERE c.id::text = (storage.foldername(name))[1]
  )
);

-- Suppression Storage : propriétaire de l'objet OU superviseur (chef_equipe / admin)
CREATE POLICY "chantier_documents_storage_delete"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'chantier-documents'
  AND (
    owner = auth.uid()
    OR owner_id = auth.uid()::text
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('chef_equipe', 'admin')
    )
  )
);

COMMIT;
