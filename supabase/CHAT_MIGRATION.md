# Guide d'installation Supabase — Messagerie Temps Réel

Ce guide explique comment appliquer la migration SQL de la messagerie réelle et vérifier son bon fonctionnement dans votre projet Supabase.

---

## 1. Exécuter le fichier SQL dans Supabase SQL Editor

1. Ouvrez le **SQL Editor** de votre projet Supabase :
   `https://supabase.com/dashboard/project/cxcvngmniodppirpzzdz/sql`
2. Cliquez sur **"+ New Query"**.
3. Selon votre situation :
   - **Première installation (ou ré-exécution complète idempotente)** : copiez-collez tout le contenu de `supabase/migrations/20261127_create_real_chat.sql`.
   - **Si vous avez déjà exécuté `20261127_create_real_chat.sql` auparavant** : copiez-collez tout le contenu de `supabase/migrations/20261127_archive_completed_chantier_chat.sql` (ajout de `is_archived`, trigger sur `statut`, backfill des chantiers terminés et blocage RLS en écriture).
4. Cliquez sur **Run** (`Ctrl + Enter` / `Cmd + Enter`).
5. Le message attendu est `Success. No rows returned`.

---

## 2. Vérifications manuelles dans le Dashboard Supabase

### A. Vérifier la publication Realtime (`Database -> Replication`)
Le script exécute déjà `ALTER PUBLICATION supabase_realtime ADD TABLE ...`.
Pour confirmer visuellement :
1. Allez dans **Database** → **Publications** (ou **Replication** selon votre version de Dashboard).
2. Ouvrez la publication `supabase_realtime`.
3. Vérifiez que **`chat_messages`** et **`chat_channels`** sont bien cochées / actives.

### B. Requête SQL de contrôle (optionnelle)
Exécutez ce bloc dans une nouvelle requête SQL Editor :

```sql
-- 1. Vérifier les tables et canaux créés (canal principal + backfill chantiers + statut d'archivage)
SELECT id, title, category, chantier_id, is_archived
FROM public.chat_channels
ORDER BY category DESC, is_archived ASC, title ASC;

-- 2. Vérifier que Realtime est bien activé sur chat_messages et chat_channels
SELECT schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
  AND tablename IN ('chat_messages', 'chat_channels');

-- 3. Vérifier les politiques RLS actives
SELECT tablename, policyname, cmd
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('chat_channels', 'chat_channel_members', 'chat_messages')
ORDER BY tablename, policyname;
```

### C. Pré-requis existants à vérifier
- **Profils (`public.profiles`)** : chaque utilisateur connecté dans `auth.users` doit avoir sa ligne correspondante dans `public.profiles` (sans quoi la clé étrangère `sender_id REFERENCES public.profiles(id)` rejettera l'insertion d'un message). Si vous utilisez les comptes de test, vérifiez que `supabase_clean_seed.sql` a bien été exécuté auparavant.
- **Lecture de `public.profiles`** : les utilisateurs `authenticated` doivent pouvoir lire `public.profiles` (`SELECT` RLS autorisé) afin d'afficher le nom des expéditeurs dans les conversations.
