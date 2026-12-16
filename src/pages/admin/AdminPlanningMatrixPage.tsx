import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Copy,
  Plus,
  X,
} from 'lucide-react';
import { applyBatchAffectations, toggleWorkerAffectation } from '../../lib/chantiersService';
import { computePeriodDiff, expandDateRange } from '../../lib/affectationsUtils';
import {
  formatISODate,
  getISOWeekNumber,
  getTodayDateString,
  getWeekMonday,
  parseMiddayUTC,
} from '../../lib/dates';
import type { Affectation, Chantier, Profile } from '../../types/database';

interface AdminPlanningMatrixPageProps {
  profiles: Profile[];
  chantiers: Chantier[];
  affectations: Affectation[];
  onRefresh: () => Promise<void>;
}

type MatrixAxis = 'team' | 'chantiers';

export function AdminPlanningMatrixPage({
  profiles,
  chantiers,
  affectations,
  onRefresh,
}: AdminPlanningMatrixPageProps) {
  const [axis, setAxis] = useState<MatrixAxis>('team');
  const [weekOffset, setWeekOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [cellError, setCellError] = useState<string | null>(null);
  const [cellEditor, setCellEditor] = useState<{
    dateStr: string;
    profileId?: string;
    chantierId?: string;
  } | null>(null);

  const activeProfiles = useMemo(
    () => profiles.filter((p) => p.is_active !== false),
    [profiles]
  );

  const visibleChantiers = useMemo(
    () => chantiers.filter((c) => c.statut !== 'termine'),
    [chantiers]
  );

  const activeProfileIds = useMemo(
    () => new Set(activeProfiles.map((p) => p.id)),
    [activeProfiles]
  );
  const visibleChantierIds = useMemo(
    () => new Set(visibleChantiers.map((c) => c.id)),
    [visibleChantiers]
  );

  const weekDays = useMemo(() => {
    const today = getTodayDateString(0);
    const monday = getWeekMonday(parseMiddayUTC(today));
    monday.setUTCDate(monday.getUTCDate() + weekOffset * 7);

    const days: Array<{ dateStr: string; label: string; isToday: boolean }> = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setUTCDate(monday.getUTCDate() + i);
      const dateStr = formatISODate(d);
      const dayName = new Intl.DateTimeFormat('fr-FR', {
        weekday: 'short',
        timeZone: 'UTC',
      })
        .format(d)
        .replace('.', '');
      days.push({
        dateStr,
        label: `${dayName.charAt(0).toUpperCase() + dayName.slice(1)} ${String(
          d.getUTCDate()
        ).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`,
        isToday: dateStr === today,
      });
    }
    return {
      weekNumber: getISOWeekNumber(monday),
      days,
      mondayStr: days[0].dateStr,
      fridayStr: days[4].dateStr,
    };
  }, [weekOffset]);

  const chantierMap = useMemo(() => new Map(chantiers.map((c) => [c.id, c])), [chantiers]);
  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  const handleToggleCellAssignment = async (
    chantierId: string,
    profileId: string,
    dateStr: string
  ) => {
    setBusy(true);
    setCellError(null);
    const existingAff = affectations.find(
      (a) =>
        a.chantier_id === chantierId &&
        a.profile_id === profileId &&
        a.date_intervention === dateStr
    );
    const res = await toggleWorkerAffectation({
      chantierId,
      profileId,
      dateIntervention: dateStr,
      existingAff,
    });
    setBusy(false);
    if (!res.ok) {
      setCellError(res.error || 'Erreur lors de la modification.');
      setFeedback({ text: res.error || 'Erreur', type: 'error' });
      return;
    }
    setFeedback({
      text: res.data?.action === 'removed' ? 'Affectation retirée.' : 'Affectation ajoutée.',
      type: 'success',
    });
    await onRefresh();
  };

  const handleAssignMonFri = async (chantierId: string, profileId: string) => {
    setBusy(true);
    setCellError(null);
    const { dates } = expandDateRange(weekDays.mondayStr, weekDays.fridayStr, [1, 2, 3, 4, 5]);
    const diff = computePeriodDiff({
      chantierId,
      dates,
      selectedWorkerIds: [profileId],
      mode: 'add',
      existingAffectations: affectations,
    });
    const res = await applyBatchAffectations(diff);
    setBusy(false);
    if (!res.ok) {
      setCellError(res.error || 'Erreur lors de l’affectation.');
      setFeedback({ text: res.error || 'Erreur', type: 'error' });
      return;
    }
    setFeedback({
      text: `${res.data?.addedCount ?? 0} affectation(s) ajoutée(s) sur Lun–Ven.`,
      type: 'success',
    });
    await onRefresh();
  };

  const handleCopyPreviousWeek = async () => {
    setBusy(true);
    const prevMonday = parseMiddayUTC(weekDays.mondayStr);
    prevMonday.setUTCDate(prevMonday.getUTCDate() - 7);
    const toAdd: Array<{ chantier_id: string; profile_id: string; date_intervention: string }> = [];
    const existingSet = new Set(
      affectations.map((a) => `${a.chantier_id}::${a.profile_id}::${a.date_intervention}`)
    );

    for (let i = 0; i < 7; i++) {
      const prevDay = new Date(prevMonday);
      prevDay.setUTCDate(prevMonday.getUTCDate() + i);
      const prevStr = formatISODate(prevDay);
      const targetStr = weekDays.days[i].dateStr;

      for (const aff of affectations) {
        if (aff.date_intervention !== prevStr) continue;
        if (!activeProfileIds.has(aff.profile_id) || !visibleChantierIds.has(aff.chantier_id)) {
          continue;
        }
        const key = `${aff.chantier_id}::${aff.profile_id}::${targetStr}`;
        if (!existingSet.has(key)) {
          toAdd.push({
            chantier_id: aff.chantier_id,
            profile_id: aff.profile_id,
            date_intervention: targetStr,
          });
          existingSet.add(key);
        }
      }
    }

    const res = await applyBatchAffectations({ toAdd, toRemoveIds: [] });
    setBusy(false);
    setFeedback({
      text: res.ok
        ? `${res.data?.addedCount ?? 0} affectation(s) copiée(s) depuis la semaine précédente.`
        : res.error || 'Erreur',
      type: res.ok ? 'success' : 'error',
    });
    if (res.ok) await onRefresh();
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`p-3 rounded-2xl border text-xs font-bold ${
            feedback.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-200 dark:border-rose-700/60 text-rose-800 dark:text-rose-200'
              : 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-200 dark:border-emerald-700/60 text-emerald-900 dark:text-emerald-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Barre de contrôle */}
      <div className="bg-white dark:bg-[#172322] rounded-3xl p-4 border border-sable/80 dark:border-[#2A3F3C] shadow-soft flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setWeekOffset((w) => w - 1)}
            className="w-9 h-9 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="px-3 py-1.5 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] text-xs font-extrabold flex items-center gap-2">
            <CalendarRange className="w-4 h-4 text-terracotta dark:text-[#E38D69]" />
            <span>
              Semaine {weekDays.weekNumber} ({weekDays.days[0].label} &ndash; {weekDays.days[6].label})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setWeekOffset((w) => w + 1)}
            className="w-9 h-9 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          {weekOffset !== 0 && (
            <button
              type="button"
              onClick={() => setWeekOffset(0)}
              className="px-3 py-2 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] text-xs font-bold cursor-pointer"
            >
              Aujourd'hui
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="bg-sable/60 dark:bg-[#1E2E2C] p-1 rounded-xl border border-sable/70 dark:border-[#304744] flex text-xs font-bold">
            <button
              type="button"
              onClick={() => setAxis('team')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                axis === 'team'
                  ? 'bg-white text-foret shadow-2xs dark:bg-[#2A423F] dark:text-[#EDF2F0]'
                  : 'text-foret/70 dark:text-[#B8C7C2]'
              }`}
            >
              Équipe &times; Jours
            </button>
            <button
              type="button"
              onClick={() => setAxis('chantiers')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                axis === 'chantiers'
                  ? 'bg-white text-foret shadow-2xs dark:bg-[#2A423F] dark:text-[#EDF2F0]'
                  : 'text-foret/70 dark:text-[#B8C7C2]'
              }`}
            >
              Chantiers &times; Jours
            </button>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCopyPreviousWeek()}
            className="px-3.5 py-2 rounded-xl bg-foret hover:bg-foret/90 dark:bg-[#235852] dark:hover:bg-[#2B6962] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copier sem. précédente</span>
          </button>
        </div>
      </div>

      {/* Grille matricielle */}
      <div className="bg-white dark:bg-[#172322] rounded-3xl border border-sable/80 dark:border-[#2A3F3C] shadow-soft overflow-x-auto">
        <table className="w-full border-collapse text-xs min-w-[960px]">
          <thead>
            <tr className="bg-craie dark:bg-[#1E2E2C] border-b border-sable dark:border-[#2A3F3C]">
              <th className="p-3.5 text-left font-extrabold w-52">
                {axis === 'team' ? 'Salarié' : 'Chantier'}
              </th>
              {weekDays.days.map((day) => (
                <th
                  key={day.dateStr}
                  className={`p-3 text-center font-extrabold border-l border-sable/60 dark:border-[#2A3F3C] ${
                    day.isToday ? 'bg-terracotta/10 text-terracotta dark:text-[#E38D69]' : ''
                  }`}
                >
                  {day.label}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {axis === 'team'
              ? activeProfiles.map((prof) => (
                  <tr
                    key={prof.id}
                    className="border-b border-sable/50 dark:border-[#2A3F3C]/50"
                  >
                    <td className="p-3.5 font-bold align-top">
                      {prof.prenom} {prof.nom}
                    </td>
                    {weekDays.days.map((day) => {
                      const dayAffs = affectations.filter(
                        (a) => a.profile_id === prof.id && a.date_intervention === day.dateStr
                      );
                      const hasConflict = dayAffs.length > 1;
                      return (
                        <td
                          key={day.dateStr}
                          onClick={() => {
                            setCellError(null);
                            setCellEditor({ dateStr: day.dateStr, profileId: prof.id });
                          }}
                          className={`p-2 border-l border-sable/60 dark:border-[#2A3F3C] align-top cursor-pointer hover:bg-craie dark:hover:bg-[#1E2E2C] transition-colors ${
                            hasConflict ? 'bg-amber-50/70 dark:bg-amber-950/30' : ''
                          }`}
                        >
                          <div className="space-y-1 min-h-[42px]">
                            {dayAffs.map((a) => {
                              const ch = chantierMap.get(a.chantier_id);
                              return (
                                <div
                                  key={a.id}
                                  className="px-2 py-1 rounded-lg bg-foret/10 dark:bg-[#235852]/40 text-foret dark:text-[#EDF2F0] font-semibold text-[11px] truncate flex items-center gap-1"
                                >
                                  {hasConflict && (
                                    <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                                  )}
                                  <span className="truncate">{ch?.nom_client || 'Chantier'}</span>
                                </div>
                              );
                            })}
                            {dayAffs.length === 0 && (
                              <span className="text-[10px] text-sauge/70 flex items-center justify-center h-9 opacity-60">
                                <Plus className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))
              : visibleChantiers.map((ch) => (
                  <tr
                    key={ch.id}
                    className="border-b border-sable/50 dark:border-[#2A3F3C]/50"
                  >
                    <td className="p-3.5 font-bold align-top max-w-[210px]">
                      <span className="block truncate">{ch.nom_client}</span>
                    </td>
                    {weekDays.days.map((day) => {
                      const dayAffs = affectations.filter(
                        (a) => a.chantier_id === ch.id && a.date_intervention === day.dateStr
                      );
                      const hasAnyConflict = dayAffs.some((a) =>
                        affectations.some(
                          (other) =>
                            other.profile_id === a.profile_id &&
                            other.date_intervention === day.dateStr &&
                            other.chantier_id !== ch.id
                        )
                      );
                      return (
                        <td
                          key={day.dateStr}
                          onClick={() => {
                            setCellError(null);
                            setCellEditor({ dateStr: day.dateStr, chantierId: ch.id });
                          }}
                          className={`p-2 border-l border-sable/60 dark:border-[#2A3F3C] align-top cursor-pointer hover:bg-craie dark:hover:bg-[#1E2E2C] transition-colors ${
                            hasAnyConflict ? 'bg-amber-50/70 dark:bg-amber-950/30' : ''
                          }`}
                        >
                          <div className="flex flex-wrap gap-1 min-h-[42px]">
                            {dayAffs.map((a) => {
                              const prof = profileMap.get(a.profile_id);
                              const workerConflict = affectations.some(
                                (other) =>
                                  other.profile_id === a.profile_id &&
                                  other.date_intervention === day.dateStr &&
                                  other.chantier_id !== ch.id
                              );
                              return (
                                <span
                                  key={a.id}
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                                    workerConflict
                                      ? 'bg-amber-200/80 text-amber-950 dark:bg-amber-900/60 dark:text-amber-200'
                                      : 'bg-sable/70 dark:bg-[#1E2E2C]'
                                  }`}
                                >
                                  {workerConflict && <AlertTriangle className="w-2.5 h-2.5 shrink-0" />}
                                  {prof ? `${prof.prenom} ${prof.nom.charAt(0)}.` : 'Équipier'}
                                </span>
                              );
                            })}
                            {dayAffs.length === 0 && (
                              <span className="w-full text-[10px] text-sauge/70 flex items-center justify-center h-9 opacity-60">
                                <Plus className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {/* Popover / Modale d'édition rapide d'une cellule */}
      {cellEditor && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-[#172322] w-full max-w-md rounded-3xl p-5 shadow-2xl border border-sable dark:border-[#2A3F3C] space-y-4">
            <div className="flex items-center justify-between border-b border-sable dark:border-[#2A3F3C] pb-3">
              <div>
                <h3 className="text-sm font-extrabold">
                  Affectations du {cellEditor.dateStr}
                </h3>
                <p className="text-[11px] text-sauge dark:text-[#9BB89B]">
                  {cellEditor.profileId
                    ? `${profileMap.get(cellEditor.profileId)?.prenom || ''} ${
                        profileMap.get(cellEditor.profileId)?.nom || ''
                      }`
                    : chantierMap.get(cellEditor.chantierId || '')?.nom_client}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCellEditor(null)}
                className="w-9 h-9 rounded-xl hover:bg-craie dark:hover:bg-[#263A37] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {cellError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-700/60 text-xs text-rose-800 dark:text-rose-200 font-bold">
                {cellError}
              </div>
            )}

            <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
              {cellEditor.profileId
                ? visibleChantiers.map((ch) => {
                    const checked = affectations.some(
                      (a) =>
                        a.chantier_id === ch.id &&
                        a.profile_id === cellEditor.profileId &&
                        a.date_intervention === cellEditor.dateStr
                    );
                    return (
                      <div
                        key={ch.id}
                        className="p-2.5 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable/70 dark:border-[#304744] flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleToggleCellAssignment(
                              ch.id,
                              cellEditor.profileId!,
                              cellEditor.dateStr
                            )
                          }
                          className="flex-1 text-left font-bold cursor-pointer flex items-center gap-2"
                        >
                          <input type="checkbox" readOnly checked={checked} />
                          <span className="truncate">{ch.nom_client}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleAssignMonFri(ch.id, cellEditor.profileId!)}
                          className="px-2 py-1 rounded-lg bg-foret/10 dark:bg-[#235852]/50 text-[10px] font-bold cursor-pointer shrink-0"
                        >
                          + Lun–Ven
                        </button>
                      </div>
                    );
                  })
                : activeProfiles.map((prof) => {
                    const checked = affectations.some(
                      (a) =>
                        a.chantier_id === cellEditor.chantierId &&
                        a.profile_id === prof.id &&
                        a.date_intervention === cellEditor.dateStr
                    );
                    const otherChantierAff = affectations.find(
                      (a) =>
                        a.chantier_id !== cellEditor.chantierId &&
                        a.profile_id === prof.id &&
                        a.date_intervention === cellEditor.dateStr
                    );
                    const otherChantier = otherChantierAff
                      ? chantierMap.get(otherChantierAff.chantier_id)
                      : undefined;
                    return (
                      <div
                        key={prof.id}
                        className="p-2.5 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable/70 dark:border-[#304744] flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleToggleCellAssignment(
                              cellEditor.chantierId!,
                              prof.id,
                              cellEditor.dateStr
                            )
                          }
                          className="flex-1 text-left font-bold cursor-pointer flex items-center gap-2 min-w-0"
                        >
                          <input type="checkbox" readOnly checked={checked} />
                          <span className="truncate">
                            {prof.prenom} {prof.nom}
                          </span>
                          {otherChantier && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300 shrink-0">
                              Déjà sur {otherChantier.nom_client.slice(0, 18)}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleAssignMonFri(cellEditor.chantierId!, prof.id)
                          }
                          className="px-2 py-1 rounded-lg bg-foret/10 dark:bg-[#235852]/50 text-[10px] font-bold cursor-pointer shrink-0"
                        >
                          + Lun–Ven
                        </button>
                      </div>
                    );
                  })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
