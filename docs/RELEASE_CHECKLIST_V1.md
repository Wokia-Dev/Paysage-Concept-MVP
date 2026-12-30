# Checklist de mise en production V1 — Paysage Concept

Ce guide regroupe **toutes les actions manuelles** à exécuter dans Supabase Dashboard et GitHub avant d'ouvrir l'application au premier groupe test.

> [!CAUTION]
> **Ne jamais exécuter `supabase_clean_seed.sql` sur le projet Supabase réel.**
> Ce script contient des `TRUNCATE` / réinitialisations et des données fictives qui détruiraient vos données réelles.

---

## 1. Vérifier l'ordre des migrations SQL existantes

Dans **Supabase Dashboard → SQL Editor**, confirmez que toutes les migrations suivantes ont déjà été appliquées dans cet ordre :

1. `supabase/migrations/20261028_refactor_pointages_declaratif.sql`
2. `supabase/migrations/20261111_add_time_ranges_to_pointages.sql`
3. `supabase/migrations/20261127_add_apprenti_stagiaire_roles.sql` (exécuter d'abord les `ALTER TYPE`, valider, puis vérifier l'enum)
4. `supabase/migrations/20261127_create_real_chat.sql`
5. `supabase/migrations/20261127_archive_completed_chantier_chat.sql`
6. `supabase/migrations/20261216_chantier_documents.sql`
7. `supabase/migrations/20261217_admin_portal_accounts_contracts.sql`

> [!TIP]
> **Avant de créer un second projet Supabase plus tard (staging/prod séparés)**, exportez le schéma complet de base (`pg_dump --schema-only` ou via `supabase db dump --schema public --linked`) afin de disposer d'une baseline reproductible des tables `profiles`, `chantiers` et `affectations`.

---

## 2. Audit SQL des politiques RLS existantes sur `public.profiles` (et tables cœur)

Avant d'appliquer la migration de durcissement, exécutez cette requête de lecture dans **SQL Editor** pour repérer d'éventuelles anciennes politiques permissives (`USING (true)`, noms hérités, etc.) :

```sql
SELECT schemaname, tablename, policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname IN ('public', 'storage')
  AND tablename IN (
    'profiles',
    'chantiers',
    'affectations',
    'pointages',
    'chat_channels',
    'chat_channel_members',
    'chat_messages',
    'chantier_documents',
    'objects'
  )
ORDER BY schemaname, tablename, policyname;
```

Vérifiez en particulier :
- Sur `public.profiles`, qu'aucune ancienne politique permissive (`"Public profiles are viewable by everyone"`, `"Users can update own profile"`, `"Users can insert their own profile"`) ne subsiste après migration.
- Sur `public.chantiers` et `public.affectations`, que seules des politiques `TO authenticated` strictes existent (et envisagez de leur ajouter `public.is_active_user()` / `public.is_active_supervisor()` si vous observez un accès trop large).
- Sur `public.pointages`, qu'aucune politique héritée (`"Authenticated users can view pointages"`, `"Users can insert own pointages"`) ne court-circuite `pointages_select_policy`.

---

## 3. Exécuter la migration additive de durcissement V1

Exécutez intégralement dans **Supabase Dashboard → SQL Editor** :

- `supabase/migrations/20261230_v1_security_hardening.sql`

Ce script est **100 % additif et idempotent** (aucune donnée supprimée) et met en place :
1. Les fonctions helpers `public.is_active_user()`, `public.is_active_supervisor()`, `public.is_active_admin()`.
2. Le resserrement du trigger `guard_profile_sensitive_columns()` (suppression du bypass `OR auth.uid() IS NULL` et correction de la détection `service_role` / `session_user` sous `SECURITY DEFINER`).
3. L'exigence `is_active = true` sur toutes les politiques RLS (`profiles`, `chantiers`, `affectations`, `pointages`, `chat_channels`, `chat_channel_members`, `chat_messages`, `chantier_documents`, `storage.objects` pour le bucket `chantier-documents`), ainsi que la suppression des anciennes politiques permissives héritées détectées par l'audit (`profiles`, `chantiers`, `affectations`).
4. La restriction `SELECT` sur `public.pointages` : propres pointages uniquement pour `ouvrier`, `apprenti` et `stagiaire` ; lecture complète conservée pour `chef_equipe` et `admin` actifs.
5. La révocation d'accès aux salons de chantier dans `can_access_chat_channel()` lorsqu'un employé non-superviseur n'est plus affecté (`public.affectations`).

> [!WARNING]
> **Si Supabase renvoie `ERROR: 42501: must be owner of table objects` sur la section 5 (`storage.objects`) :**
> La transaction `BEGIN; ... COMMIT;` annule alors tout le script. Dans ce cas :
> 1. Exécutez d'abord les sections **1 à 4** et la partie `public.chantier_documents` de la section 5 (sans les lignes `storage.objects`).
> 2. Mettez ensuite à jour manuellement les 3 politiques du bucket `chantier-documents` dans **Dashboard → Storage → Policies** en reprenant les expressions de la section 5 (`public.is_active_user()` / `public.is_active_supervisor()`).

**Vérification rapide après exécution :**
```sql
SELECT proname, prosecdef
FROM pg_proc
WHERE pronamespace = 'public'::regnamespace
  AND proname IN (
    'is_active_user',
    'is_active_supervisor',
    'is_active_admin',
    'guard_profile_sensitive_columns',
    'can_access_chat_channel',
    'can_join_chat_channel',
    'can_post_in_chat_channel'
  );
```

---

## 4. Réglages Supabase Auth

Dans **Supabase Dashboard → Authentication** :

1. **Désactiver l'inscription publique** (*Providers → Email* ou *Settings → User Signups*) :
   - Désactivez **Allow new users to sign up** (en V1, tous les comptes sont créés par un administrateur depuis le portail PC).
2. **Configurer les URLs** (*URL Configuration*) :
   - **Site URL** : l'URL exacte de production GitHub Pages (ex. `https://<utilisateur>.github.io/Paysage-Concept-MVP/`).
   - **Redirect URLs** : ajouter `https://<utilisateur>.github.io/Paysage-Concept-MVP/**` (et `http://localhost:5173/**` uniquement si vous testez localement).
3. **Vérifier le compte administrateur initial** :
   - Confirmer qu'au moins un utilisateur existe dans **Auth → Users** avec email confirmé, et possède une ligne correspondante dans `public.profiles` avec `role = 'admin'` et `is_active = true`.
4. **Rappel onboarding V1** :
   - La création de salariés se fait exclusivement par **mot de passe temporaire** depuis le portail PC (*Comptes & Salariés*). L'option « Lien d'invitation email » est volontairement masquée en V1.

---

## 5. Publication Supabase Realtime

Dans **Supabase Dashboard → Database → Replication** (ou SQL Editor), vérifier que `chat_messages` et `chat_channels` sont bien inclus dans la publication `supabase_realtime` :

```sql
SELECT pubname, schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
  AND schemaname = 'public'
  AND tablename IN ('chat_messages', 'chat_channels');
```

---

## 6. Déployer l'Edge Function `admin-users` (+ note CORS)

La création de comptes, la réinitialisation de mot de passe et l'archivage/désarchivage (**bannissement Auth obligatoire**) reposent sur l'Edge Function `supabase/functions/admin-users/index.ts`.

Déploiement via Supabase CLI :
```bash
supabase functions deploy admin-users --project-ref <VOTRE_PROJECT_REF>
```

Vérifier les secrets Edge Function dans **Edge Functions → admin-users → Secrets** (normalement injectés automatiquement par Supabase) :
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

> [!NOTE]
> **Restriction CORS recommandée après validation de l'URL finale :**
> Actuellement `supabase/functions/admin-users/index.ts` renvoie `Access-Control-Allow-Origin: '*'`.
> L'authentification JWT + la vérification `role = 'admin'` et `is_active = true` côté serveur protègent déjà l'endpoint, mais une fois le domaine final figé, restreignez `Access-Control-Allow-Origin` à votre origine de production exacte (ex. `https://<utilisateur>.github.io`).

---

## 7. Secrets & déploiement GitHub Pages

Dans **GitHub → Settings → Secrets and variables → Actions** :

1. Vérifier la présence des secrets :
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
2. Dans **Settings → Pages**, confirmer que **Source** est bien sur **GitHub Actions**.
3. Le workflow `.github/workflows/deploy.yml` utilise **Node 22**, force `VITE_ENABLE_DEMO=false`, normalise `VITE_BASE_PATH` (sans double slash), et bloque le déploiement si `npm run lint`, `tsc --strict --noEmit` ou `npm test` échoue.
4. Pousser sur `main` et vérifier que le job **Deploy to GitHub Pages** passe au vert.

---

## 8. Recette terrain sur vrai smartphone (avant ouverture au groupe test)

- [ ] Ouvrir l'URL de production sur **iOS (Safari)** et **Android (Chrome)** et installer la PWA sur l'écran d'accueil.
- [ ] Vérifier qu'aucun compte démo, bouton de reset démo ni jargon (`Supabase`, `Dexie`, `IndexedDB`, `MVP`) n'apparaît dans **Connexion**, **Plus** (version `1.0.0`) ou **Documents**.
- [ ] Se connecter avec le compte **admin** → ouvrir le portail PC `/admin/equipe` → créer un salarié de test par **mot de passe temporaire**.
- [ ] Se connecter sur smartphone avec le salarié créé → vérifier l'accueil (météo réelle en ligne, badge « Indispo. » hors-ligne).
- [ ] Passer en **mode avion**, saisir un pointage journalier, vérifier que l'indicateur signale 1 élément en attente dans **Plus**, puis désactiver le mode avion et vérifier la synchronisation (bouton **Synchroniser**).
- [ ] Tester la **messagerie** (canal équipe + canal chantier affecté) et les **documents de chantier**.
- [ ] Tester la **déconnexion** : se reconnecter ou vérifier que les données locales personnelles sont purgées sur appareil partagé.
- [ ] Archiver le compte salarié de test depuis le portail PC → vérifier que la connexion est bien bloquée et que ses anciens appels JWT n'ont plus accès aux données.
