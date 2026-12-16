-- ==============================================================================
-- PAYSAGE CONCEPT - CLEANUP MÉTIER & SEEDING TEMPLATE COMPLET (ADMIN + TERRAIN)
-- Console Supabase : https://supabase.com/dashboard/project/cxcvngmniodppirpzzdz/sql
--
-- OBJECTIFS :
--   1. Nettoyer toutes les données métier (pointages, affectations, chantiers,
--      documents, chat) SANS JAMAIS supprimer ni altérer vos vrais utilisateurs
--      existants dans auth.users / public.profiles.
--   2. Peupler un jeu de données complet et réaliste basé sur les profils réels
--      déjà présents en base, afin de tester :
--        - Chantiers (en_cours, en_attente, termine, contact, sécurité, GPS)
--        - Planning matriciel (affectations multi-jours + 1 conflit multi-chantier)
--        - Heures & Heures Sup (mois en cours + mois précédent, tranches +25%/+50%)
--        - Centre d'anomalies (oubli de pointage, journée > 10h, écart chantier)
--        - Exports CSV Excel FR, graphiques & fiches paie mensuelles PDF
--        - Messagerie équipe & chantiers (y compris canaux archivés sur terminés)
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. GARANTIE DES COLONNES ATTENDUES SUR CHANTIERS & POINTAGES (IDEMPOTENT)
-- ------------------------------------------------------------------------------
ALTER TABLE public.chantiers
  ADD COLUMN IF NOT EXISTS contact_client TEXT NULL,
  ADD COLUMN IF NOT EXISTS telephone_client TEXT NULL,
  ADD COLUMN IF NOT EXISTS consignes_securite TEXT NULL,
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION NULL,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION NULL;

ALTER TABLE public.pointages
  ADD COLUMN IF NOT EXISTS heure_debut TIME NULL,
  ADD COLUMN IF NOT EXISTS heure_fin TIME NULL;

DO $$
BEGIN
  IF to_regclass('public.chat_channels') IS NOT NULL THEN
    ALTER TABLE public.chat_channels
      ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. NETTOYAGE DES DONNÉES MÉTIER (UTILISATEURS & PROFILS CONSERVÉS INTACTS)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- 1.1. Messagerie (si la migration chat a été exécutée)
  IF to_regclass('public.chat_messages') IS NOT NULL THEN
    DELETE FROM public.chat_messages;
  END IF;

  IF to_regclass('public.chat_channel_members') IS NOT NULL THEN
    DELETE FROM public.chat_channel_members;
  END IF;

  IF to_regclass('public.chat_channels') IS NOT NULL THEN
    DELETE FROM public.chat_channels;
  END IF;

  -- 1.2. Documents chantier (métadonnées + tentative de nettoyage Storage si autorisé)
  IF to_regclass('public.chantier_documents') IS NOT NULL THEN
    DELETE FROM public.chantier_documents;
    BEGIN
      DELETE FROM storage.objects WHERE bucket_id = 'chantier-documents';
    EXCEPTION WHEN OTHERS THEN
      -- Certaines versions Supabase Storage bloquent le DELETE direct sur storage.objects en SQL.
      -- Dans ce cas, les métadonnées sont purgées sans faire échouer la transaction.
      NULL;
    END;
  END IF;
END $$;

-- 1.3. Pointages, Affectations, Chantiers (ordre strict des FK)
DELETE FROM public.pointages;
DELETE FROM public.affectations;
DELETE FROM public.chantiers;

-- Ré-initialisation du canal principal d'équipe (si chat actif)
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
        is_archived = false;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 2. INSERTION DE 6 CHANTIERS COMPLETS (TOUS STATUTS + GPS + SÉCURITÉ + CONTACTS)
-- ------------------------------------------------------------------------------
INSERT INTO public.chantiers (
  id,
  nom_client,
  adresse,
  statut,
  date_debut,
  date_fin,
  description,
  contact_client,
  telephone_client,
  consignes_securite,
  latitude,
  longitude
)
VALUES
  (
    'c1000000-0000-4000-8000-000000000001',
    'Villa Laurent - Jardin Zen & Terrasse Ipé',
    '14 Chemin des Côtes, 69370 Saint-Didier-au-Mont-d''Or',
    'en_cours',
    (CURRENT_DATE - 28)::date,
    (CURRENT_DATE + 14)::date,
    'Pose d''enrochements en granit, plantation d''érables du Japon et réalisation d''une terrasse en bois ipé de 45 m².',
    'M. Henri Laurent',
    '06 14 28 39 40',
    'Présence réseau arrosage enterré côté Ouest (-30 cm). Port des EPI tronçonneuse & chaussures S3 obligatoire.',
    45.8104,
    4.7981
  ),
  (
    'c2000000-0000-4000-8000-000000000002',
    'Résidence Les Cèdres - Taille & Engazonnement',
    '28 Avenue du Général Leclerc, 69300 Caluire-et-Cuire',
    'en_cours',
    (CURRENT_DATE - 20)::date,
    (CURRENT_DATE + 9)::date,
    'Rabattage de haie de thuyas sur 120 m linéaires, broyage et évacuation des végétaux, préparation du sol et engazonnement rustique.',
    'Mme Sophie Garnier (Syndic)',
    '04 78 23 45 67',
    'Balisage piéton impératif le long de l''allée A. Harnais requis au-dessus de 2,5 m sur échafaudage/nacelle.',
    45.7946,
    4.8473
  ),
  (
    'c3000000-0000-4000-8000-000000000003',
    'Mairie d''Écully - Entretien Parc & Élagage',
    '1 Place de la Libération, 69130 Écully',
    'en_cours',
    (CURRENT_DATE - 45)::date,
    (CURRENT_DATE + 30)::date,
    'Tonte différenciée, taille de formation des platanes, désherbage thermique des allées gravillonnées et paillage des massifs.',
    'Service Espaces Verts (M. Blanc)',
    '04 72 18 10 00',
    'Intervention autorisée dès 07h30 uniquement hors horaires d''entrée scolaire (08h15–08h45). Gilet haute visibilité exigé.',
    45.7745,
    4.7779
  ),
  (
    'c4000000-0000-4000-8000-000000000004',
    'Domaine Beauvallon - Arrosage & Massifs',
    '5 Rue des Écureuils, 69570 Dardilly',
    'en_attente',
    (CURRENT_DATE + 3)::date,
    (CURRENT_DATE + 21)::date,
    'Tranchées pour arrosage automatique Rain Bird 4 zones, plantations de 350 vivaces mellifères avec paillage chanvre.',
    'Mme Claire Delorme',
    '06 77 88 99 11',
    'Code portail : 4829A. Stationnement utilitaires côté cour Nord uniquement. DICT validée.',
    45.8056,
    4.7532
  ),
  (
    'c5000000-0000-4000-8000-000000000005',
    'Parc Techlid - Bassin & Pavage',
    '120 Allée des Chênes, 69760 Limonest',
    'termine',
    (CURRENT_DATE - 42)::date,
    (CURRENT_DATE - 7)::date,
    'Pavage carrossable en dalles grès cérame sur lit de sable stabilisé, création d''un bassin d''ornement avec cascade filtrée.',
    'M. Julien Mercier',
    '06 51 62 73 84',
    'Chantier réceptionné sans réserve. Alimentation pompe bassin vérifiée.',
    45.8371,
    4.7712
  ),
  (
    'c6000000-0000-4000-8000-000000000006',
    'Hôtel Particulier Bellecour - Cour Végétalisée',
    '19 Rue Sala, 69002 Lyon',
    'termine',
    (CURRENT_DATE - 62)::date,
    (CURRENT_DATE - 33)::date,
    'Installation de bacs acier Corten sur mesure, système goutte-à-goutte discret et éclairage LED basse tension.',
    'Mme Camille Faure',
    '06 42 53 64 75',
    'Accès camion limité à 3,5 T par la cour intérieure (hauteur porche 2,85 m).',
    45.7556,
    4.8297
  )
ON CONFLICT (id) DO UPDATE SET
  nom_client = EXCLUDED.nom_client,
  adresse = EXCLUDED.adresse,
  statut = EXCLUDED.statut,
  date_debut = EXCLUDED.date_debut,
  date_fin = EXCLUDED.date_fin,
  description = EXCLUDED.description,
  contact_client = EXCLUDED.contact_client,
  telephone_client = EXCLUDED.telephone_client,
  consignes_securite = EXCLUDED.consignes_securite,
  latitude = EXCLUDED.latitude,
  longitude = EXCLUDED.longitude;

-- ------------------------------------------------------------------------------
-- 3. PEUPLEMENT DYNAMIQUE DES AFFECTATIONS, POINTAGES & CHAT
--    (S'adapte automatiquement à VOS vrais utilisateurs présents dans profiles)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_active_ids UUID[];
  v_worker_ids UUID[];
  v_lead_id UUID;
  v_primary_worker UUID;
  v_secondary_worker UUID;
  v_third_worker UUID;
  v_count INT;

  v_c_laurent UUID := 'c1000000-0000-4000-8000-000000000001';
  v_c_cedres  UUID := 'c2000000-0000-4000-8000-000000000002';
  v_c_ecully  UUID := 'c3000000-0000-4000-8000-000000000003';
  v_c_beauval UUID := 'c4000000-0000-4000-8000-000000000004';
  v_c_techlid UUID := 'c5000000-0000-4000-8000-000000000005';
  v_c_lyon    UUID := 'c6000000-0000-4000-8000-000000000006';

  v_d DATE;
  v_idx INT;
  v_pid UUID;
  v_target_chantier UUID;
  v_last_workday DATE;
  v_prev_workday DATE;
  v_next_workday DATE;
  v_prev_week_mon DATE;
  v_curr_month_start DATE;

  v_aff_count INT := 0;
  v_pt_count INT := 0;
  v_msg_count INT := 0;
  v_laurent_chan UUID;
  v_cedres_chan UUID;
BEGIN
  -- Récupérer les profils actifs (ou tous les profils si is_active non utilisé)
  SELECT ARRAY_AGG(p.id ORDER BY
    CASE p.role::text
      WHEN 'admin' THEN 1
      WHEN 'chef_equipe' THEN 2
      WHEN 'ouvrier' THEN 3
      WHEN 'apprenti' THEN 4
      ELSE 5
    END,
    p.nom, p.prenom
  )
  INTO v_active_ids
  FROM public.profiles p
  WHERE COALESCE(p.is_active, true) = true;

  v_count := COALESCE(array_length(v_active_ids, 1), 0);
  IF v_count = 0 THEN
    RAISE EXCEPTION 'Aucun profil actif trouvé dans public.profiles. Conservez ou créez au moins un utilisateur Supabase avant d''exécuter ce seed.';
  END IF;

  -- Sélection du responsable (admin ou chef_equipe en priorité)
  SELECT p.id INTO v_lead_id
  FROM public.profiles p
  WHERE COALESCE(p.is_active, true) = true
    AND p.role::text IN ('admin', 'chef_equipe')
  ORDER BY CASE p.role::text WHEN 'chef_equipe' THEN 1 ELSE 2 END, p.nom
  LIMIT 1;
  IF v_lead_id IS NULL THEN
    v_lead_id := v_active_ids[1];
  END IF;

  -- Sélection des profils terrain (ouvriers/apprentis/stagiaires en priorité, repli sur tous les actifs)
  SELECT ARRAY_AGG(p.id ORDER BY p.nom, p.prenom)
  INTO v_worker_ids
  FROM public.profiles p
  WHERE COALESCE(p.is_active, true) = true
    AND p.role::text NOT IN ('admin');

  IF COALESCE(array_length(v_worker_ids, 1), 0) = 0 THEN
    v_worker_ids := v_active_ids;
  END IF;

  v_primary_worker := v_worker_ids[1];
  v_secondary_worker := v_worker_ids[CASE WHEN array_length(v_worker_ids, 1) >= 2 THEN 2 ELSE 1 END];
  v_third_worker := v_worker_ids[CASE WHEN array_length(v_worker_ids, 1) >= 3 THEN 3 ELSE 1 END];

  -- Repères calendaires clés (jours ouvrés uniquement)
  v_curr_month_start := date_trunc('month', CURRENT_DATE)::date;
  v_prev_week_mon := (date_trunc('week', CURRENT_DATE)::date - 7);

  SELECT MAX(d::date) INTO v_last_workday
  FROM generate_series((CURRENT_DATE - 7)::date, (CURRENT_DATE - 1)::date, interval '1 day') AS d
  WHERE EXTRACT(ISODOW FROM d) <= 5;

  SELECT MAX(d::date) INTO v_prev_workday
  FROM generate_series((CURRENT_DATE - 10)::date, (v_last_workday - 1)::date, interval '1 day') AS d
  WHERE EXTRACT(ISODOW FROM d) <= 5;

  SELECT MIN(d::date) INTO v_next_workday
  FROM generate_series((CURRENT_DATE + 1)::date, (CURRENT_DATE + 7)::date, interval '1 day') AS d
  WHERE EXTRACT(ISODOW FROM d) <= 5;

  -- --------------------------------------------------------------------------
  -- 3.1. AFFECTATIONS (MOIS PASSÉ + SEMAINE PASSÉE + SEMAINE ACTUELLE + FUTUR)
  -- --------------------------------------------------------------------------
  FOR v_d IN
    SELECT gs::date
    FROM generate_series((CURRENT_DATE - 35)::date, (CURRENT_DATE + 10)::date, interval '1 day') AS gs
    WHERE EXTRACT(ISODOW FROM gs) <= 5
  LOOP
    FOR v_idx IN 1..array_length(v_active_ids, 1) LOOP
      v_pid := v_active_ids[v_idx];

      IF v_d < (CURRENT_DATE - 32)::date THEN
        v_target_chantier := v_c_lyon;
      ELSIF v_d < (CURRENT_DATE - 14)::date THEN
        v_target_chantier := CASE WHEN v_idx % 2 = 1 THEN v_c_techlid ELSE v_c_ecully END;
      ELSIF v_d <= (CURRENT_DATE + 2)::date THEN
        v_target_chantier := CASE
          WHEN v_idx % 3 = 1 THEN v_c_laurent
          WHEN v_idx % 3 = 2 THEN v_c_cedres
          ELSE v_c_ecully
        END;
      ELSE
        -- Semaine prochaine : inclut le futur chantier Domaine Beauvallon
        v_target_chantier := CASE
          WHEN v_idx % 2 = 1 THEN v_c_beauval
          ELSE v_c_laurent
        END;
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM public.affectations a
        WHERE a.chantier_id = v_target_chantier
          AND a.profile_id = v_pid
          AND a.date_intervention = v_d
      ) THEN
        INSERT INTO public.affectations (chantier_id, profile_id, date_intervention)
        VALUES (v_target_chantier, v_pid, v_d);
      END IF;
    END LOOP;
  END LOOP;

  -- Ajout d'un CONFLIT INTENTIONNEL sur le prochain jour ouvré (pour tester le badge Conflit du Planning matriciel)
  IF v_next_workday IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.affectations a
    WHERE a.chantier_id = v_c_cedres
      AND a.profile_id = v_primary_worker
      AND a.date_intervention = v_next_workday
  ) THEN
    INSERT INTO public.affectations (chantier_id, profile_id, date_intervention)
    VALUES (v_c_cedres, v_primary_worker, v_next_workday);
  END IF;

  -- S'assurer que v_primary_worker est bien affecté à v_c_laurent sur v_last_workday & v_prev_workday
  -- pour démontrer les anomalies (oubli + écart chantier)
  IF v_last_workday IS NOT NULL THEN
    DELETE FROM public.affectations
    WHERE profile_id = v_primary_worker AND date_intervention = v_last_workday;
    INSERT INTO public.affectations (chantier_id, profile_id, date_intervention)
    VALUES (v_c_laurent, v_primary_worker, v_last_workday);
  END IF;

  IF v_prev_workday IS NOT NULL AND v_secondary_worker IS NOT NULL THEN
    DELETE FROM public.affectations
    WHERE profile_id = v_secondary_worker AND date_intervention = v_prev_workday;
    INSERT INTO public.affectations (chantier_id, profile_id, date_intervention)
    VALUES (v_c_laurent, v_secondary_worker, v_prev_workday);
  END IF;

  -- --------------------------------------------------------------------------
  -- 3.2. POINTAGES DÉCLARATIFS VARIÉS (MOIS PRÉCÉDENT + MOIS EN COURS JUSQU'À HIER)
  --      * Semaine passée (Lundi–Vendredi) :
  --        - Salarié 1 : ~45h/semaine -> déclenche tranches +25% ET +50%
  --        - Salarié 2 : ~39h/semaine -> déclenche tranche +25%
  --        - Autres    : 35h–37h/semaine
  --      * Mois précédent : données sur Hôtel Bellecour, Parc Techlid & Mairie d'Écully
  --      * Anomalies intentionnelles injectées :
  --        1. Oubli de pointage : v_primary_worker sur v_last_workday (affecté mais non pointé)
  --        2. Journée > 10h     : v_third_worker sur v_prev_workday (11.00h)
  --        3. Écart chantier    : v_secondary_worker sur v_prev_workday (affecté Laurent, pointé Cèdres)
  --      * Aujourd'hui (CURRENT_DATE) laissé vierge pour tester la saisie mobile !
  -- --------------------------------------------------------------------------
  FOR v_d IN
    SELECT gs::date
    FROM generate_series((CURRENT_DATE - 48)::date, (CURRENT_DATE - 1)::date, interval '1 day') AS gs
    WHERE EXTRACT(ISODOW FROM gs) <= 5
  LOOP
    FOR v_idx IN 1..array_length(v_active_ids, 1) LOOP
      v_pid := v_active_ids[v_idx];

      -- Anomalie 1 : Oubli intentionnel sur le dernier jour ouvré passé pour v_primary_worker
      IF v_pid = v_primary_worker AND v_d = v_last_workday THEN
        CONTINUE;
      END IF;

      -- Chantier par défaut cohérent avec l'historique
      IF v_d < (CURRENT_DATE - 32)::date THEN
        v_target_chantier := v_c_lyon;
      ELSIF v_d < (CURRENT_DATE - 14)::date THEN
        v_target_chantier := CASE WHEN v_idx % 2 = 1 THEN v_c_techlid ELSE v_c_ecully END;
      ELSE
        SELECT a.chantier_id INTO v_target_chantier
        FROM public.affectations a
        WHERE a.profile_id = v_pid AND a.date_intervention = v_d
        LIMIT 1;
        IF v_target_chantier IS NULL THEN
          v_target_chantier := CASE WHEN v_idx % 2 = 1 THEN v_c_laurent ELSE v_c_cedres END;
        END IF;
      END IF;

      -- Semaine passée complète : scénarios d'heures sup réalistes
      IF v_d >= v_prev_week_mon AND v_d <= (v_prev_week_mon + 4) THEN
        IF v_pid = v_primary_worker THEN
          -- 9.00h/jour x 5 = 45.00h sur la semaine (+25% et +50%)
          INSERT INTO public.pointages (
            profile_id, chantier_id, date, heure_debut, heure_fin,
            heures_totales, temps_pause, heures_sup
          ) VALUES (
            v_pid, v_target_chantier, v_d, '07:30:00', '17:30:00',
            9.00, 1.00, 2.00
          )
          ON CONFLICT (profile_id, date) DO UPDATE SET
            chantier_id = EXCLUDED.chantier_id,
            heure_debut = EXCLUDED.heure_debut,
            heure_fin = EXCLUDED.heure_fin,
            heures_totales = EXCLUDED.heures_totales,
            temps_pause = EXCLUDED.temps_pause,
            heures_sup = EXCLUDED.heures_sup;
        ELSIF v_pid = v_secondary_worker THEN
          -- ~39.00h sur la semaine (4x 8h + 1x 7h) -> tranche +25%
          INSERT INTO public.pointages (
            profile_id, chantier_id, date, heure_debut, heure_fin,
            heures_totales, temps_pause, heures_sup
          ) VALUES (
            v_pid, v_target_chantier, v_d,
            '08:00:00',
            CASE WHEN EXTRACT(ISODOW FROM v_d) = 5 THEN '16:00:00'::time ELSE '17:00:00'::time END,
            CASE WHEN EXTRACT(ISODOW FROM v_d) = 5 THEN 7.00 ELSE 8.00 END,
            1.00,
            CASE WHEN EXTRACT(ISODOW FROM v_d) = 5 THEN 0.00 ELSE 1.00 END
          )
          ON CONFLICT (profile_id, date) DO UPDATE SET
            chantier_id = EXCLUDED.chantier_id,
            heure_debut = EXCLUDED.heure_debut,
            heure_fin = EXCLUDED.heure_fin,
            heures_totales = EXCLUDED.heures_totales,
            temps_pause = EXCLUDED.temps_pause,
            heures_sup = EXCLUDED.heures_sup;
        ELSE
          -- Journée standard 7h à 8h
          INSERT INTO public.pointages (
            profile_id, chantier_id, date, heure_debut, heure_fin,
            heures_totales, temps_pause, heures_sup
          ) VALUES (
            v_pid, v_target_chantier, v_d,
            '08:00:00',
            CASE WHEN EXTRACT(ISODOW FROM v_d) IN (2, 4) THEN '16:30:00'::time ELSE '16:00:00'::time END,
            CASE WHEN EXTRACT(ISODOW FROM v_d) IN (2, 4) THEN 7.50 ELSE 7.00 END,
            1.00,
            CASE WHEN EXTRACT(ISODOW FROM v_d) IN (2, 4) THEN 0.50 ELSE 0.00 END
          )
          ON CONFLICT (profile_id, date) DO UPDATE SET
            chantier_id = EXCLUDED.chantier_id,
            heure_debut = EXCLUDED.heure_debut,
            heure_fin = EXCLUDED.heure_fin,
            heures_totales = EXCLUDED.heures_totales,
            temps_pause = EXCLUDED.temps_pause,
            heures_sup = EXCLUDED.heures_sup;
        END IF;

      ELSE
        -- Autres jours ouvrés (mois passé + début du mois + semaine en cours)
        INSERT INTO public.pointages (
          profile_id, chantier_id, date, heure_debut, heure_fin,
          heures_totales, temps_pause, heures_sup
        ) VALUES (
          v_pid, v_target_chantier, v_d,
          '08:00:00',
          CASE WHEN (EXTRACT(DAY FROM v_d)::int + v_idx) % 3 = 0 THEN '17:00:00'::time ELSE '16:00:00'::time END,
          CASE WHEN (EXTRACT(DAY FROM v_d)::int + v_idx) % 3 = 0 THEN 8.00 ELSE 7.00 END,
          1.00,
          CASE WHEN (EXTRACT(DAY FROM v_d)::int + v_idx) % 3 = 0 THEN 1.00 ELSE 0.00 END
        )
        ON CONFLICT (profile_id, date) DO UPDATE SET
          chantier_id = EXCLUDED.chantier_id,
          heure_debut = EXCLUDED.heure_debut,
          heure_fin = EXCLUDED.heure_fin,
          heures_totales = EXCLUDED.heures_totales,
          temps_pause = EXCLUDED.temps_pause,
          heures_sup = EXCLUDED.heures_sup;
      END IF;
    END LOOP;
  END LOOP;

  -- Anomalie 2 : Journée > 10h sur v_prev_workday pour v_third_worker (11.00h)
  IF v_prev_workday IS NOT NULL AND v_third_worker IS NOT NULL THEN
    INSERT INTO public.pointages (
      profile_id, chantier_id, date, heure_debut, heure_fin,
      heures_totales, temps_pause, heures_sup
    ) VALUES (
      v_third_worker, v_c_ecully, v_prev_workday, '07:00:00', '19:00:00',
      11.00, 1.00, 4.00
    )
    ON CONFLICT (profile_id, date) DO UPDATE SET
      chantier_id = EXCLUDED.chantier_id,
      heure_debut = EXCLUDED.heure_debut,
      heure_fin = EXCLUDED.heure_fin,
      heures_totales = EXCLUDED.heures_totales,
      temps_pause = EXCLUDED.temps_pause,
      heures_sup = EXCLUDED.heures_sup;
  END IF;

  -- Anomalie 3 : Écart de chantier sur v_prev_workday pour v_secondary_worker
  -- (Affecté sur Villa Laurent, mais pointage déclaré sur Résidence Les Cèdres)
  IF v_prev_workday IS NOT NULL AND v_secondary_worker IS NOT NULL
     AND v_secondary_worker <> v_third_worker THEN
    INSERT INTO public.pointages (
      profile_id, chantier_id, date, heure_debut, heure_fin,
      heures_totales, temps_pause, heures_sup
    ) VALUES (
      v_secondary_worker, v_c_cedres, v_prev_workday, '08:00:00', '16:00:00',
      7.00, 1.00, 0.00
    )
    ON CONFLICT (profile_id, date) DO UPDATE SET
      chantier_id = EXCLUDED.chantier_id,
      heure_debut = EXCLUDED.heure_debut,
      heure_fin = EXCLUDED.heure_fin,
      heures_totales = EXCLUDED.heures_totales,
      temps_pause = EXCLUDED.temps_pause,
      heures_sup = EXCLUDED.heures_sup;
  END IF;

  -- --------------------------------------------------------------------------
  -- 3.3. MESSAGERIE DE DÉMO (SI TABLES CHAT PRÉSENTES)
  -- --------------------------------------------------------------------------
  IF to_regclass('public.chat_channels') IS NOT NULL
     AND to_regclass('public.chat_messages') IS NOT NULL THEN

    -- S'assurer que chaque chantier a bien son canal (au cas où le trigger n'était pas actif)
    INSERT INTO public.chat_channels (title, category, chantier_id, is_archived)
    SELECT c.nom_client, 'chantier', c.id, (c.statut = 'termine')
    FROM public.chantiers c
    ON CONFLICT (chantier_id) DO UPDATE
    SET title = EXCLUDED.title,
        is_archived = EXCLUDED.is_archived,
        updated_at = now();

    INSERT INTO public.chat_messages (channel_id, sender_id, content, created_at)
    VALUES
      (
        'e0000000-0000-4000-8000-000000000001',
        v_lead_id,
        'Bonjour à toute l''équipe ! Pensez à vérifier vos affectations de la semaine et à valider vos pointages chaque soir.',
        now() - interval '2 days'
      ),
      (
        'e0000000-0000-4000-8000-000000000001',
        v_primary_worker,
        'Bien reçu, le camion Benne est chargé avec les enrochements pour Saint-Didier.',
        now() - interval '1 day'
      );

    SELECT id INTO v_laurent_chan FROM public.chat_channels WHERE chantier_id = v_c_laurent LIMIT 1;
    SELECT id INTO v_cedres_chan FROM public.chat_channels WHERE chantier_id = v_c_cedres LIMIT 1;

    IF v_laurent_chan IS NOT NULL THEN
      INSERT INTO public.chat_messages (channel_id, sender_id, content, created_at)
      VALUES (
        v_laurent_chan,
        v_lead_id,
        'Attention aux réseaux d''arrosage enterrés côté Ouest (-30 cm). Plan disponible dans les documents du chantier.',
        now() - interval '18 hours'
      );
    END IF;

    IF v_cedres_chan IS NOT NULL THEN
      INSERT INTO public.chat_messages (channel_id, sender_id, content, created_at)
      VALUES (
        v_cedres_chan,
        v_secondary_worker,
        'Broyage terminé sur la moitié Nord, on attaque l''allée A demain matin.',
        now() - interval '6 hours'
      );
    END IF;
  END IF;

  SELECT COUNT(*) INTO v_aff_count FROM public.affectations;
  SELECT COUNT(*) INTO v_pt_count FROM public.pointages;
  IF to_regclass('public.chat_messages') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_msg_count FROM public.chat_messages;
  END IF;

  RAISE NOTICE 'Seed terminé : % profil(s) conservés, 6 chantiers, % affectations, % pointages, % messages chat. (Oubli test sur %, mois début %)',
    v_count, v_aff_count, v_pt_count, v_msg_count, v_last_workday, v_curr_month_start;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- 4. CONTRÔLE RAPIDE APRÈS EXÉCUTION (RÉSULTATS VISIBLES DANS SUPABASE SQL EDITOR)
-- ------------------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM public.profiles) AS profiles_conserves,
  (SELECT COUNT(*) FROM public.chantiers) AS chantiers_crees,
  (SELECT COUNT(*) FROM public.affectations) AS affectations_creees,
  (SELECT COUNT(*) FROM public.pointages) AS pointages_crees,
  (SELECT COALESCE(SUM(heures_totales), 0) FROM public.pointages) AS total_heures_seed;
