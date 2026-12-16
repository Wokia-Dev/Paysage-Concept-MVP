import React, { useMemo, useState } from 'react';
import { Clock, Trash2, X } from 'lucide-react';
import type { Chantier, PointageLocal, Profile } from '../../types/database';
import { getTodayDateString } from '../../lib/dates';
import {
  calculateAutoOvertime,
  calculateDurationFromRange,
  DEFAULT_PAUSE,
  formatHours,
  normalizeTimeString,
  validateDailyHours,
  validateTimeRange,
} from '../../lib/hours';
import type { AdminPointageInput } from '../../lib/adminUsersService';

interface AdminPointageModalProps {
  profiles: Profile[];
  chantiers: Chantier[];
  initialPointage?: PointageLocal | null;
  initialProfileId?: string;
  initialDate?: string;
  initialChantierId?: string | null;
  onSave: (input: AdminPointageInput) => Promise<{ ok: boolean; error?: string }>;
  onDelete?: (pointageId: string) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

export const AdminPointageModal: React.FC<AdminPointageModalProps> = ({
  profiles,
  chantiers,
  initialPointage,
  initialProfileId,
  initialDate,
  initialChantierId,
  onSave,
  onDelete,
  onClose,
}) => {
  const [profileId, setProfileId] = useState(
    initialPointage?.profile_id || initialProfileId || profiles[0]?.id || ''
  );
  const [date, setDate] = useState(
    initialPointage?.date || initialDate || getTodayDateString(0)
  );
  const [chantierId, setChantierId] = useState<string>(
    initialPointage?.chantier_id ?? initialChantierId ?? ''
  );
  const [heureDebut, setHeureDebut] = useState(
    normalizeTimeString(initialPointage?.heure_debut) || '08:00'
  );
  const [heureFin, setHeureFin] = useState(
    normalizeTimeString(initialPointage?.heure_fin) || '15:30'
  );
  const [pauseInput, setPauseInput] = useState<string>(
    String(initialPointage ? Number(initialPointage.temps_pause) || 0 : DEFAULT_PAUSE)
  );
  const [supInput, setSupInput] = useState<string>(
    String(initialPointage ? Number(initialPointage.heures_sup) || 0 : 0)
  );
  const [supManuallyEdited, setSupManuallyEdited] = useState(Boolean(initialPointage));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tempsPause = Math.max(0, Number(pauseInput) || 0);
  const heuresSup = Math.max(0, Number(supInput) || 0);

  const heuresTotales = useMemo(
    () => calculateDurationFromRange(heureDebut, heureFin, tempsPause),
    [heureDebut, heureFin, tempsPause]
  );

  const getDailyTargetForProfile = (pid: string) => {
    const prof = profiles.find((p) => p.id === pid);
    return prof?.heures_contrat_hebdo
      ? Math.round((prof.heures_contrat_hebdo / 5) * 100) / 100
      : 7;
  };

  const handleTimeOrPauseChange = (
    nextDeb: string,
    nextFin: string,
    nextPauseRaw: string,
    pid = profileId
  ) => {
    setHeureDebut(nextDeb);
    setHeureFin(nextFin);
    setPauseInput(nextPauseRaw);
    if (!supManuallyEdited) {
      const nextPauseNum = Math.max(0, Number(nextPauseRaw) || 0);
      const net = calculateDurationFromRange(nextDeb, nextFin, nextPauseNum);
      setSupInput(String(calculateAutoOvertime(net, getDailyTargetForProfile(pid))));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!profileId || !date) {
      setError('Salarié et date obligatoires.');
      return;
    }

    const rangeCheck = validateTimeRange(heureDebut, heureFin, tempsPause);
    if (!rangeCheck.valid) {
      setError(rangeCheck.error || 'Plage horaire invalide');
      return;
    }

    const dailyCheck = validateDailyHours(heuresTotales, tempsPause, heuresSup);
    if (!dailyCheck.valid) {
      setError(dailyCheck.error || 'Valeurs horaires invalides');
      return;
    }

    setSaving(true);
    const res = await onSave({
      profile_id: profileId,
      chantier_id: chantierId || null,
      date,
      heure_debut: heureDebut,
      heure_fin: heureFin,
      heures_totales: heuresTotales,
      temps_pause: tempsPause,
      heures_sup: heuresSup,
    });
    setSaving(false);

    if (!res.ok) {
      setError(res.error || 'Erreur lors de la sauvegarde.');
      return;
    }
    onClose();
  };

  const handleDelete = async () => {
    if (!initialPointage || !onDelete) return;
    setSaving(true);
    const res = await onDelete(initialPointage.id);
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Erreur lors de la suppression.');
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
        <div className="flex items-center justify-between border-b border-sable/80 dark:border-[#2A3F3C] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-foret dark:bg-[#235852] text-sable flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-foret dark:text-[#EDF2F0]">
                {initialPointage ? 'Corriger le pointage' : 'Saisir un pointage (PC)'}
              </h2>
              <p className="text-[11px] text-sauge dark:text-[#9BB89B]">
                Mise à jour immédiate dans la base et les rapports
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
              <label className="block font-bold mb-1 text-foret dark:text-[#EDF2F0]">Salarié *</label>
              <select
                value={profileId}
                disabled={Boolean(initialPointage)}
                onChange={(e) => {
                  const nextPid = e.target.value;
                  setProfileId(nextPid);
                  if (!supManuallyEdited) {
                    const net = calculateDurationFromRange(heureDebut, heureFin, tempsPause);
                    setSupInput(
                      String(calculateAutoOvertime(net, getDailyTargetForProfile(nextPid)))
                    );
                  }
                }}
                className="w-full h-11 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-semibold disabled:opacity-60"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.prenom} {p.nom} {p.is_active === false ? '(Archivé)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold mb-1 text-foret dark:text-[#EDF2F0]">Date *</label>
              <input
                type="date"
                value={date}
                disabled={Boolean(initialPointage)}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-semibold disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold mb-1 text-foret dark:text-[#EDF2F0]">Chantier</label>
            <select
              value={chantierId}
              onChange={(e) => setChantierId(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-semibold"
            >
              <option value="">Sans chantier rattaché</option>
              {chantiers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom_client}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold mb-1 text-foret dark:text-[#EDF2F0]">
                Heure d'arrivée
              </label>
              <input
                type="time"
                value={heureDebut}
                onChange={(e) => handleTimeOrPauseChange(e.target.value, heureFin, pauseInput)}
                className="w-full h-11 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-bold"
              />
            </div>
            <div>
              <label className="block font-bold mb-1 text-foret dark:text-[#EDF2F0]">
                Heure de départ
              </label>
              <input
                type="time"
                value={heureFin}
                onChange={(e) => handleTimeOrPauseChange(heureDebut, e.target.value, pauseInput)}
                className="w-full h-11 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold mb-1 text-foret dark:text-[#EDF2F0]">
                Temps de pause (h décimales)
              </label>
              <input
                type="number"
                step="0.25"
                min="0"
                max="12"
                value={pauseInput}
                onChange={(e) => handleTimeOrPauseChange(heureDebut, heureFin, e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-bold"
              />
            </div>
            <div>
              <label className="block font-bold mb-1 text-foret dark:text-[#EDF2F0]">
                Dont heures sup déclarées (h)
              </label>
              <input
                type="number"
                step="0.25"
                min="0"
                max={heuresTotales}
                value={supInput}
                onChange={(e) => {
                  setSupManuallyEdited(true);
                  setSupInput(e.target.value);
                }}
                className="w-full h-11 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-bold"
              />
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-craie dark:bg-[#1E2E2C] border border-sable/80 dark:border-[#304744] flex items-center justify-between">
            <span className="font-bold text-foret/80 dark:text-[#B8C7C2]">
              Total net calculé :
            </span>
            <span className="text-base font-extrabold text-foret dark:text-[#EDF2F0]">
              {formatHours(heuresTotales)} ({heuresTotales.toFixed(2)}h)
            </span>
          </div>

          <div className="pt-2 flex items-center justify-between gap-2">
            {initialPointage && onDelete ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDelete()}
                className="px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 dark:bg-rose-950/60 dark:hover:bg-rose-950/80 dark:text-rose-200 dark:border-rose-700/60 font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Supprimer</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-craie hover:bg-sable/60 dark:bg-[#1E2E2C] dark:hover:bg-[#263A37] font-bold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-foret hover:bg-foret/90 dark:bg-[#235852] dark:hover:bg-[#2B6962] text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
