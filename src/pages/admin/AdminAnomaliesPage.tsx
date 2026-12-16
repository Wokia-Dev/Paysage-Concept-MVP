import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Pencil, Zap } from 'lucide-react';
import {
  detectAdminAnomalies,
  type AdminAnomalyItem,
  type AnomalyType,
} from '../../lib/adminAnomalies';
import { downloadCsvFile, exportAnomaliesCsv } from '../../lib/adminCsv';
import { adminDeletePointage, adminSavePointage } from '../../lib/adminUsersService';
import { getTodayDateString } from '../../lib/dates';
import { AdminPointageModal } from '../../components/admin/AdminPointageModal';
import type { Affectation, Chantier, PointageLocal, Profile } from '../../types/database';

interface AdminAnomaliesPageProps {
  profiles: Profile[];
  chantiers: Chantier[];
  affectations: Affectation[];
  pointages: PointageLocal[];
  isDemo: boolean;
  onChangeDateRange?: (start: string, end: string) => void;
  onRefresh: () => Promise<void>;
}

export function AdminAnomaliesPage({
  profiles,
  chantiers,
  affectations,
  pointages,
  isDemo,
  onChangeDateRange,
  onRefresh,
}: AdminAnomaliesPageProps) {
  const todayStr = getTodayDateString(0);
  const [startDate, setStartDate] = useState(() => getTodayDateString(-30));
  const [endDate, setEndDate] = useState(() => todayStr);
  const [typeFilter, setTypeFilter] = useState<'all' | AnomalyType>('all');
  const [fixingId, setFixingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [modalTarget, setModalTarget] = useState<AdminAnomalyItem | null>(null);

  const handleRangeChange = (nextStart: string, nextEnd: string) => {
    setStartDate(nextStart);
    setEndDate(nextEnd);
    if (onChangeDateRange && nextStart && nextEnd && nextStart <= nextEnd) {
      onChangeDateRange(nextStart, nextEnd);
    }
  };

  const anomalies = useMemo(
    () =>
      detectAdminAnomalies({
        profiles,
        chantiers,
        affectations,
        pointages,
        startDate,
        endDate,
        todayStr,
      }),
    [affectations, chantiers, endDate, pointages, profiles, startDate, todayStr]
  );

  const visibleAnomalies = useMemo(
    () => (typeFilter === 'all' ? anomalies : anomalies.filter((a) => a.type === typeFilter)),
    [anomalies, typeFilter]
  );

  const handleQuickFix = async (item: AdminAnomalyItem) => {
    if (!item.canQuickFix) return;
    setFixingId(item.id);
    setFeedback(null);

    if (item.quickFixKind === 'create_default_pointage') {
      const res = await adminSavePointage(
        {
          profile_id: item.profile.id,
          chantier_id: item.suggestedChantierId ?? null,
          date: item.date,
          heure_debut: '08:00',
          heure_fin: '15:30',
          heures_totales: 7.0,
          temps_pause: 0.5,
          heures_sup: 0,
        },
        isDemo
      );
      setFixingId(null);
      setFeedback({
        text: res.ok
          ? `Pointage 7h00 créé pour ${item.profile.prenom} ${item.profile.nom} (${item.date}).`
          : res.error || 'Erreur lors de la correction.',
        type: res.ok ? 'success' : 'error',
      });
      if (res.ok) await onRefresh();
      return;
    }

    if (item.quickFixKind === 'align_chantier' && item.pointage) {
      const res = await adminSavePointage(
        {
          profile_id: item.pointage.profile_id,
          chantier_id: item.suggestedChantierId ?? null,
          date: item.pointage.date,
          heure_debut: item.pointage.heure_debut,
          heure_fin: item.pointage.heure_fin,
          heures_totales: Number(item.pointage.heures_totales) || 0,
          temps_pause: Number(item.pointage.temps_pause) || 0,
          heures_sup: Number(item.pointage.heures_sup) || 0,
        },
        isDemo
      );
      setFixingId(null);
      setFeedback({
        text: res.ok
          ? `Chantier aligné pour ${item.profile.prenom} ${item.profile.nom} (${item.date}).`
          : res.error || 'Erreur lors de la correction.',
        type: res.ok ? 'success' : 'error',
      });
      if (res.ok) await onRefresh();
    }
  };

  const countByType = useMemo(() => {
    const counts = {
      missing_pointage: 0,
      excessive_hours: 0,
      chantier_mismatch: 0,
      unassigned_pointage: 0,
    };
    for (const a of anomalies) {
      counts[a.type] += 1;
    }
    return counts;
  }, [anomalies]);

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-bold border ${
            feedback.type === 'error'
              ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/70 dark:text-rose-200 dark:border-rose-700/60'
              : 'bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700/60'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Filtres */}
      <div className="bg-white dark:bg-[#172322] rounded-3xl p-4 border border-sable/80 dark:border-[#2A3F3C] shadow-soft flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-2">
            <label className="font-bold text-sauge dark:text-[#9BB89B]">Du</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => handleRangeChange(e.target.value, endDate)}
              className="h-9 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-semibold"
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="font-bold text-sauge dark:text-[#9BB89B]">Au</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => handleRangeChange(startDate, e.target.value)}
              className="h-9 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-semibold"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: 'all', label: `Toutes (${anomalies.length})` },
                { key: 'missing_pointage', label: `Oublis (${countByType.missing_pointage})` },
                { key: 'excessive_hours', label: `> 10h (${countByType.excessive_hours})` },
                { key: 'chantier_mismatch', label: `Écarts chantier (${countByType.chantier_mismatch})` },
                { key: 'unassigned_pointage', label: `Hors planning (${countByType.unassigned_pointage})` },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTypeFilter(t.key)}
                className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer ${
                  typeFilter === t.key
                    ? 'bg-foret text-white border-foret dark:bg-[#235852]'
                    : 'bg-craie dark:bg-[#1E2E2C] border-sable dark:border-[#304744] text-foret/75 dark:text-[#B8C7C2]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            downloadCsvFile(
              `anomalies-${startDate}_${endDate}.csv`,
              exportAnomaliesCsv(visibleAnomalies)
            )
          }
          className="px-4 py-2 rounded-xl bg-craie hover:bg-sable/60 dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] text-xs font-bold flex items-center gap-2 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Liste */}
      {visibleAnomalies.length === 0 ? (
        <div className="bg-white dark:bg-[#172322] rounded-3xl p-12 border border-sable/80 dark:border-[#2A3F3C] text-center space-y-2 shadow-soft">
          <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-600 dark:text-emerald-400" />
          <p className="text-sm font-extrabold">Aucune anomalie détectée sur cette période</p>
          <p className="text-xs text-sauge dark:text-[#9BB89B]">
            Tous les salariés affectés ont pointé et aucun dépassement anormal n'est relevé.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleAnomalies.map((item) => (
            <div
              key={item.id}
              className="bg-white dark:bg-[#172322] rounded-2xl p-4 border border-sable/80 dark:border-[#2A3F3C] shadow-soft flex items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    item.severity === 'high'
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                      : item.severity === 'medium'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                        : 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300'
                  }`}
                >
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold">{item.title}</span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744]">
                      {item.date}
                    </span>
                    <span className="text-[11px] font-bold text-sauge dark:text-[#9BB89B]">
                      {item.profile.prenom} {item.profile.nom}
                    </span>
                  </div>
                  <p className="text-xs text-foret/80 dark:text-[#B8C7C2]">{item.description}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 text-xs">
                {item.canQuickFix && item.quickFixLabel && (
                  <button
                    type="button"
                    disabled={fixingId === item.id}
                    onClick={() => void handleQuickFix(item)}
                    className="px-3.5 py-2 rounded-xl bg-terracotta hover:bg-terracotta/90 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>{item.quickFixLabel}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setModalTarget(item)}
                  className="px-3.5 py-2 rounded-xl bg-craie hover:bg-sable/60 dark:bg-[#1E2E2C] dark:hover:bg-[#263A37] border border-sable dark:border-[#304744] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{item.pointage ? 'Modifier' : 'Saisir'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalTarget && (
        <AdminPointageModal
          profiles={profiles}
          chantiers={chantiers}
          initialPointage={modalTarget.pointage}
          initialProfileId={modalTarget.profile.id}
          initialDate={modalTarget.date}
          initialChantierId={modalTarget.suggestedChantierId ?? modalTarget.chantier?.id ?? null}
          onSave={async (input) => {
            const res = await adminSavePointage(input, isDemo);
            if (res.ok) await onRefresh();
            return res;
          }}
          onDelete={async (id) => {
            const res = await adminDeletePointage(id, isDemo);
            if (res.ok) await onRefresh();
            return res;
          }}
          onClose={() => setModalTarget(null)}
        />
      )}
    </div>
  );
}
