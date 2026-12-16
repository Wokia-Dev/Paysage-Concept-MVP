import { db } from './db.ts';
import { supabase } from './supabase.ts';
import { generateUUID } from './formatters.ts';
import {
  buildChantierDocumentStoragePath,
  canDeleteChantierDocument,
  CHANTIER_DOCUMENTS_BUCKET,
  truncateDocumentFileName,
  validateChantierDocumentFile,
} from './chantierDocumentsUtils.ts';
import type { MutationResult } from './chantiersService.ts';
import type { ChantierDocument, UserRole } from '../types/database';

interface RemoteChantierDocumentRow {
  id: string;
  chantier_id: string;
  uploaded_by: string;
  name: string;
  file_name: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

const DEMO_REQUIRED_ERROR =
  'Connexion Supabase requise pour ajouter, ouvrir ou supprimer des documents partagés (mode Démo locale actif).';

function isDemoStorageFlag(): boolean {
  return typeof localStorage !== 'undefined' && localStorage.getItem('paysage_is_demo') === 'true';
}

function isNavigatorOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

function sortByCreatedDesc(docs: ChantierDocument[]): ChantierDocument[] {
  return [...docs].sort(
    (a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0)
  );
}

async function buildProfileNameMap(): Promise<Map<string, string>> {
  if (typeof indexedDB === 'undefined') {
    return new Map();
  }
  try {
    const profiles = await db.profiles.toArray();
    return new Map(
      profiles.map((p) => [p.id, `${p.prenom} ${p.nom}`.trim() || p.email || 'Équipier'])
    );
  } catch {
    return new Map();
  }
}

function mapRemoteRow(
  row: RemoteChantierDocumentRow,
  profileNames: Map<string, string>
): ChantierDocument {
  return {
    id: row.id,
    chantier_id: row.chantier_id,
    uploaded_by: row.uploaded_by,
    uploader_name: profileNames.get(row.uploaded_by) || null,
    name: row.name,
    file_name: row.file_name,
    storage_path: row.storage_path,
    mime_type: row.mime_type,
    size_bytes: Number(row.size_bytes) || 0,
    created_at: row.created_at,
  };
}

async function requireAuthenticatedOnlineSession(isDemo: boolean): Promise<
  | { ok: true; userId: string }
  | { ok: false; error: string }
> {
  if (isDemo || isDemoStorageFlag()) {
    return { ok: false, error: DEMO_REQUIRED_ERROR };
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.user) {
    return { ok: false, error: DEMO_REQUIRED_ERROR };
  }

  if (!isNavigatorOnline()) {
    return {
      ok: false,
      error: 'Connexion réseau requise pour accéder ou modifier les documents sur Supabase.',
    };
  }

  return { ok: true, userId: session.user.id };
}

/**
 * Charge les documents d'un chantier depuis Dexie (isolé en mode Démo locale).
 */
export async function loadLocalChantierDocuments(
  chantierId: string,
  isDemo: boolean
): Promise<ChantierDocument[]> {
  if (isDemo || isDemoStorageFlag() || typeof indexedDB === 'undefined') {
    return [];
  }

  try {
    const [rows, profileNames] = await Promise.all([
      db.chantier_documents.where('chantier_id').equals(chantierId).toArray(),
      buildProfileNameMap(),
    ]);

    return sortByCreatedDesc(
      rows.map((doc) => ({
        ...doc,
        uploader_name: doc.uploader_name || profileNames.get(doc.uploaded_by) || null,
      }))
    );
  } catch {
    return [];
  }
}

/**
 * Récupère et réconcilie les documents d'un chantier depuis Supabase.
 * En mode Démo, retourne toujours [] sans toucher au cache réel.
 */
export async function fetchChantierDocuments(
  chantierId: string,
  isDemo: boolean
): Promise<{ documents: ChantierDocument[]; error?: string; requiresAuth?: boolean }> {
  if (isDemo || isDemoStorageFlag()) {
    return { documents: [], requiresAuth: true };
  }

  if (!isNavigatorOnline()) {
    const cached = await loadLocalChantierDocuments(chantierId, false);
    return { documents: cached };
  }

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (isDemoStorageFlag()) {
      return { documents: [], requiresAuth: true };
    }

    if (!session?.user) {
      return {
        documents: [],
        requiresAuth: true,
        error: DEMO_REQUIRED_ERROR,
      };
    }

    const { data, error } = await supabase
      .from('chantier_documents')
      .select('*')
      .eq('chantier_id', chantierId)
      .order('created_at', { ascending: false });

    if (error || !Array.isArray(data)) {
      const cached = await loadLocalChantierDocuments(chantierId, false);
      return {
        documents: cached,
        error: error ? `Erreur chargement documents : ${error.message}` : undefined,
      };
    }

    const profileNames = await buildProfileNameMap();
    const mapped = sortByCreatedDesc(
      (data as RemoteChantierDocumentRow[]).map((row) => mapRemoteRow(row, profileNames))
    );

    if (typeof indexedDB !== 'undefined') {
      try {
        const remoteIdSet = new Set(mapped.map((d) => d.id));
        const localRows = await db.chantier_documents
          .where('chantier_id')
          .equals(chantierId)
          .toArray();
        const staleIds = localRows.filter((r) => !remoteIdSet.has(r.id)).map((r) => r.id);
        if (staleIds.length > 0) {
          await db.chantier_documents.bulkDelete(staleIds);
        }
        if (mapped.length > 0) {
          await db.chantier_documents.bulkPut(mapped);
        }
      } catch {
        // Ignore erreur d'écriture cache local
      }
    }

    return { documents: mapped };
  } catch (err) {
    const cached = await loadLocalChantierDocuments(chantierId, false);
    return {
      documents: cached,
      error: err instanceof Error ? err.message : 'Erreur réseau',
    };
  }
}

/**
 * Précharge et réconcilie toutes les métadonnées de documents chantier pour l'usage offline.
 */
export async function pullAllChantierDocuments(): Promise<void> {
  if (!isNavigatorOnline() || isDemoStorageFlag() || typeof indexedDB === 'undefined') {
    return;
  }

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.user || isDemoStorageFlag()) return;

    const { data, error } = await supabase.from('chantier_documents').select('*');
    if (error || !Array.isArray(data)) return;

    const profileNames = await buildProfileNameMap();
    const mapped = (data as RemoteChantierDocumentRow[]).map((row) =>
      mapRemoteRow(row, profileNames)
    );
    const remoteIdSet = new Set(mapped.map((d) => d.id));
    const localKeys = await db.chantier_documents.toCollection().primaryKeys();
    const staleIds = localKeys.filter((id) => !remoteIdSet.has(id));
    if (staleIds.length > 0) {
      await db.chantier_documents.bulkDelete(staleIds);
    }
    if (mapped.length > 0) {
      await db.chantier_documents.bulkPut(mapped);
    }
  } catch {
    // Non bloquant
  }
}

/**
 * Envoie un document sur Supabase Storage puis insère sa métadonnée dans public.chantier_documents.
 */
export async function uploadChantierDocument(params: {
  chantierId: string;
  file: File;
  customName: string;
  isDemo: boolean;
}): Promise<MutationResult<ChantierDocument>> {
  const authCheck = await requireAuthenticatedOnlineSession(params.isDemo);
  if (!authCheck.ok) {
    return { ok: false, error: authCheck.error };
  }

  const validation = validateChantierDocumentFile(params.file, params.customName);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  const docId = generateUUID();
  const safeFileName = truncateDocumentFileName(params.file.name, 255);
  const storagePath = buildChantierDocumentStoragePath(
    params.chantierId,
    docId,
    safeFileName
  );

  let uploadedToStorage = false;
  let dbCommitted = false;

  try {
    // @supabase/storage-js ignore options.contentType pour les Blob/File :
    // si file.type est vide ou un alias (ex: .heic, .csv Windows, image/jpg), on ré-encapsule
    // avec le MIME canonique validé pour satisfaire allowed_mime_types du bucket.
    const uploadBody =
      params.file.type === validation.mimeType
        ? params.file
        : new Blob([params.file], { type: validation.mimeType });

    const { error: uploadError } = await supabase.storage
      .from(CHANTIER_DOCUMENTS_BUCKET)
      .upload(storagePath, uploadBody, {
        contentType: validation.mimeType,
        upsert: false,
      });

    if (uploadError) {
      return {
        ok: false,
        error: `Erreur lors de l'envoi du fichier : ${uploadError.message}`,
      };
    }
    uploadedToStorage = true;

    const { data: inserted, error: dbError } = await supabase
      .from('chantier_documents')
      .insert({
        id: docId,
        chantier_id: params.chantierId,
        uploaded_by: authCheck.userId,
        name: validation.cleanName,
        file_name: safeFileName,
        storage_path: storagePath,
        mime_type: validation.mimeType,
        size_bytes: params.file.size,
      })
      .select('*')
      .single();

    if (dbError || !inserted) {
      // Nettoyage du fichier orphelin dans Storage en cas d'échec SQL/RLS
      await supabase.storage
        .from(CHANTIER_DOCUMENTS_BUCKET)
        .remove([storagePath])
        .catch(() => {});

      return {
        ok: false,
        error: `Erreur lors de l'enregistrement du document : ${dbError?.message || 'Réponse vide'}`,
      };
    }
    dbCommitted = true;

    const profileNames = await buildProfileNameMap();
    const doc = mapRemoteRow(inserted as RemoteChantierDocumentRow, profileNames);

    if (typeof indexedDB !== 'undefined') {
      await db.chantier_documents.put(doc).catch(() => {});
    }

    return { ok: true, data: doc };
  } catch (err) {
    if (uploadedToStorage && !dbCommitted) {
      await supabase.storage
        .from(CHANTIER_DOCUMENTS_BUCKET)
        .remove([storagePath])
        .catch(() => {});
    }

    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors de l'envoi du document.",
    };
  }
}

/**
 * Supprime un document (métadonnée SQL puis Storage) pour son auteur ou un superviseur.
 * Supprimer la ligne SQL en premier garantit qu'un refus RLS ou erreur réseau ne laisse pas
 * une entrée cassée pointant vers un fichier déjà supprimé du Storage.
 */
export async function deleteChantierDocument(params: {
  doc: ChantierDocument;
  currentUserRole?: UserRole | string | null;
  isDemo: boolean;
}): Promise<MutationResult<{ dbDeleted?: boolean }>> {
  const authCheck = await requireAuthenticatedOnlineSession(params.isDemo);
  if (!authCheck.ok) {
    return { ok: false, error: authCheck.error };
  }

  if (!canDeleteChantierDocument(params.doc, authCheck.userId, params.currentUserRole)) {
    return {
      ok: false,
      error: "Vous n'avez pas l'autorisation de supprimer ce document.",
    };
  }

  try {
    const { error: dbError } = await supabase
      .from('chantier_documents')
      .delete()
      .eq('id', params.doc.id);

    if (dbError) {
      return {
        ok: false,
        error: `Erreur lors de la suppression en base : ${dbError.message}`,
      };
    }

    if (typeof indexedDB !== 'undefined') {
      await db.chantier_documents.delete(params.doc.id).catch(() => {});
    }

    const { error: storageError } = await supabase.storage
      .from(CHANTIER_DOCUMENTS_BUCKET)
      .remove([params.doc.storage_path]);

    if (storageError) {
      return {
        ok: false,
        data: { dbDeleted: true },
        error: `Document retiré de la liste, mais suppression du fichier Storage incomplète : ${storageError.message}`,
      };
    }

    return { ok: true, data: { dbDeleted: true } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erreur lors de la suppression du document.',
    };
  }
}

/**
 * Génère une URL signée temporaire (5 min) pour ouvrir ou télécharger un document privé.
 */
export async function getChantierDocumentSignedUrl(
  storagePath: string,
  isDemo: boolean
): Promise<MutationResult<string>> {
  const authCheck = await requireAuthenticatedOnlineSession(isDemo);
  if (!authCheck.ok) {
    return { ok: false, error: authCheck.error };
  }

  try {
    const { data, error } = await supabase.storage
      .from(CHANTIER_DOCUMENTS_BUCKET)
      .createSignedUrl(storagePath, 300);

    if (error || !data?.signedUrl) {
      return {
        ok: false,
        error: error?.message || 'Impossible de générer le lien de téléchargement.',
      };
    }

    return { ok: true, data: data.signedUrl };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erreur lors de la récupération du document.',
    };
  }
}
