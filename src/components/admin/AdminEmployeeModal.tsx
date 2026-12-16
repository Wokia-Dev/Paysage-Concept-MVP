import React, { useState } from 'react';
import { KeyRound, RefreshCw, UserPlus, UserCog, X } from 'lucide-react';
import type { Profile, UserRole } from '../../types/database';
import { generateTemporaryPassword } from '../../lib/adminUtils';
import type {
  AccountCreationMode,
  CreateEmployeeInput,
  UpdateEmployeeInput,
} from '../../lib/adminUsersService';

interface AdminEmployeeModalProps {
  mode: 'create' | 'edit';
  initialProfile?: Profile | null;
  onCreate: (input: CreateEmployeeInput) => Promise<{ ok: boolean; error?: string }>;
  onUpdate: (
    profileId: string,
    input: UpdateEmployeeInput
  ) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

export const AdminEmployeeModal: React.FC<AdminEmployeeModalProps> = ({
  mode,
  initialProfile,
  onCreate,
  onUpdate,
  onClose,
}) => {
  const isCreate = mode === 'create';

  const [prenom, setPrenom] = useState(initialProfile?.prenom || '');
  const [nom, setNom] = useState(initialProfile?.nom || '');
  const [email, setEmail] = useState(initialProfile?.email || '');
  const [telephone, setTelephone] = useState(initialProfile?.telephone || '');
  const [role, setRole] = useState<UserRole>(initialProfile?.role || 'ouvrier');
  const [contractHoursInput, setContractHoursInput] = useState<string>(
    String(initialProfile?.heures_contrat_hebdo ?? 35)
  );
  const [creationMode, setCreationMode] = useState<AccountCreationMode>('temp_password');
  const [password, setPassword] = useState(() => generateTemporaryPassword(12));
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);

    const parsedContract = Number(contractHoursInput);
    if (!Number.isFinite(parsedContract) || parsedContract < 1 || parsedContract > 60) {
      setSaving(false);
      setError('Le contrat hebdomadaire doit être compris entre 1h et 60h.');
      return;
    }

    if (isCreate) {
      const res = await onCreate({
        email,
        nom,
        prenom,
        telephone,
        role,
        heures_contrat_hebdo: parsedContract,
        creationMode,
        password: creationMode === 'temp_password' ? password : '',
      });
      setSaving(false);
      if (!res.ok) {
        setError(res.error || 'Impossible de créer le compte.');
        return;
      }
      onClose();
      return;
    }

    if (!initialProfile) {
      setSaving(false);
      return;
    }

    const res = await onUpdate(initialProfile.id, {
      nom,
      prenom,
      telephone,
      role,
      heures_contrat_hebdo: parsedContract,
      newPassword: newPassword.trim() || undefined,
    });
    setSaving(false);

    if (!res.ok) {
      setError(res.error || 'Impossible de mettre à jour le salarié.');
      return;
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/60 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-[#172322] w-full max-w-lg rounded-3xl p-6 shadow-2xl border border-sable dark:border-[#2A3F3C] space-y-4">
        <div className="flex items-center justify-between border-b border-sable dark:border-[#2A3F3C] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-foret dark:bg-[#235852] text-sable flex items-center justify-center">
              {isCreate ? <UserPlus className="w-5 h-5" /> : <UserCog className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-base font-extrabold text-foret dark:text-[#EDF2F0]">
                {isCreate ? 'Créer un compte salarié' : 'Modifier le salarié'}
              </h2>
              <p className="text-[11px] text-sauge dark:text-[#9BB89B]">
                {isCreate
                  ? 'Le salarié se connectera avec cet accès sur mobile et PC'
                  : initialProfile?.email}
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

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-700/60 text-xs text-rose-800 dark:text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold mb-1">Prénom *</label>
              <input
                type="text"
                required
                value={prenom}
                onChange={(e) => setPrenom(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744]"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Nom *</label>
              <input
                type="text"
                required
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744]"
              />
            </div>
          </div>

          {isCreate && (
            <div>
              <label className="block font-bold mb-1">Adresse e-mail professionnelle *</label>
              <input
                type="email"
                required
                placeholder="prenom.nom@paysageconcept.fr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744]"
              />
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-bold mb-1">Téléphone</label>
              <input
                type="tel"
                placeholder="06 12 34 56 78"
                value={telephone}
                onChange={(e) => setTelephone(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744]"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Rôle *</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full h-11 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-bold"
              >
                <option value="ouvrier">Ouvrier paysagiste</option>
                <option value="apprenti">Apprenti</option>
                <option value="stagiaire">Stagiaire</option>
                <option value="chef_equipe">Chef d'équipe</option>
                <option value="admin">Administrateur</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Contrat hebdo (h)</label>
              <input
                type="number"
                min="1"
                max="60"
                step="0.5"
                value={contractHoursInput}
                onChange={(e) => setContractHoursInput(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-bold"
              />
            </div>
          </div>

          {isCreate ? (
            <div className="p-3.5 rounded-2xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] space-y-2.5">
              <span className="font-bold block">Mode d'activation du compte</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCreationMode('temp_password')}
                  className={`py-2 px-3 rounded-xl font-bold border cursor-pointer ${
                    creationMode === 'temp_password'
                      ? 'bg-foret text-white border-foret dark:bg-[#235852]'
                      : 'bg-white dark:bg-[#172322] border-sable dark:border-[#304744]'
                  }`}
                >
                  Mot de passe temporaire
                </button>
                <button
                  type="button"
                  onClick={() => setCreationMode('invite')}
                  className={`py-2 px-3 rounded-xl font-bold border cursor-pointer ${
                    creationMode === 'invite'
                      ? 'bg-foret text-white border-foret dark:bg-[#235852]'
                      : 'bg-white dark:bg-[#172322] border-sable dark:border-[#304744]'
                  }`}
                >
                  Lien d'invitation email
                </button>
              </div>

              {creationMode === 'temp_password' && (
                <div className="flex items-center gap-2 pt-1">
                  <div className="relative flex-1">
                    <KeyRound className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-sauge" />
                    <input
                      type="text"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full h-10 pl-8 pr-3 rounded-xl bg-white dark:bg-[#172322] border border-sable dark:border-[#304744] font-mono text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPassword(generateTemporaryPassword(12))}
                    className="h-10 px-3 rounded-xl bg-white dark:bg-[#172322] border border-sable dark:border-[#304744] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Générer</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div>
              <label className="block font-bold mb-1">
                Réinitialiser le mot de passe (optionnel, min 8 car.)
              </label>
              <input
                type="text"
                placeholder="Laisser vide pour conserver le mot de passe actuel"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744]"
              />
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-craie hover:bg-sable/50 dark:bg-[#1E2E2C] dark:hover:bg-[#263A37] font-bold cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-foret hover:bg-foret/90 dark:bg-[#235852] dark:hover:bg-[#2B6962] text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Enregistrement...' : isCreate ? 'Créer le compte' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
