import React, { useRef, useState } from 'react';
import { AlertCircle, FileUp, Loader2, Upload, X } from 'lucide-react';
import {
  ACCEPT_CHANTIER_DOCUMENT_EXTENSIONS,
  formatFileSize,
  getDefaultDocumentDisplayName,
  getDocumentCategoryInfo,
  MAX_CHANTIER_DOCUMENT_NAME_LENGTH,
  validateChantierDocumentFile,
} from '../../lib/chantierDocumentsUtils';

interface ChantierDocumentUploadModalProps {
  uploading: boolean;
  onClose: () => void;
  onSubmit: (file: File, customName: string) => Promise<{ ok: boolean; error?: string }>;
}

export const ChantierDocumentUploadModal: React.FC<ChantierDocumentUploadModalProps> = ({
  uploading,
  onClose,
  onSubmit,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [customName, setCustomName] = useState('');
  const [hasManualName, setHasManualName] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    setErrorMessage(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const nextName =
      !hasManualName || !customName.trim()
        ? getDefaultDocumentDisplayName(file.name)
        : customName;

    setSelectedFile(file);
    if (!hasManualName || !customName.trim()) {
      setCustomName(nextName);
    }

    const check = validateChantierDocumentFile(file, nextName || 'document');
    if (!check.ok) {
      setErrorMessage(check.error);
    }
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextValue = e.target.value;
    setHasManualName(true);
    setCustomName(nextValue);
    if (selectedFile) {
      const check = validateChantierDocumentFile(selectedFile, nextValue || 'document');
      setErrorMessage(check.ok ? null : check.error);
    } else if (errorMessage) {
      setErrorMessage(null);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading) return;

    const validation = validateChantierDocumentFile(selectedFile, customName);
    if (!validation.ok) {
      setErrorMessage(validation.error);
      return;
    }

    if (!selectedFile) return;

    const res = await onSubmit(selectedFile, validation.cleanName);
    if (res.ok) {
      onClose();
    } else {
      setErrorMessage(res.error || "Erreur lors de l'envoi du document.");
    }
  };

  const selectedInfo = selectedFile
    ? getDocumentCategoryInfo(selectedFile.type, selectedFile.name)
    : null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-[#172322] w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[90vh] overflow-y-auto space-y-4 shadow-2xl border-t sm:border border-transparent dark:border-[#2A3F3C] animate-in slide-in-from-bottom duration-300">
        <div className="flex items-center justify-between border-b border-sable dark:border-[#2A3F3C] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-terracotta text-white flex items-center justify-center shadow-xs">
              <FileUp className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-foret dark:text-[#EDF2F0]">
                Ajouter un document
              </h2>
              <p className="text-[11px] text-foret/60 dark:text-[#B8C7C2]">
                Partagé avec toute l&apos;équipe sur ce chantier
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={uploading}
            aria-label="Fermer la fenêtre"
            className="min-w-[48px] min-h-[48px] w-12 h-12 flex items-center justify-center hover:bg-craie dark:hover:bg-[#263A37] rounded-2xl text-foret/60 hover:text-foret dark:text-[#B8C7C2] dark:hover:text-[#EDF2F0] cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block font-bold text-foret dark:text-[#EDF2F0] mb-1.5">
              Fichier à envoyer *
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPT_CHANTIER_DOCUMENT_EXTENSIONS}
              onChange={handleFileChange}
              disabled={uploading}
              className="sr-only"
              aria-label="Sélectionner un fichier"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="w-full min-h-[56px] p-3.5 rounded-2xl border-2 border-dashed border-sable dark:border-[#304744] bg-craie dark:bg-[#1E2E2C] hover:border-sauge dark:hover:border-[#4A6B66] transition-all flex items-center justify-between gap-3 text-left cursor-pointer disabled:opacity-60"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-foret/10 dark:bg-[#263A37] text-foret dark:text-[#9BB89B] flex items-center justify-center shrink-0">
                  <Upload className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-foret dark:text-[#EDF2F0] truncate">
                    {selectedFile ? selectedFile.name : 'Choisir un fichier (max 20 Mo)'}
                  </p>
                  <p className="text-[11px] text-foret/60 dark:text-[#B8C7C2]">
                    {selectedFile && selectedInfo
                      ? `${selectedInfo.badge} • ${formatFileSize(selectedFile.size)}`
                      : 'PDF, Word, Excel, CSV, TXT, JPEG, PNG, WebP, HEIC'}
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-white dark:bg-[#172322] border border-sable dark:border-[#304744] text-foret dark:text-[#EDF2F0] shrink-0">
                {selectedFile ? 'Changer' : 'Parcourir'}
              </span>
            </button>
          </div>

          <div>
            <label
              htmlFor="chantier-document-name"
              className="block font-bold text-foret dark:text-[#EDF2F0] mb-1.5"
            >
              Nom du document *
            </label>
            <input
              id="chantier-document-name"
              type="text"
              required
              maxLength={MAX_CHANTIER_DOCUMENT_NAME_LENGTH}
              placeholder="ex: Plan d'implantation terrasse, Devis validé..."
              value={customName}
              onChange={handleNameChange}
              disabled={uploading}
              className="w-full min-h-[48px] bg-craie dark:bg-[#1E2E2C] px-3.5 py-2.5 rounded-2xl border border-sable dark:border-[#304744] text-foret dark:text-[#EDF2F0] dark:placeholder:text-[#8FA5A0] focus:outline-none focus:ring-2 focus:ring-foret/20 dark:focus:ring-sauge/40 disabled:opacity-60"
            />
            <p className="text-[11px] text-foret/55 dark:text-[#B8C7C2] mt-1">
              Ce nom sera affiché à toute l&apos;équipe dans la fiche chantier.
            </p>
          </div>

          {errorMessage && (
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-950/75 dark:border-rose-700/60 dark:text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span className="font-semibold">{errorMessage}</span>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={uploading}
              className="min-h-[48px] px-5 py-3 rounded-2xl bg-craie hover:bg-sable/50 text-foret font-bold transition-all cursor-pointer dark:bg-[#1E2E2C] dark:hover:bg-[#263A37] dark:text-[#EDF2F0] dark:border dark:border-[#304744] disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={uploading || !selectedFile || !customName.trim()}
              className="min-h-[48px] px-6 py-3 rounded-2xl bg-foret hover:bg-foret/90 dark:bg-[#235852] dark:hover:bg-[#2B6962] text-white font-bold transition-all cursor-pointer shadow-md shadow-foret/25 dark:shadow-none flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Envoi en cours...</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  <span>Envoyer le document</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
