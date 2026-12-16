import { isSupervisorRole } from './formatters.ts';
import type { ChantierDocument, UserRole } from '../types/database';

export const CHANTIER_DOCUMENTS_BUCKET = 'chantier-documents';
export const MAX_CHANTIER_DOCUMENT_SIZE_BYTES = 20 * 1024 * 1024; // 20 Mo
export const MAX_CHANTIER_DOCUMENT_NAME_LENGTH = 160;

export const ACCEPT_CHANTIER_DOCUMENT_EXTENSIONS =
  '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.jpg,.jpeg,.png,.webp,.heic,.heif';

const EXTENSION_TO_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
  txt: 'text/plain',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
};

export const ALLOWED_DOCUMENT_MIME_TYPES = new Set<string>([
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
  'image/heif',
]);

export function getFileExtension(fileName: string): string {
  const trimmed = fileName.trim();
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === trimmed.length - 1) return '';
  return trimmed.slice(lastDot + 1).toLowerCase();
}

export function resolveDocumentMimeType(file: { name: string; type?: string }): string | null {
  const ext = getFileExtension(file.name);
  if (!ext || !(ext in EXTENSION_TO_MIME)) {
    return null;
  }

  const rawBase = (file.type || '').split(';')[0]?.trim().toLowerCase() ?? '';
  let rawType = rawBase;
  if (rawType === 'image/jpg') {
    rawType = 'image/jpeg';
  } else if (
    rawType === 'text/x-csv' ||
    rawType === 'application/x-csv' ||
    rawType === 'text/comma-separated-values'
  ) {
    rawType = 'text/csv';
  }

  if (ALLOWED_DOCUMENT_MIME_TYPES.has(rawType)) {
    return rawType;
  }

  if (!rawType || rawType === 'application/octet-stream' || rawType === 'binary/octet-stream') {
    return EXTENSION_TO_MIME[ext] ?? null;
  }

  return null;
}

export function truncateDocumentFileName(fileName: string, maxLength = 255): string {
  const trimmed = fileName.trim();
  if (trimmed.length <= maxLength) return trimmed;
  const ext = getFileExtension(trimmed);
  if (!ext || ext.length + 2 >= maxLength) {
    return trimmed.slice(0, maxLength);
  }
  const suffix = `.${ext}`;
  return `${trimmed.slice(0, maxLength - suffix.length)}${suffix}`;
}

export function getDefaultDocumentDisplayName(fileName: string): string {
  const trimmed = fileName.trim();
  if (!trimmed) return '';
  const lastDot = trimmed.lastIndexOf('.');
  const base = lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed;
  return base.slice(0, MAX_CHANTIER_DOCUMENT_NAME_LENGTH);
}

export type DocumentValidationResult =
  | { ok: true; cleanName: string; mimeType: string }
  | { ok: false; error: string };

export function validateChantierDocumentFile(
  file: { name: string; size: number; type?: string } | null | undefined,
  customName: string
): DocumentValidationResult {
  if (!file) {
    return { ok: false, error: 'Veuillez sélectionner un fichier à envoyer.' };
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: 'Le fichier sélectionné est vide ou invalide.' };
  }

  if (file.size > MAX_CHANTIER_DOCUMENT_SIZE_BYTES) {
    return {
      ok: false,
      error: 'Le fichier dépasse la taille maximale autorisée de 20 Mo.',
    };
  }

  const mimeType = resolveDocumentMimeType(file);
  if (!mimeType) {
    return {
      ok: false,
      error:
        'Format non supporté. Formats autorisés : PDF, Word, Excel, CSV, TXT, JPEG, PNG, WebP, HEIC.',
    };
  }

  const cleanName = customName.trim();
  if (!cleanName) {
    return { ok: false, error: 'Veuillez saisir un nom pour ce document.' };
  }

  if (cleanName.length > MAX_CHANTIER_DOCUMENT_NAME_LENGTH) {
    return {
      ok: false,
      error: `Le nom du document ne doit pas dépasser ${MAX_CHANTIER_DOCUMENT_NAME_LENGTH} caractères.`,
    };
  }

  return { ok: true, cleanName, mimeType };
}

export function sanitizeStorageFileName(fileName: string): string {
  const ext = getFileExtension(fileName);
  const rawBase = ext ? fileName.slice(0, fileName.lastIndexOf('.')) : fileName;

  const normalizedBase = rawBase
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);

  const safeBase = normalizedBase || 'document';
  return ext ? `${safeBase}.${ext}` : safeBase;
}

export function buildChantierDocumentStoragePath(
  chantierId: string,
  docId: string,
  fileName: string
): string {
  return `${chantierId}/${docId}-${sanitizeStorageFileName(fileName)}`;
}

export function canDeleteChantierDocument(
  doc: Pick<ChantierDocument, 'uploaded_by'>,
  currentUserId?: string | null,
  currentUserRole?: UserRole | string | null
): boolean {
  if (!currentUserId) return false;
  if (doc.uploaded_by === currentUserId) return true;
  return isSupervisorRole(currentUserRole);
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 o';
  if (bytes < 1024) return `${Math.round(bytes)} o`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

export function getDocumentCategoryInfo(
  mimeType: string,
  fileName: string
): { badge: string; label: string; isImage: boolean } {
  const ext = getFileExtension(fileName);
  const normalizedMime = mimeType.toLowerCase();

  if (normalizedMime === 'application/pdf' || ext === 'pdf') {
    return { badge: 'PDF', label: 'Document PDF', isImage: false };
  }
  if (
    normalizedMime.includes('wordprocessingml') ||
    normalizedMime === 'application/msword' ||
    ext === 'doc' ||
    ext === 'docx'
  ) {
    return { badge: 'DOC', label: 'Document Word', isImage: false };
  }
  if (
    normalizedMime.includes('spreadsheetml') ||
    normalizedMime === 'application/vnd.ms-excel' ||
    ext === 'xls' ||
    ext === 'xlsx'
  ) {
    return { badge: 'XLS', label: 'Tableur Excel', isImage: false };
  }
  if (normalizedMime === 'text/csv' || normalizedMime === 'application/csv' || ext === 'csv') {
    return { badge: 'CSV', label: 'Fichier CSV', isImage: false };
  }
  if (normalizedMime === 'text/plain' || ext === 'txt') {
    return { badge: 'TXT', label: 'Fichier texte', isImage: false };
  }
  if (normalizedMime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'].includes(ext)) {
    return { badge: 'IMG', label: 'Image / Plan', isImage: true };
  }

  return { badge: 'DOC', label: 'Document', isImage: false };
}

export interface DocumentFallbackLink {
  docId: string;
  name: string;
  url: string;
}

/**
 * Tente d'ouvrir l'URL signée dans un nouvel onglet.
 * N'utilise pas l'option 'noopener,noreferrer' dans window.open car selon la spec HTML
 * elle force window.open à retourner null même quand l'onglet s'ouvre ; on neutralise
 * plutôt opened.opener = null après ouverture.
 * Sur iOS Safari / PWA standalone, window.open après un await est bloqué par le popup-blocker
 * WebKit (retourne null ou { closed: true }) : retourne alors un lien de secours cliquable.
 */
export function attemptOpenSignedDocument(
  doc: Pick<ChantierDocument, 'id' | 'name'>,
  signedUrl: string,
  openFn: ((url: string, target: string) => unknown) | undefined =
    typeof window !== 'undefined' && typeof window.open === 'function'
      ? window.open.bind(window)
      : undefined
): DocumentFallbackLink | null {
  let opened: unknown = null;
  if (openFn) {
    try {
      opened = openFn(signedUrl, '_blank');
    } catch {
      opened = null;
    }
  }
  const isClosed =
    typeof opened === 'object' &&
    opened !== null &&
    'closed' in opened &&
    (opened as { closed?: boolean }).closed === true;

  if (opened && !isClosed) {
    try {
      if (typeof opened === 'object' && 'opener' in opened) {
        (opened as { opener: unknown }).opener = null;
      }
    } catch {
      // Ignore cross-origin opener assignment restriction
    }
    return null;
  }
  return {
    docId: doc.id,
    name: doc.name,
    url: signedUrl,
  };
}
