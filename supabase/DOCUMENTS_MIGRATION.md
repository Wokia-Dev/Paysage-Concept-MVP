# Guide d'installation Supabase — Documents & Plans par Chantier

Ce guide explique comment configurer en **une seule requête SQL** le stockage Supabase Storage (`chantier-documents`), la table `public.chantier_documents` et toutes les politiques de sécurité (RLS). Aucune manipulation manuelle dans l'interface Storage n'est nécessaire.

---

## 1. Exécuter le script SQL dans Supabase SQL Editor

1. Ouvrez le **SQL Editor** de votre projet Supabase :
   `https://supabase.com/dashboard/project/cxcvngmniodppirpzzdz/sql`
2. Cliquez sur **"+ New Query"**.
3. Copiez-collez l'intégralité du fichier :
   `supabase/migrations/20261216_chantier_documents.sql`
4. Cliquez sur **Run** (`Ctrl + Enter` / `Cmd + Enter`).
5. Le résultat attendu est `Success. No rows returned`.

> Le script est **idempotent** : il peut être relancé sans danger en cas de mise à jour des politiques ou de la liste des types MIME autorisés.

---

## 2. Ce que crée ce script automatiquement

1. **Table `public.chantier_documents`** :
   - Stocke les métadonnées (`id`, `chantier_id`, `uploaded_by`, `name`, `file_name`, `storage_path`, `mime_type`, `size_bytes`, `created_at`).
   - Suppression en cascade (`ON DELETE CASCADE`) si le chantier ou le profil auteur est supprimé.
   - Contraintes de taille (`<= 20 Mo`) et de nom non vide (`<= 160` caractères).
2. **Bucket Storage privé `chantier-documents`** (`storage.buckets`) :
   - `public = false` : aucun accès anonyme ; les fichiers sont consultés via URL signée temporaire réservée aux comptes connectés.
   - `file_size_limit = 20971520` (20 Mo).
   - `allowed_mime_types` : PDF, Word (`.doc`, `.docx`), Excel (`.xls`, `.xlsx`), CSV, TXT, et images de plans/scans (JPEG, PNG, WebP, HEIC, HEIF).
3. **Politiques RLS (`public.chantier_documents` & `storage.objects`)** :
   - **Lecture & Upload** : tout utilisateur authentifié (`TO authenticated`).
   - **Suppression** : l'auteur du document (`uploaded_by = auth.uid()`) **ou** un profil `chef_equipe` / `admin`.

---

## 3. Requêtes de contrôle (optionnel)

Exécutez ce bloc dans une nouvelle requête SQL Editor pour vérifier l'installation :

```sql
-- 1. Vérifier le bucket Storage
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'chantier-documents';

-- 2. Vérifier la table public.chantier_documents
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'chantier_documents'
ORDER BY ordinal_position;

-- 3. Vérifier les politiques RLS (table + storage.objects)
SELECT schemaname, tablename, policyname, cmd
FROM pg_policies
WHERE (schemaname = 'public' AND tablename = 'chantier_documents')
   OR (schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'chantier_documents%')
ORDER BY schemaname, tablename, policyname;
```

### Pré-requis
- Chaque compte connecté dans `auth.users` doit posséder sa ligne correspondante dans `public.profiles` (clé étrangère `uploaded_by REFERENCES public.profiles(id)`).
- Les chantiers doivent exister dans `public.chantiers` côté Supabase (clé étrangère `chantier_id` et vérification Storage sur le préfixe `{chantier_id}/...`).

---

## 4. Dépannage (erreur SQL `42501: must be owner of table objects`)

Sur certains projets Supabase (selon les permissions du rôle SQL Editor sur le schéma `storage`), les instructions `CREATE POLICY ... ON storage.objects` de la **section 5** peuvent renvoyer l'erreur :

> `ERROR: 42501: must be owner of table objects`

Si cela se produit :
1. Exécutez uniquement les **sections 1 à 4** (lignes 15 à 110, sans le `BEGIN;` initial) du fichier `supabase/migrations/20261216_chantier_documents.sql` (table `public.chantier_documents`, index, politiques RLS sur `public.chantier_documents` et création du bucket `chantier-documents`).
2. Ouvrez ensuite **Dashboard → Storage → Policies** pour le bucket `chantier-documents` et créez manuellement les 3 politiques sur `storage.objects` :
   - **SELECT** (`chantier_documents_storage_select`, cible `authenticated`) : `bucket_id = 'chantier-documents'`
   - **INSERT** (`chantier_documents_storage_insert`, cible `authenticated`) : `bucket_id = 'chantier-documents' AND EXISTS (SELECT 1 FROM public.chantiers c WHERE c.id::text = (storage.foldername(name))[1])`
   - **DELETE** (`chantier_documents_storage_delete`, cible `authenticated`) : `bucket_id = 'chantier-documents' AND (owner = auth.uid() OR owner_id = auth.uid()::text OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('chef_equipe', 'admin')))`
