-- ==============================================================================
-- PAYSAGE CONCEPT V1 - PURGE DES DONNÉES DE TEST AVANT MISE EN PRODUCTION
--
-- OBJECTIF :
--   Supprimer TOUTES les données métier de test/démo (pointages, affectations,
--   chantiers, documents, salons chantier et messages) SANS JAMAIS réinjecter
--   de données fictives, et SANS toucher à vos comptes existants dans
--   auth.users / public.profiles.
--
--   Le canal principal d'équipe ('Équipe Paysage Concept', ID fixe attendu par
--   l'application) est conservé / recréé vide et actif.
--
-- UTILISATION :
--   Exécuter dans Supabase Dashboard -> SQL Editor (une seule fois, avant
--   l'ouverture au premier groupe test).
--
-- IMPORTANT :
--   - Ne pas réexécuter ce script une fois de vraies données terrain saisies !
--   - Pour supprimer des fichiers éventuellement uploadés dans le bucket Storage
--     `chantier-documents`, videz le bucket manuellement depuis
--     Dashboard -> Storage -> chantier-documents -> Empty bucket si le DELETE
--     SQL ci-dessous est bloqué par Supabase Storage.
--   - Pour supprimer d'anciens comptes de test (ouvriers fictifs, etc.),
--     passez par Dashboard -> Authentication -> Users (ne supprimez pas
--     directement auth.users en SQL afin d'éviter les effets de bord).
-- ==============================================================================

BEGIN;

DO $$
BEGIN
  -- 1. Messagerie (messages, membres, salons)
  IF to_regclass('public.chat_messages') IS NOT NULL THEN
    DELETE FROM public.chat_messages;
  END IF;

  IF to_regclass('public.chat_channel_members') IS NOT NULL THEN
    DELETE FROM public.chat_channel_members;
  END IF;

  IF to_regclass('public.chat_channels') IS NOT NULL THEN
    DELETE FROM public.chat_channels;
  END IF;

  -- 2. Documents chantier (métadonnées + tentative de nettoyage Storage)
  IF to_regclass('public.chantier_documents') IS NOT NULL THEN
    DELETE FROM public.chantier_documents;
    BEGIN
      DELETE FROM storage.objects WHERE bucket_id = 'chantier-documents';
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Suppression directe dans storage.objects ignorée (videz le bucket chantier-documents manuellement dans Storage Dashboard si besoin).';
    END;
  END IF;
END $$;

-- 3. Pointages, Affectations, Chantiers (ordre strict des clés étrangères)
DELETE FROM public.pointages;
DELETE FROM public.affectations;
DELETE FROM public.chantiers;

-- 4. Recréation propre du canal principal d'équipe (ID attendu par src/lib/chatUtils.ts)
DO $$
BEGIN
  IF to_regclass('public.chat_channels') IS NOT NULL THEN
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
        chantier_id = NULL,
        is_archived = false;
  END IF;
END $$;

COMMIT;

-- 5. Vérification immédiate après purge (attendu : 0 partout sauf chat_channels = 1 et vos profils réels)
SELECT 'profiles (conservés)' AS table_name, count(*) AS total FROM public.profiles
UNION ALL SELECT 'chantiers', count(*) FROM public.chantiers
UNION ALL SELECT 'affectations', count(*) FROM public.affectations
UNION ALL SELECT 'pointages', count(*) FROM public.pointages
UNION ALL SELECT 'chat_channels (1 = Équipe)', count(*) FROM public.chat_channels
UNION ALL SELECT 'chat_messages', count(*) FROM public.chat_messages
UNION ALL SELECT 'chantier_documents', count(*) FROM public.chantier_documents;
