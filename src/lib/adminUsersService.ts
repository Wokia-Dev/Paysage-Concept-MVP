import { db } from './db.ts';
import { supabase } from './supabase.ts';
import { generateUUID } from './formatters.ts';
import { normalizeTimeString } from './hours.ts';
import type { MutationResult } from './chantiersService.ts';
import type { PointageLocal, Profile, UserRole } from '../types/database';

export type AccountCreationMode = 'temp_password' | 'invite';

export interface CreateEmployeeInput {
  email: string;
  nom: string;
  prenom: string;
  telephone?: string;
  role: UserRole;
  heures_contrat_hebdo: number;
  creationMode: AccountCreationMode;
  password?: string;
}

export interface UpdateEmployeeInput {
  nom: string;
  prenom: string;
  telephone?: string;
  role: UserRole;
  heures_contrat_hebdo: number;
  newPassword?: string;
}

export interface AdminPointageInput {
  profile_id: string;
  chantier_id?: string | null;
  date: string;
  heure_debut?: string | null;
  heure_fin?: string | null;
  heures_totales: number;
  temps_pause: number;
  heures_sup: number;
}

function isDemoSessionActive(): boolean {
  return typeof localStorage !== 'undefined' && localStorage.getItem('paysage_is_demo') === 'true';
}

function isOnlineNavigator(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

async function extractFunctionsErrorMessage(error: unknown): Promise<string> {
  if (!error || typeof error !== 'object') return 'Erreur Edge Function';
  const errObj = error as { message?: unknown; context?: unknown };
  const ctx = errObj.context;
  if (
    ctx &&
    typeof ctx === 'object' &&
    'json' in ctx &&
    typeof (ctx as { json?: unknown }).json === 'function'
  ) {
    try {
      const target =
        'clone' in ctx && typeof (ctx as { clone?: unknown }).clone === 'function'
          ? (ctx as { clone: () => { json: () => Promise<unknown> } }).clone()
          : (ctx as { json: () => Promise<unknown> });
      const body = (await target.json()) as { error?: unknown; message?: unknown } | null;
      if (body && typeof body.error === 'string' && body.error.trim()) {
        return body.error;
      }
      if (body && typeof body.message === 'string' && body.message.trim()) {
        return body.message;
      }
    } catch {
      // Fallback sur error.message
    }
  }
  return typeof errObj.message === 'string' && errObj.message
    ? errObj.message
    : 'Erreur Edge Function';
}

async function getAuthenticatedOnlineAdminContext(): Promise<
  | { kind: 'demo' }
  | { kind: 'online_jwt'; userId: string }
  | { kind: 'blocked'; error: string }
> {
  if (isDemoSessionActive()) {
    return { kind: 'demo' };
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.user) {
    return {
      kind: 'blocked',
      error: 'Session Supabase requise pour effectuer cette opération.',
    };
  }

  if (!isOnlineNavigator()) {
    return {
      kind: 'blocked',
      error: 'Connexion réseau requise pour administrer les comptes ou pointages sur Supabase.',
    };
  }

  return { kind: 'online_jwt', userId: session.user.id };
}

/**
 * Crée un nouveau compte employé (admin uniquement).
 * En mode Supabase, passe par l'Edge Function `admin-users` (service_role) pour ne pas déconnecter l'admin.
 */
export async function createEmployeeAccount(
  input: CreateEmployeeInput,
  isDemo = isDemoSessionActive()
): Promise<MutationResult<Profile>> {
  const email = input.email.trim().toLowerCase();
  const nom = input.nom.trim();
  const prenom = input.prenom.trim();
  const telephone = input.telephone?.trim() || null;
  const rawContract = input.heures_contrat_hebdo;
  const contract =
    rawContract === undefined || rawContract === null ? 35 : Number(rawContract);

  if (!email || !nom || !prenom) {
    return { ok: false, error: 'Email, nom et prénom sont obligatoires.' };
  }
  if (!Number.isFinite(contract) || contract < 1 || contract > 60) {
    return { ok: false, error: 'Le contrat hebdomadaire doit être compris entre 1h et 60h.' };
  }
  if (input.creationMode === 'temp_password' && (!input.password || input.password.length < 8)) {
    return {
      ok: false,
      error: 'Le mot de passe temporaire doit contenir au moins 8 caractères.',
    };
  }

  if (isDemo) {
    const existingAll = await db.profiles.toArray();
    if (existingAll.some((p) => p.email?.toLowerCase() === email)) {
      return { ok: false, error: 'Un compte avec cet email existe déjà dans la base démo.' };
    }

    const newProfile: Profile = {
      id: generateUUID(),
      email,
      nom,
      prenom,
      telephone,
      role: input.role,
      heures_contrat_hebdo: contract,
      is_active: true,
      archived_at: null,
      created_at: new Date().toISOString(),
    };
    await db.profiles.put(newProfile);
    return { ok: true, data: newProfile };
  }

  const ctx = await getAuthenticatedOnlineAdminContext();
  if (ctx.kind === 'blocked') {
    return { ok: false, error: ctx.error };
  }

  try {
    const { data, error } = await supabase.functions.invoke('admin-users', {
      body: {
        action: 'create',
        email,
        nom,
        prenom,
        telephone,
        role: input.role,
        heures_contrat_hebdo: contract,
        creationMode: input.creationMode,
        password: input.password,
      },
    });

    if (error) {
      const detailedMsg = await extractFunctionsErrorMessage(error);
      return {
        ok: false,
        error: `Impossible de créer le compte via l'Edge Function admin-users (${detailedMsg}).`,
      };
    }

    const createdProfile = (data as { profile?: Profile; error?: string } | null)?.profile;
    const fnError = (data as { error?: string } | null)?.error;
    if (fnError || !createdProfile) {
      return {
        ok: false,
        error: fnError || 'Réponse invalide lors de la création du compte.',
      };
    }

    await db.profiles.put(createdProfile);
    return { ok: true, data: createdProfile };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Erreur lors de l'appel à la fonction d'administration Supabase.",
    };
  }
}

/**
 * Met à jour les informations, le rôle ou le contrat hebdomadaire d'un employé (admin uniquement).
 */
export async function updateEmployeeProfile(
  profileId: string,
  input: UpdateEmployeeInput,
  isDemo = isDemoSessionActive()
): Promise<MutationResult<Profile>> {
  const nom = input.nom.trim();
  const prenom = input.prenom.trim();
  const telephone = input.telephone?.trim() || null;
  const rawContract = input.heures_contrat_hebdo;
  const contract =
    rawContract === undefined || rawContract === null ? 35 : Number(rawContract);

  if (!nom || !prenom) {
    return { ok: false, error: 'Le nom et le prénom sont obligatoires.' };
  }
  if (!Number.isFinite(contract) || contract < 1 || contract > 60) {
    return { ok: false, error: 'Le contrat hebdomadaire doit être compris entre 1h et 60h.' };
  }
  if (input.newPassword && input.newPassword.length < 8) {
    return { ok: false, error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' };
  }

  if (isDemo) {
    const existing = await db.profiles.get(profileId);
    if (!existing) {
      return { ok: false, error: 'Profil salarié introuvable.' };
    }
    const updated: Profile = {
      ...existing,
      nom,
      prenom,
      telephone,
      role: input.role,
      heures_contrat_hebdo: contract,
      updated_at: new Date().toISOString(),
    };
    await db.profiles.put(updated);
    return { ok: true, data: updated };
  }

  const ctx = await getAuthenticatedOnlineAdminContext();
  if (ctx.kind === 'blocked') {
    return { ok: false, error: ctx.error };
  }

  if (input.newPassword) {
    const { data, error } = await supabase.functions.invoke('admin-users', {
      body: {
        action: 'update_profile',
        profileId,
        nom,
        prenom,
        telephone,
        role: input.role,
        heures_contrat_hebdo: contract,
        newPassword: input.newPassword,
      },
    });
    const updated = (data as { profile?: Profile; error?: string } | null)?.profile;
    const fnErr = (data as { error?: string } | null)?.error;
    if (error || fnErr || !updated) {
      const detailedMsg = error ? await extractFunctionsErrorMessage(error) : '';
      return {
        ok: false,
        error:
          fnErr ||
          detailedMsg ||
          "L'Edge Function admin-users est requise pour réinitialiser le mot de passe.",
      };
    }
    await db.profiles.put(updated);
    return { ok: true, data: updated };
  }

  try {
    const { data, error } = await supabase
      .from('profiles')
      .update({
        nom,
        prenom,
        telephone,
        role: input.role,
        heures_contrat_hebdo: contract,
      })
      .eq('id', profileId)
      .select('*')
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: `Erreur Supabase : ${error?.message || 'Profil non mis à jour (droits admin requis).'}`,
      };
    }

    await db.profiles.put(data as Profile);
    return { ok: true, data: data as Profile };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erreur lors de la mise à jour du salarié.',
    };
  }
}

/**
 * Archive (désactive la connexion en conservant l'historique) ou réactive un compte employé.
 */
export async function setEmployeeActiveStatus(
  profileId: string,
  isActive: boolean,
  currentAdminId: string | undefined,
  isDemo = isDemoSessionActive()
): Promise<MutationResult<Profile>> {
  if (!isActive && currentAdminId && profileId === currentAdminId) {
    return {
      ok: false,
      error: 'Vous ne pouvez pas archiver votre propre compte administrateur.',
    };
  }

  const archivedAt = isActive ? null : new Date().toISOString();

  if (isDemo) {
    const existing = await db.profiles.get(profileId);
    if (!existing) {
      return { ok: false, error: 'Profil introuvable.' };
    }
    const updated: Profile = {
      ...existing,
      is_active: isActive,
      archived_at: archivedAt,
      updated_at: new Date().toISOString(),
    };
    await db.profiles.put(updated);
    return { ok: true, data: updated };
  }

  const ctx = await getAuthenticatedOnlineAdminContext();
  if (ctx.kind === 'blocked') {
    return { ok: false, error: ctx.error };
  }

  // Tente d'abord via Edge Function (bannissement/débannissement Auth + SQL)
  let edgeUnavailable = false;
  try {
    const { data, error } = await supabase.functions.invoke('admin-users', {
      body: {
        action: 'set_active',
        profileId,
        isActive,
      },
    });
    const fnProfile = (data as { profile?: Profile; error?: string } | null)?.profile;
    const fnErr = (data as { error?: string } | null)?.error;

    if (!error && !fnErr && fnProfile) {
      await db.profiles.put(fnProfile);
      return { ok: true, data: fnProfile };
    }
    if (fnErr) {
      return { ok: false, error: fnErr };
    }
    if (error) {
      const msg = error.message || '';
      const isHttpStatusError =
        'context' in error &&
        error.context &&
        typeof (error.context as { status?: number }).status === 'number' &&
        (error.context as { status: number }).status !== 404;
      if (isHttpStatusError && !msg.includes('Failed to send a request')) {
        const detailedMsg = await extractFunctionsErrorMessage(error);
        return { ok: false, error: `Erreur serveur (${detailedMsg})` };
      }
      edgeUnavailable = true;
    }
  } catch {
    edgeUnavailable = true;
  }

  if (!edgeUnavailable) {
    return { ok: false, error: 'Réponse invalide lors du changement de statut.' };
  }

  try {
    const { data, error } = await supabase
      .from('profiles')
      .update({
        is_active: isActive,
        archived_at: archivedAt,
      })
      .eq('id', profileId)
      .select('*')
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: `Erreur Supabase : ${error?.message || 'Impossible de modifier le statut du compte.'}`,
      };
    }

    await db.profiles.put(data as Profile);
    return { ok: true, data: data as Profile };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erreur lors du changement de statut.',
    };
  }
}

/**
 * Récupère tous les pointages sur une plage de dates depuis Supabase (sans la limite mobile de 300 lignes).
 */
export async function fetchAdminPointagesRange(
  startDate: string,
  endDate: string,
  isDemo = isDemoSessionActive()
): Promise<MutationResult<PointageLocal[]>> {
  if (startDate && endDate && startDate > endDate) {
    return { ok: true, data: [] };
  }

  if (isDemo || !isOnlineNavigator()) {
    const localRows = await db.pointages
      .where('date')
      .between(startDate || '1970-01-01', endDate || '2999-12-31', true, true)
      .toArray();
    return { ok: true, data: localRows };
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.user) {
    const localRows = await db.pointages.toArray();
    return { ok: true, data: localRows };
  }

  try {
    const pageSize = 1000;
    const allRemote: Record<string, unknown>[] = [];
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from('pointages')
        .select('*')
        .gte('date', startDate)
        .lte('date', endDate)
        .order('date', { ascending: false })
        .range(from, from + pageSize - 1);

      if (error || !Array.isArray(data)) {
        const fallback = await db.pointages
          .where('date')
          .between(startDate, endDate, true, true)
          .toArray();
        return {
          ok: false,
          data: fallback,
          error: error ? `Erreur chargement pointages : ${error.message}` : undefined,
        };
      }

      allRemote.push(...(data as Record<string, unknown>[]));
      if (data.length < pageSize) break;
      from += pageSize;
      if (from >= 20000) break;
    }

    const mapped: PointageLocal[] = allRemote.map((rp) => ({
      id: String(rp.id),
      profile_id: String(rp.profile_id),
      chantier_id: rp.chantier_id ? String(rp.chantier_id) : null,
      date: String(rp.date),
      heure_debut: typeof rp.heure_debut === 'string' ? normalizeTimeString(rp.heure_debut) : null,
      heure_fin: typeof rp.heure_fin === 'string' ? normalizeTimeString(rp.heure_fin) : null,
      heures_totales: Number(rp.heures_totales) || 0,
      temps_pause: Number(rp.temps_pause) || 0,
      heures_sup: Number(rp.heures_sup) || 0,
      synchronise_le: typeof rp.synchronise_le === 'string' ? rp.synchronise_le : null,
      synced: true,
      error: null,
      created_at: typeof rp.created_at === 'string' ? rp.created_at : undefined,
      updated_at: typeof rp.updated_at === 'string' ? rp.updated_at : undefined,
    }));

    if (typeof indexedDB !== 'undefined') {
      // Réconcilie les pointages déjà synchronisés dans cette plage sans toucher aux brouillons locaux (!synced)
      const remoteIds = new Set(mapped.map((m) => m.id));
      const existingInRange = await db.pointages
        .where('date')
        .between(startDate || '1970-01-01', endDate || '2999-12-31', true, true)
        .toArray();

      const staleSyncedIds = existingInRange
        .filter((localPt) => localPt.synced && !remoteIds.has(localPt.id))
        .map((localPt) => localPt.id);

      if (staleSyncedIds.length > 0) {
        await db.pointages.bulkDelete(staleSyncedIds).catch(() => {});
      }

      const unsyncedKeys = new Set(
        existingInRange
          .filter((localPt) => !localPt.synced)
          .map((localPt) => `${localPt.profile_id}::${localPt.date}`)
      );
      const toPut = mapped.filter(
        (remotePt) => !unsyncedKeys.has(`${remotePt.profile_id}::${remotePt.date}`)
      );

      if (toPut.length > 0) {
        await db.pointages.bulkPut(toPut).catch(() => {});
      }
    }

    return { ok: true, data: mapped };
  } catch (err) {
    const fallback = await db.pointages
      .where('date')
      .between(startDate, endDate, true, true)
      .toArray();
    return {
      ok: false,
      data: fallback,
      error: err instanceof Error ? err.message : 'Erreur réseau',
    };
  }
}

/**
 * Permet à un chef d'équipe ou administrateur de créer ou corriger un pointage depuis le portail PC.
 */
export async function adminSavePointage(
  input: AdminPointageInput,
  isDemo = isDemoSessionActive()
): Promise<MutationResult<PointageLocal>> {
  const existing = await db.pointages
    .where('[profile_id+date]')
    .equals([input.profile_id, input.date])
    .first();

  const nowIso = new Date().toISOString();
  const id = existing ? existing.id : generateUUID();
  const heureDebut = input.heure_debut ? normalizeTimeString(input.heure_debut) : null;
  const heureFin = input.heure_fin ? normalizeTimeString(input.heure_fin) : null;

  if (isDemo) {
    const record: PointageLocal = {
      id,
      profile_id: input.profile_id,
      chantier_id: input.chantier_id ?? null,
      date: input.date,
      heure_debut: heureDebut,
      heure_fin: heureFin,
      heures_totales: Number(input.heures_totales) || 0,
      temps_pause: Number(input.temps_pause) || 0,
      heures_sup: Number(input.heures_sup) || 0,
      synchronise_le: nowIso,
      synced: true,
      error: null,
      created_at: existing?.created_at ?? nowIso,
      updated_at: nowIso,
    };
    await db.pointages.put(record);
    return { ok: true, data: record };
  }

  const ctx = await getAuthenticatedOnlineAdminContext();
  if (ctx.kind === 'blocked') {
    return { ok: false, error: ctx.error };
  }

  try {
    const payload: {
      id: string;
      profile_id: string;
      chantier_id: string | null;
      date: string;
      heure_debut?: string | null;
      heure_fin?: string | null;
      heures_totales: number;
      temps_pause: number;
      heures_sup: number;
      synchronise_le: string;
      updated_at: string;
    } = {
      id,
      profile_id: input.profile_id,
      chantier_id: input.chantier_id ?? null,
      date: input.date,
      heure_debut: heureDebut,
      heure_fin: heureFin,
      heures_totales: Number(input.heures_totales) || 0,
      temps_pause: Number(input.temps_pause) || 0,
      heures_sup: Number(input.heures_sup) || 0,
      synchronise_le: nowIso,
      updated_at: nowIso,
    };

    let { data, error } = await supabase
      .from('pointages')
      .upsert(payload, { onConflict: 'profile_id,date' })
      .select('*')
      .single();

    if (error && (error.message.includes('heure_debut') || error.message.includes('heure_fin'))) {
      delete payload.heure_debut;
      delete payload.heure_fin;
      const retry = await supabase
        .from('pointages')
        .upsert(payload, { onConflict: 'profile_id,date' })
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error || !data) {
      return {
        ok: false,
        error: `Erreur Supabase : ${error?.message || 'Impossible de sauvegarder le pointage.'}`,
      };
    }

    if (existing && existing.id !== data.id) {
      await db.pointages.delete(existing.id);
    }

    const saved: PointageLocal = {
      id: data.id,
      profile_id: data.profile_id,
      chantier_id: data.chantier_id ?? null,
      date: data.date,
      heure_debut: data.heure_debut ? normalizeTimeString(data.heure_debut) : null,
      heure_fin: data.heure_fin ? normalizeTimeString(data.heure_fin) : null,
      heures_totales: Number(data.heures_totales) || 0,
      temps_pause: Number(data.temps_pause) || 0,
      heures_sup: Number(data.heures_sup) || 0,
      synchronise_le: data.synchronise_le ?? nowIso,
      synced: true,
      error: null,
      created_at: data.created_at ?? nowIso,
      updated_at: data.updated_at ?? nowIso,
    };
    await db.pointages.put(saved);
    return { ok: true, data: saved };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erreur lors de la sauvegarde du pointage.',
    };
  }
}

/**
 * Supprime un pointage erroné (superviseur/admin).
 */
export async function adminDeletePointage(
  pointageId: string,
  isDemo = isDemoSessionActive()
): Promise<MutationResult> {
  if (isDemo) {
    await db.pointages.delete(pointageId);
    return { ok: true };
  }

  const ctx = await getAuthenticatedOnlineAdminContext();
  if (ctx.kind === 'blocked') {
    return { ok: false, error: ctx.error };
  }

  try {
    const { error } = await supabase.from('pointages').delete().eq('id', pointageId);
    if (error) {
      return { ok: false, error: `Erreur Supabase : ${error.message}` };
    }
    await db.pointages.delete(pointageId);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erreur lors de la suppression du pointage.',
    };
  }
}
