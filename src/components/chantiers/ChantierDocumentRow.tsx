import React from 'react';
import {
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Trash2,
} from 'lucide-react';
import { formatFileSize, getDocumentCategoryInfo } from '../../lib/chantierDocumentsUtils';
import type { ChantierDocument } from '../../types/database';

interface ChantierDocumentRowProps {
  doc: ChantierDocument;
  canDelete: boolean;
  isConfirming: boolean;
  isDeleting: boolean;
  isOpening: boolean;
  onOpen: (doc: ChantierDocument) => Promise<void>;
  onRequestDelete: (docId: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (doc: ChantierDocument) => Promise<void>;
}

function formatDocumentDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
}

export const ChantierDocumentRow: React.FC<ChantierDocumentRowProps> = ({
  doc,
  canDelete,
  isConfirming,
  isDeleting,
  isOpening,
  onOpen,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}) => {
  const category = getDocumentCategoryInfo(doc.mime_type, doc.file_name);
  const dateLabel = formatDocumentDate(doc.created_at);

  return (
    <div className="p-3 rounded-2xl bg-craie dark:bg-[#1E2E2C] border border-sable/70 dark:border-[#304744] hover:border-sauge dark:hover:border-[#4A6B66] transition-all shadow-2xs space-y-2">
      <div className="flex items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={() => onOpen(doc)}
          disabled={isOpening || isDeleting}
          className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[48px] cursor-pointer disabled:opacity-60"
        >
          <div
            className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 shadow-xs ${
              category.isImage ? 'bg-foret dark:bg-[#235852]' : 'bg-terracotta'
            }`}
          >
            {category.isImage ? (
              <ImageIcon className="w-5 h-5" />
            ) : category.badge === 'XLS' || category.badge === 'CSV' ? (
              <FileSpreadsheet className="w-5 h-5" />
            ) : (
              <FileText className="w-5 h-5" />
            )}
          </div>
          <div className="overflow-hidden min-w-0">
            <p className="text-xs font-bold text-foret dark:text-[#EDF2F0] truncate">
              {doc.name}
            </p>
            <p className="text-[11px] text-foret/65 dark:text-[#B8C7C2] truncate">
              {category.badge} • {formatFileSize(doc.size_bytes)}
              {doc.uploader_name ? ` • ${doc.uploader_name}` : ''}
              {dateLabel ? ` • ${dateLabel}` : ''}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onOpen(doc)}
            disabled={isOpening || isDeleting}
            aria-label={`Ouvrir ${doc.name}`}
            title="Ouvrir / Télécharger"
            className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-xl bg-white dark:bg-[#172322] border border-sable/80 dark:border-[#304744] text-foret dark:text-[#EDF2F0] hover:bg-sable/40 dark:hover:bg-[#263A37] flex items-center justify-center transition-all cursor-pointer disabled:opacity-50"
          >
            {isOpening ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ExternalLink className="w-4 h-4" />
            )}
          </button>

          {canDelete && !isConfirming && (
            <button
              type="button"
              onClick={() => onRequestDelete(doc.id)}
              disabled={isDeleting || isOpening}
              aria-label={`Supprimer ${doc.name}`}
              title="Supprimer ce document"
              className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-700/60 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/70 flex items-center justify-center transition-all cursor-pointer disabled:opacity-50"
            >
              {isDeleting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
            </button>
          )}
        </div>
      </div>

      {canDelete && isConfirming && (
        <div className="pt-2 border-t border-sable/70 dark:border-[#304744] flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-rose-700 dark:text-rose-300">
            Supprimer ce document ?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancelDelete}
              className="min-h-[48px] px-3 py-2 rounded-xl bg-white dark:bg-[#172322] border border-sable dark:border-[#304744] text-foret dark:text-[#EDF2F0] font-bold cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={() => onConfirmDelete(doc)}
              className="min-h-[48px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
            >
              Confirmer
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
