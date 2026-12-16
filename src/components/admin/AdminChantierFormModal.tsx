import React from 'react';
import { Edit3, Plus, X } from 'lucide-react';
import type { ChantierStatut } from '../../types/database';
import type { ChantierFormInput } from '../../lib/chantiersService';

interface AdminChantierFormModalProps {
  mode: 'create' | 'edit';
  form: ChantierFormInput;
  saving?: boolean;
  error?: string | null;
  onChange: (next: ChantierFormInput) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const AdminChantierFormModal: React.FC<AdminChantierFormModalProps> = ({
  mode,
  form,
  saving = false,
  error = null,
  onChange,
  onClose,
  onSubmit,
}) => {
  const isCreate = mode === 'create';

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/60 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-[#172322] w-full max-w-2xl rounded-3xl p-6 max-h-[92vh] overflow-y-auto space-y-4 shadow-2xl border border-sable dark:border-[#2A3F3C]">
        <div className="flex items-center justify-between border-b border-sable dark:border-[#2A3F3C] pb-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
                isCreate
                  ? 'bg-terracotta text-white'
                  : 'bg-foret dark:bg-[#235852] text-sable'
              }`}
            >
              {isCreate ? <Plus className="w-5 h-5" /> : <Edit3 className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-base font-extrabold text-foret dark:text-[#EDF2F0]">
                {isCreate ? 'Nouveau chantier (Fiche complète PC)' : 'Modifier le chantier'}
              </h2>
              <p className="text-[11px] text-sauge dark:text-[#9BB89B]">
                Synchronisé avec l'application terrain et la messagerie chantier
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-10 h-10 rounded-xl hover:bg-craie dark:hover:bg-[#263A37] flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-3.5 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-700/60 text-xs text-rose-800 dark:text-rose-200 font-bold">
              {error}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold mb-1">Nom du client / Projet *</label>
              <input
                type="text"
                required
                placeholder="ex: Villa Laurent - Terrasse & Massifs"
                value={form.nom_client}
                onChange={(e) => onChange({ ...form, nom_client: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744]"
              />
            </div>

            <div>
              <label className="block font-bold mb-1">Statut</label>
              <select
                value={form.statut}
                onChange={(e) => onChange({ ...form, statut: e.target.value as ChantierStatut })}
                className="w-full h-11 px-3.5 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-bold"
              >
                <option value="en_cours">En cours</option>
                <option value="en_attente">En attente</option>
                <option value="termine">Terminé</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold mb-1">Adresse complète *</label>
            <input
              type="text"
              required
              placeholder="ex: 14 Chemin des Côtes, 69370 Saint-Didier-au-Mont-d'Or"
              value={form.adresse}
              onChange={(e) => onChange({ ...form, adresse: e.target.value })}
              className="w-full h-11 px-3.5 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold mb-1">Date de début</label>
              <input
                type="date"
                value={form.date_debut || ''}
                onChange={(e) => onChange({ ...form, date_debut: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-semibold"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Date de fin prévisionnelle</label>
              <input
                type="date"
                value={form.date_fin || ''}
                onChange={(e) => onChange({ ...form, date_fin: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold mb-1">Contact client sur place</label>
              <input
                type="text"
                placeholder="ex: M. Philippe Laurent"
                value={form.contact_client || ''}
                onChange={(e) => onChange({ ...form, contact_client: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744]"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Téléphone client</label>
              <input
                type="tel"
                placeholder="ex: 06 70 12 34 56"
                value={form.telephone_client || ''}
                onChange={(e) => onChange({ ...form, telephone_client: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744]"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold mb-1">Consignes de sécurité & accès</label>
            <input
              type="text"
              placeholder="ex: Code portail 4582B, port des EPI obligatoire, réseaux enterrés signalés"
              value={form.consignes_securite || ''}
              onChange={(e) => onChange({ ...form, consignes_securite: e.target.value })}
              className="w-full h-11 px-3.5 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744]"
            />
          </div>

          <div>
            <label className="block font-bold mb-1">Description des travaux</label>
            <textarea
              rows={3}
              placeholder="Détails des travaux, plantations, engins et fournitures..."
              value={form.description || ''}
              onChange={(e) => onChange({ ...form, description: e.target.value })}
              className="w-full p-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744]"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-craie hover:bg-sable/50 dark:bg-[#1E2E2C] dark:hover:bg-[#263A37] font-bold cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-foret hover:bg-foret/90 dark:bg-[#235852] dark:hover:bg-[#2B6962] text-white font-bold cursor-pointer shadow-sm disabled:opacity-50"
            >
              {saving ? 'Enregistrement...' : isCreate ? 'Créer le chantier' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
