# Guide de déploiement Supabase : Portail PC Gestion & Admin (`/admin/*`)

Ce guide décrit les 3 étapes pour activer la gestion sécurisée des comptes employés, les contrats hebdomadaires (35h / 39h) et l'archivage côté serveur.

---

## 1. Exécuter la migration SQL

1. Ouvrez le **SQL Editor** de votre projet Supabase :
   `https://supabase.com/dashboard/project/<votre-project-ref>/sql`
2. Copiez l'intégralité du fichier `supabase/migrations/20261217_admin_portal_accounts_contracts.sql`.
3. Exécutez la requête (**Run**).

Cette migration ajoute sur `public.profiles` :
- `email` (`TEXT NULL`, avec rétro-remplissage depuis `auth.users` si absent)
- `heures_contrat_hebdo` (`NUMERIC(4,2) DEFAULT 35.00`)
- `is_active` (`BOOLEAN DEFAULT true`)
- `archived_at` (`TIMESTAMPTZ NULL`)
- Un trigger `guard_profile_sensitive_columns()` + des politiques RLS restreignant la création/modification des profils et rôles aux seuls utilisateurs `admin` actifs.
- Et sur `public.chantiers` : `contact_client`, `telephone_client`, `consignes_securite`, `latitude`, `longitude`.

---

## 2. Désactiver l'inscription publique dans Supabase Auth

Puisque l'écran `/login` ne propose plus d'inscription publique, bloquez également les créations de comptes anonymes côté API Supabase :

1. Dans le tableau de bord Supabase, allez dans **Authentication -> Providers -> Email**.
2. Décochez **Enable Email Signup** (ou **Allow new users to sign up** dans **Authentication -> Sign In / Up**).
3. Enregistrez (**Save**).

Désormais, seul un administrateur via l'Edge Function `admin-users` (avec `service_role`) peut créer ou inviter de nouveaux salariés.

---

## 3. Déployer l'Edge Function `admin-users`

Depuis la racine du projet avec la CLI Supabase :

```bash
supabase login
supabase link --project-ref <votre-project-ref>
supabase functions deploy admin-users
```

Les variables `SUPABASE_URL`, `SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY` sont injectées automatiquement par l'environnement Supabase Edge Functions.

### Fonctionnement en l'absence de l'Edge Function
- L'édition des fiches salariés existants (`nom`, `prenom`, `telephone`, `role`, `heures_contrat_hebdo`) et leur archivage (`is_active = false`) fonctionnent via `public.profiles` + RLS dès que la migration SQL (étape 1) est appliquée.
- La création de nouveaux comptes Auth (mot de passe temporaire ou email d'invitation) et le bannissement immédiat du JWT Auth nécessitent le déploiement de `admin-users` (étape 3).
