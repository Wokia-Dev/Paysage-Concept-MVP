import { db } from './db.ts';
import { supabase } from './supabase.ts';
import { generateUUID } from './formatters.ts';
import { notifyChatUpdates } from './chatService.ts';
import type { NewAffectationInput } from './affectationsUtils.ts';
import type { Affectation, Chantier, ChantierStatut } from '../types/database';

export interface BatchAffectationPayload {
  toAdd: NewAffectationInput[];
  toRemoveIds: string[];
}

export interface ChantierFormInput {
  nom_client: string;
  adresse: string;
  statut: ChantierStatut;
  date_debut?: string;
  date_fin?: string;
  description?: string;
  contact_client?: string;
  telephone_client?: string;
  consignes_securite?: string;
}

export interface MutationResult<T = undefined> {
  ok: boolean;
  data?: T;
  error?: string;
}

type MutationMode =
  | { kind: 'demo' }
  | { kind: 'online_jwt' }
  | { kind: 'blocked'; error: string };

async function resolveMutationMode(): Promise<MutationMode> {
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  const isDemo =
    typeof localStorage !== 'undefined' && localStorage.getItem('paysage_is_demo') === 'true';
  const hasStoredProfile =
    typeof localStorage !== 'undefined' &&
    Boolean(localStorage.getItem('paysage_active_profile_id'));

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (session?.user) {
    if (!isOnline) {
      return {
        kind: 'blocked',
        error:
          'Connexion réseau requise pour modifier les chantiers ou affectations en session Supabase.',
      };
    }
    return { kind: 'online_jwt' };
  }

  if (!isDemo && hasStoredProfile) {
    return {
      kind: 'blocked',
      error: isOnline
        ? 'Session Supabase expirée ou absente. Veuillez vous reconnecter.'
        : 'Connexion réseau requise pour modifier les chantiers ou affectations en session Supabase.',
    };
  }

  return { kind: 'demo' };
}

/**
 * Crée un nouveau chantier dans Dexie et le synchronise avec Supabase si une session JWT est active.
 */
export async function createChantier(
  input: ChantierFormInput
): Promise<MutationResult<Chantier>> {
  const newChantier: Chantier = {
    id: generateUUID(),
    nom_client: input.nom_client.trim(),
    adresse: input.adresse.trim(),
    statut: input.statut,
    date_debut: input.date_debut || undefined,
    date_fin: input.date_fin || undefined,
    description: input.description?.trim() || undefined,
    contact_client: input.contact_client?.trim() || undefined,
    telephone_client: input.telephone_client?.trim() || undefined,
    consignes_securite: input.consignes_securite?.trim() || undefined,
  };

  try {
    const mode = await resolveMutationMode();
    if (mode.kind === 'blocked') {
      return { ok: false, error: mode.error };
    }

    if (mode.kind === 'online_jwt') {
      const { error } = await supabase.from('chantiers').insert({
        id: newChantier.id,
        nom_client: newChantier.nom_client,
        adresse: newChantier.adresse,
        statut: newChantier.statut,
        date_debut: newChantier.date_debut || null,
        date_fin: newChantier.date_fin || null,
        description: newChantier.description || null,
        contact_client: newChantier.contact_client || null,
        telephone_client: newChantier.telephone_client || null,
        consignes_securite: newChantier.consignes_securite || null,
      });

      if (error) {
        return { ok: false, error: `Erreur Supabase : ${error.message}` };
      }
    }

    await db.chantiers.put(newChantier);

    if (mode.kind === 'online_jwt') {
      // Récupère immédiatement le canal créé par le trigger SQL sur public.chantiers
      try {
        const { data: createdChannel } = await supabase
          .from('chat_channels')
          .select('*')
          .eq('chantier_id', newChantier.id)
          .maybeSingle();

        if (createdChannel) {
          await db.chat_channels.put(createdChannel);
          notifyChatUpdates();
        }
      } catch {
        // Le canal sera récupéré lors de la prochaine synchro chat
      }
    } else if (typeof indexedDB !== 'undefined') {
      // Mode Démo locale : crée aussi le canal chantier correspondant dans Dexie
      await db.chat_channels
        .put({
          id: generateUUID(),
          title: newChantier.nom_client,
          category: 'chantier',
          chantier_id: newChantier.id,
          is_archived: newChantier.statut === 'termine',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .then(() => notifyChatUpdates())
        .catch(() => {});
    }

    return { ok: true, data: newChantier };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erreur lors de la création du chantier',
    };
  }
}

/**
 * Met à jour un chantier existant dans Dexie et Supabase.
 */
export async function updateChantier(
  chantierId: string,
  input: ChantierFormInput
): Promise<MutationResult> {
  const updatedData: Partial<Chantier> = {
    nom_client: input.nom_client.trim(),
    adresse: input.adresse.trim(),
    statut: input.statut,
    date_debut: input.date_debut || undefined,
    date_fin: input.date_fin || undefined,
    description: input.description?.trim() || undefined,
    ...(input.contact_client !== undefined
      ? { contact_client: input.contact_client.trim() || undefined }
      : {}),
    ...(input.telephone_client !== undefined
      ? { telephone_client: input.telephone_client.trim() || undefined }
      : {}),
    ...(input.consignes_securite !== undefined
      ? { consignes_securite: input.consignes_securite.trim() || undefined }
      : {}),
  };

  try {
    const mode = await resolveMutationMode();
    if (mode.kind === 'blocked') {
      return { ok: false, error: mode.error };
    }

    if (mode.kind === 'online_jwt') {
      const { error } = await supabase
        .from('chantiers')
        .update({
          nom_client: updatedData.nom_client,
          adresse: updatedData.adresse,
          statut: updatedData.statut,
          date_debut: updatedData.date_debut || null,
          date_fin: updatedData.date_fin || null,
          description: updatedData.description || null,
          ...(input.contact_client !== undefined
            ? { contact_client: updatedData.contact_client || null }
            : {}),
          ...(input.telephone_client !== undefined
            ? { telephone_client: updatedData.telephone_client || null }
            : {}),
          ...(input.consignes_securite !== undefined
            ? { consignes_securite: updatedData.consignes_securite || null }
            : {}),
        })
        .eq('id', chantierId);

      if (error) {
        return { ok: false, error: `Erreur Supabase : ${error.message}` };
      }
    }

    await db.chantiers.update(chantierId, updatedData);

    let syncedRemoteChannel = false;
    if (mode.kind === 'online_jwt') {
      try {
        const { data: updatedChannel } = await supabase
          .from('chat_channels')
          .select('*')
          .eq('chantier_id', chantierId)
          .maybeSingle();

        if (updatedChannel) {
          await db.chat_channels.put(updatedChannel);
          syncedRemoteChannel = true;
          notifyChatUpdates();
        }
      } catch {
        // Fallback local ci-dessous
      }
    }

    if (!syncedRemoteChannel && typeof indexedDB !== 'undefined') {
      try {
        const existingChannel = await db.chat_channels
          .where('chantier_id')
          .equals(chantierId)
          .first();
        if (existingChannel) {
          await db.chat_channels.update(existingChannel.id, {
            ...(updatedData.nom_client ? { title: updatedData.nom_client } : {}),
            is_archived: updatedData.statut === 'termine',
            updated_at: new Date().toISOString(),
          });
          notifyChatUpdates();
        }
      } catch {
        // Ignore si Dexie indisponible
      }
    }

    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erreur lors de la mise à jour du chantier',
    };
  }
}

/**
 * Met à jour uniquement le statut d'un chantier dans Dexie et Supabase.
 */
export async function updateChantierStatut(
  chantierId: string,
  statut: ChantierStatut
): Promise<MutationResult> {
  try {
    const mode = await resolveMutationMode();
    if (mode.kind === 'blocked') {
      return { ok: false, error: mode.error };
    }

    if (mode.kind === 'online_jwt') {
      const { error } = await supabase
        .from('chantiers')
        .update({ statut })
        .eq('id', chantierId);

      if (error) {
        return { ok: false, error: `Erreur Supabase : ${error.message}` };
      }
    }

    await db.chantiers.update(chantierId, { statut });

    let syncedRemoteChannel = false;
    if (mode.kind === 'online_jwt') {
      try {
        const { data: updatedChannel } = await supabase
          .from('chat_channels')
          .select('*')
          .eq('chantier_id', chantierId)
          .maybeSingle();

        if (updatedChannel) {
          await db.chat_channels.put(updatedChannel);
          syncedRemoteChannel = true;
          notifyChatUpdates();
        }
      } catch {
        // Fallback local ci-dessous
      }
    }

    if (!syncedRemoteChannel && typeof indexedDB !== 'undefined') {
      try {
        const existingChannel = await db.chat_channels
          .where('chantier_id')
          .equals(chantierId)
          .first();
        if (existingChannel) {
          await db.chat_channels.update(existingChannel.id, {
            is_archived: statut === 'termine',
            updated_at: new Date().toISOString(),
          });
          notifyChatUpdates();
        }
      } catch {
        // Ignore si Dexie indisponible
      }
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erreur lors du changement de statut',
    };
  }
}

/**
 * Ajoute ou retire l'affectation d'un équipier sur un chantier pour une date donnée.
 */
export async function toggleWorkerAffectation(params: {
  chantierId: string;
  profileId: string;
  dateIntervention: string;
  existingAff?: Affectation;
}): Promise<MutationResult<{ action: 'added' | 'removed'; affectation?: Affectation }>> {
  const { chantierId, profileId, dateIntervention, existingAff } = params;

  try {
    const mode = await resolveMutationMode();
    if (mode.kind === 'blocked') {
      return { ok: false, error: mode.error };
    }

    if (existingAff) {
      if (mode.kind === 'online_jwt') {
        const { error } = await supabase.from('affectations').delete().eq('id', existingAff.id);
        if (error) {
          return { ok: false, error: `Erreur Supabase : ${error.message}` };
        }
      }
      await db.affectations.delete(existingAff.id);
      return { ok: true, data: { action: 'removed' } };
    }

    const newAff: Affectation = {
      id: generateUUID(),
      chantier_id: chantierId,
      profile_id: profileId,
      date_intervention: dateIntervention,
    };

    if (mode.kind === 'online_jwt') {
      const { error } = await supabase.from('affectations').insert({
        id: newAff.id,
        chantier_id: newAff.chantier_id,
        profile_id: newAff.profile_id,
        date_intervention: newAff.date_intervention,
      });

      if (error) {
        return { ok: false, error: `Erreur Supabase : ${error.message}` };
      }
    }

    await db.affectations.put(newAff);
    return { ok: true, data: { action: 'added', affectation: newAff } };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors de la modification de l'affectation",
    };
  }
}

/**
 * Applique un lot d'ajouts et de retraits d'affectations dans Dexie et Supabase (si session JWT active).
 */
export async function applyBatchAffectations(
  payload: BatchAffectationPayload
): Promise<MutationResult<{ addedCount: number; removedCount: number }>> {
  const { toAdd, toRemoveIds } = payload;
  if (toAdd.length === 0 && toRemoveIds.length === 0) {
    return { ok: true, data: { addedCount: 0, removedCount: 0 } };
  }

  try {
    const mode = await resolveMutationMode();
    if (mode.kind === 'blocked') {
      return { ok: false, error: mode.error };
    }

    if (toRemoveIds.length > 0) {
      if (mode.kind === 'online_jwt') {
        const { error } = await supabase.from('affectations').delete().in('id', toRemoveIds);
        if (error) {
          return { ok: false, error: `Erreur Supabase : ${error.message}` };
        }
      }
      await db.affectations.bulkDelete(toRemoveIds);
    }

    const newRecords: Affectation[] = toAdd.map((item) => ({
      id: generateUUID(),
      chantier_id: item.chantier_id,
      profile_id: item.profile_id,
      date_intervention: item.date_intervention,
    }));

    if (newRecords.length > 0) {
      if (mode.kind === 'online_jwt') {
        const { error } = await supabase.from('affectations').insert(
          newRecords.map((rec) => ({
            id: rec.id,
            chantier_id: rec.chantier_id,
            profile_id: rec.profile_id,
            date_intervention: rec.date_intervention,
          }))
        );
        if (error) {
          return { ok: false, error: `Erreur Supabase : ${error.message}` };
        }
      }
      await db.affectations.bulkPut(newRecords);
    }

    return {
      ok: true,
      data: {
        addedCount: newRecords.length,
        removedCount: toRemoveIds.length,
      },
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Erreur lors de la mise à jour groupée des affectations',
    };
  }
}
