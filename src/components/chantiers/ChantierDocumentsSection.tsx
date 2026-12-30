import React, { useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  FileText,
  Loader2,
  Plus,
  X,
} from 'lucide-react';
import {
  canDeleteChantierDocument,
  type DocumentFallbackLink,
} from '../../lib/chantierDocumentsUtils';
import { ChantierDocumentRow } from './ChantierDocumentRow';
import { ChantierDocumentUploadModal } from './ChantierDocumentUploadModal';
import type { ChantierDocument, UserRole } from '../../types/database';

const DEMO_ENABLED = import.meta.env.VITE_ENABLE_DEMO === 'true';

interface ChantierDocumentsSectionProps {
  documents: ChantierDocument[];
  loading: boolean;
  documentsError?: string | null;
  requiresAuth?: boolean;
  currentUserId?: string | null;
  currentUserRole?: UserRole | string | null;
  isDemo: boolean;
  isOnline: boolean;
  uploading: boolean;
  deletingId: string | null;
  openingId: string | null;
  fallbackLink?: DocumentFallbackLink | null;
  onUpload: (file: File, customName: string) => Promise<{ ok: boolean; error?: string }>;
  onDelete: (doc: ChantierDocument) => Promise<void>;
  onOpen: (doc: ChantierDocument) => Promise<void>;
  onClearFallbackLink?: () => void;
  onBlockedAction: (message: string) => void;
}

export const ChantierDocumentsSection: React.FC<ChantierDocumentsSectionProps> = ({
  documents,
  loading,
  documentsError,
  requiresAuth,
  currentUserId,
  currentUserRole,
  isDemo,
  isOnline,
  uploading,
  deletingId,
  openingId,
  fallbackLink,
  onUpload,
  onDelete,
  onOpen,
  onClearFallbackLink,
  onBlockedAction,
}) => {
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const isAuthBlocked = Boolean(isDemo || requiresAuth);

  const handleAddClick = () => {
    if (isAuthBlocked) {
      onBlockedAction(
        'Connexion requise pour ajouter ou supprimer des documents partagés.'
      );
      return;
    }
    if (!isOnline) {
      onBlockedAction('Connexion réseau requise pour envoyer un document.');
      return;
    }
    setIsUploadModalOpen(true);
  };

  const handleConfirmDelete = async (doc: ChantierDocument) => {
    setConfirmDeleteId(null);
    await onDelete(doc);
  };

  return (
    <div className="bg-white dark:bg-[#172322] rounded-3xl p-5 border border-sable/80 dark:border-[#2A3F3C] shadow-soft space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-terracotta/15 dark:bg-terracotta/25 text-terracotta dark:text-[#E38D69] flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-sauge dark:text-[#9BB89B] truncate">
            Documents &amp; Plans du chantier
          </h2>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sable text-foret/80 dark:bg-[#263A37] dark:text-[#D5E6DC] shrink-0">
            {documents.length} fichier{documents.length > 1 ? 's' : ''}
          </span>
        </div>

        <button
          type="button"
          onClick={handleAddClick}
          className={`min-h-[48px] px-3.5 py-2 rounded-2xl text-xs font-bold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer ${
            isAuthBlocked || !isOnline
              ? 'bg-craie text-foret/60 border border-sable dark:bg-[#1E2E2C] dark:text-[#B8C7C2] dark:border-[#304744]'
              : 'bg-foret hover:bg-foret/90 dark:bg-[#235852] dark:hover:bg-[#2B6962] text-white shadow-xs'
          }`}
        >
          <Plus className="w-4 h-4" />
          <span>Ajouter</span>
        </button>
      </div>

      {isAuthBlocked && (
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 dark:bg-amber-950/60 dark:border-amber-700/60 dark:text-amber-200 flex items-start gap-2 text-xs">
          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span className="font-medium leading-relaxed">
            Connexion requise pour consulter, ajouter ou supprimer des documents partagés
            {DEMO_ENABLED && isDemo ? ' (mode démo actif)' : ''}.
          </span>
        </div>
      )}

      {!isAuthBlocked && !isOnline && (
        <div className="p-3 rounded-2xl bg-craie dark:bg-[#1E2E2C] border border-sable/80 dark:border-[#304744] text-foret/75 dark:text-[#B8C7C2] flex items-start gap-2 text-xs">
          <AlertCircle className="w-4 h-4 text-terracotta dark:text-[#E38D69] shrink-0 mt-0.5" />
          <span className="font-medium">
            Mode hors-ligne : la liste en cache est affichée, mais l&apos;envoi, l&apos;ouverture et
            la suppression nécessitent une connexion réseau.
          </span>
        </div>
      )}

      {!isAuthBlocked && documentsError && (
        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-950/75 dark:border-rose-700/60 dark:text-rose-200 flex items-start gap-2 text-xs">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <span className="font-medium leading-relaxed">{documentsError}</span>
        </div>
      )}

      {!isAuthBlocked && fallbackLink && (
        <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-foret dark:bg-[#1E2E2C] dark:border-[#304744] dark:text-[#EDF2F0] space-y-2.5 text-xs">
          <div className="flex items-start justify-between gap-2">
            <p className="font-semibold leading-relaxed">
              Ouverture automatique bloquée par le navigateur. Appuyez ci-dessous pour ouvrir «{' '}
              {fallbackLink.name} » :
            </p>
            <button
              type="button"
              onClick={() => onClearFallbackLink?.()}
              aria-label="Fermer le lien de secours"
              className="w-12 h-12 min-w-[48px] min-h-[48px] -mt-1 -mr-1 rounded-xl text-foret/65 hover:text-foret hover:bg-sable/40 dark:text-[#B8C7C2] dark:hover:text-[#EDF2F0] dark:hover:bg-[#263A37] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <a
            href={fallbackLink.url}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-foret hover:bg-foret/90 dark:bg-[#235852] dark:hover:bg-[#2B6962] text-white font-bold flex items-center justify-center gap-2 transition-all"
          >
            <ExternalLink className="w-4 h-4 shrink-0" />
            <span className="truncate">Ouvrir {fallbackLink.name}</span>
          </a>
        </div>
      )}

      {!isAuthBlocked && loading && documents.length === 0 ? (
        <div className="p-4 rounded-2xl bg-craie dark:bg-[#1E2E2C] border border-sable/70 dark:border-[#304744] text-xs text-foret/65 dark:text-[#B8C7C2] flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-foret dark:text-[#9BB89B]" />
          <span>Chargement des documents...</span>
        </div>
      ) : !isAuthBlocked && documents.length === 0 ? (
        <div className="p-4 rounded-2xl bg-craie dark:bg-[#1E2E2C] border border-dashed border-sable dark:border-[#304744] text-center space-y-1">
          <p className="text-xs font-bold text-foret/80 dark:text-[#EDF2F0]">
            Aucun document ajouté sur ce chantier
          </p>
          <p className="text-[11px] text-foret/60 dark:text-[#B8C7C2]">
            Appuyez sur Ajouter pour partager un plan, devis ou document avec l&apos;équipe.
          </p>
        </div>
      ) : (
        !isAuthBlocked && (
          <div className="space-y-2.5">
            {documents.map((doc) => (
              <ChantierDocumentRow
                key={doc.id}
                doc={doc}
                canDelete={canDeleteChantierDocument(doc, currentUserId, currentUserRole)}
                isConfirming={confirmDeleteId === doc.id}
                isDeleting={deletingId === doc.id}
                isOpening={openingId === doc.id}
                onOpen={onOpen}
                onRequestDelete={setConfirmDeleteId}
                onCancelDelete={() => setConfirmDeleteId(null)}
                onConfirmDelete={handleConfirmDelete}
              />
            ))}
          </div>
        )
      )}

      {isUploadModalOpen && (
        <ChantierDocumentUploadModal
          uploading={uploading}
          onClose={() => setIsUploadModalOpen(false)}
          onSubmit={onUpload}
        />
      )}
    </div>
  );
};
