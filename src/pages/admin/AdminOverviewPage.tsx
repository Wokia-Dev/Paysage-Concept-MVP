import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Clock,
  Pencil,
  Users,
} from 'lucide-react';
import {
  buildChantierHoursReport,
  buildDailyHoursSeries,
  buildEmployeeHoursReport,
  resolveAdminPeriodPreset,
} from '../../lib/adminHours';
import { adminDeletePointage, adminSavePointage } from '../../lib/adminUsersService';
import { getTodayDateString } from '../../lib/dates';
import { getStatusBadge } from '../../lib/formatters';
import { aggregateTeamDailyStatus, formatHours } from '../../lib/hours';
import { AdminPointageModal } from '../../components/admin/AdminPointageModal';
import type { AdminAnomalyItem } from '../../lib/adminAnomalies';
import type { Affectation, Chantier, PointageLocal, Profile } from '../../types/database';

interface AdminOverviewPageProps {
  profiles: Profile[];
  chantiers: Chantier[];
  affectations: Affectation[];
  pointages: PointageLocal[];
  anomalies: AdminAnomalyItem[];
  isDemo: boolean;
  onRefresh: () => Promise<void>;
}

export function AdminOverviewPage({
  profiles,
  chantiers,
  affectations,
  pointages,
  anomalies,
  isDemo,
  onRefresh,
}: AdminOverviewPageProps) {
  const todayStr = getTodayDateString(0);
  const weekRange = useMemo(() => resolveAdminPeriodPreset('this_week', todayStr), [todayStr]);
  const [editingTarget, setEditingTarget] = useState<{
    profileId: string;
    pointage: PointageLocal | null;
    chantierId?: string | null;
  } | null>(null);

  const activeProfiles = useMemo(
    () => profiles.filter((p) => p.is_active !== false),
    [profiles]
  );

  const weekReport = useMemo(
    () =>
      buildEmployeeHoursReport({
        profiles,
        pointages,
        filter: {
          startDate: weekRange.startDate,
          endDate: weekRange.endDate,
          roles: [],
          chantierIds: [],
          profileIds: [],
          accountStatus: 'all',
        },
      }),
    [profiles, pointages, weekRange]
  );

  const todayTeam = useMemo(
    () => aggregateTeamDailyStatus(pointages, activeProfiles, todayStr),
    [activeProfiles, pointages, todayStr]
  );

  const todayAssignedMap = useMemo(() => {
    const chMap = new Map(chantiers.map((c) => [c.id, c]));
    const map = new Map<string, Chantier>();
    for (const aff of affectations) {
      if (aff.date_intervention === todayStr && !map.has(aff.profile_id)) {
        const ch = chMap.get(aff.chantier_id);
        if (ch) map.set(aff.profile_id, ch);
      }
    }
    return map;
  }, [affectations, chantiers, todayStr]);

  const dailySeries = useMemo(
    () =>
      buildDailyHoursSeries(
        weekReport.filteredPointages,
        weekRange.startDate,
        weekRange.endDate
      ),
    [weekRange, weekReport.filteredPointages]
  );

  const topChantiers = useMemo(
    () => buildChantierHoursReport(weekReport.filteredPointages, chantiers).slice(0, 5),
    [chantiers, weekReport.filteredPointages]
  );

  const activeChantiersCount = chantiers.filter((c) => c.statut === 'en_cours').length;
  const maxDayHours = Math.max(8, ...dailySeries.map((d) => d.totalHours));

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#172322] rounded-2xl p-5 border border-sable/80 dark:border-[#2A3F3C] shadow-soft space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-sauge dark:text-[#9BB89B]">
            <span>Chantiers actifs</span>
            <Briefcase className="w-4 h-4 text-foret dark:text-[#9BB89B]" />
          </div>
          <p className="text-2xl font-extrabold text-foret dark:text-[#EDF2F0]">
            {activeChantiersCount}{' '}
            <span className="text-xs font-semibold text-sauge dark:text-[#9BB89B]">
              / {chantiers.length} total
            </span>
          </p>
        </div>

        <div className="bg-white dark:bg-[#172322] rounded-2xl p-5 border border-sable/80 dark:border-[#2A3F3C] shadow-soft space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-sauge dark:text-[#9BB89B]">
            <span>Heures semaine en cours</span>
            <Clock className="w-4 h-4 text-terracotta dark:text-[#E38D69]" />
          </div>
          <p className="text-2xl font-extrabold text-foret dark:text-[#EDF2F0]">
            {formatHours(weekReport.summary.totalHours)}
          </p>
          <p className="text-[11px] font-semibold text-terracotta dark:text-[#E38D69]">
            dont {formatHours(weekReport.summary.declaredOvertimeHours)} sup déclarées
          </p>
        </div>

        <div className="bg-white dark:bg-[#172322] rounded-2xl p-5 border border-sable/80 dark:border-[#2A3F3C] shadow-soft space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-sauge dark:text-[#9BB89B]">
            <span>Pointages aujourd'hui</span>
            <Users className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-extrabold text-foret dark:text-[#EDF2F0]">
            {todayTeam.submittedCount}{' '}
            <span className="text-xs font-semibold text-sauge dark:text-[#9BB89B]">
              / {todayTeam.workersCount} actifs
            </span>
          </p>
        </div>

        <Link
          to="/admin/anomalies"
          className="bg-white dark:bg-[#172322] rounded-2xl p-5 border border-sable/80 dark:border-[#2A3F3C] hover:border-terracotta shadow-soft space-y-1 transition-all"
        >
          <div className="flex items-center justify-between text-xs font-bold text-sauge dark:text-[#9BB89B]">
            <span>Anomalies (30 j)</span>
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="text-2xl font-extrabold text-foret dark:text-[#EDF2F0]">
            {anomalies.length}
          </p>
          <p className="text-[11px] font-bold text-terracotta dark:text-[#E38D69] flex items-center gap-1">
            <span>Ouvrir le centre</span>
            <ArrowRight className="w-3 h-3" />
          </p>
        </Link>
      </div>

      {/* Activité semaine + Top chantiers */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 bg-white dark:bg-[#172322] rounded-3xl p-5 border border-sable/80 dark:border-[#2A3F3C] shadow-soft space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-foret dark:text-[#EDF2F0]">
              Heures de l'équipe cette semaine ({weekRange.startDate} → {weekRange.endDate})
            </h2>
            <Link
              to="/admin/heures"
              className="text-xs font-bold text-terracotta dark:text-[#E38D69] hover:underline"
            >
              Analyse complète &rarr;
            </Link>
          </div>
          <div className="grid grid-cols-7 gap-2 items-end h-44 pt-4">
            {dailySeries.map((day) => {
              const totalPct = Math.min(100, (day.totalHours / maxDayHours) * 100);
              const ovPct = day.totalHours > 0 ? (day.overtimeHours / day.totalHours) * 100 : 0;
              return (
                <div key={day.date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <span className="text-[10px] font-bold text-foret/80 dark:text-[#B8C7C2]">
                    {day.totalHours > 0 ? formatHours(day.totalHours) : '—'}
                  </span>
                  <div className="w-full max-w-[38px] flex-1 flex items-end bg-craie dark:bg-[#1E2E2C] rounded-xl overflow-hidden p-0.5">
                    <div
                      className="w-full rounded-lg overflow-hidden flex flex-col-reverse bg-foret dark:bg-[#3B8B80] transition-all"
                      style={{ height: `${totalPct}%` }}
                    >
                      <div style={{ height: `${100 - ovPct}%` }} />
                      {ovPct > 0 && (
                        <div
                          className="w-full bg-terracotta dark:bg-[#E38D69]"
                          style={{ height: `${ovPct}%` }}
                        />
                      )}
                    </div>
                  </div>
                  <span className="text-[10px] font-bold text-sauge dark:text-[#9BB89B]">
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="xl:col-span-5 bg-white dark:bg-[#172322] rounded-3xl p-5 border border-sable/80 dark:border-[#2A3F3C] shadow-soft space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-foret dark:text-[#EDF2F0]">
              Chantiers les plus actifs (semaine)
            </h2>
            <Link
              to="/admin/chantiers"
              className="text-xs font-bold text-terracotta dark:text-[#E38D69] hover:underline"
            >
              Tous les chantiers &rarr;
            </Link>
          </div>
          {topChantiers.length === 0 ? (
            <p className="text-xs text-sauge py-8 text-center">
              Aucun pointage rattaché cette semaine.
            </p>
          ) : (
            <div className="space-y-2.5">
              {topChantiers.map((row) => (
                <div
                  key={row.chantierId}
                  className="p-3 rounded-2xl bg-craie dark:bg-[#1E2E2C] border border-sable/70 dark:border-[#304744] flex items-center justify-between text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold truncate">{row.nomClient}</p>
                    <p className="text-[11px] text-sauge dark:text-[#9BB89B]">
                      {row.workersCount} salarié(s) • {row.daysCount} j
                    </p>
                  </div>
                  <span className="font-extrabold text-sm shrink-0 ml-3">
                    {formatHours(row.totalHours)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tableau présence du jour */}
      <div className="bg-white dark:bg-[#172322] rounded-3xl p-5 border border-sable/80 dark:border-[#2A3F3C] shadow-soft space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-foret dark:text-[#EDF2F0]">
            Suivi du jour ({todayStr})
          </h2>
          <Link
            to="/admin/planning"
            className="text-xs font-bold text-terracotta dark:text-[#E38D69] hover:underline"
          >
            Ouvrir planning matriciel &rarr;
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-sable dark:border-[#2A3F3C] text-[11px] uppercase text-sauge dark:text-[#9BB89B]">
                <th className="py-2.5">Salarié</th>
                <th className="py-2.5">Chantier prévu</th>
                <th className="py-2.5">Pointage</th>
                <th className="py-2.5">Heures</th>
                <th className="py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {todayTeam.statuses.map((st) => {
                const assigned = todayAssignedMap.get(st.profile.id);
                const statusBadge = assigned ? getStatusBadge(assigned.statut) : null;
                return (
                  <tr
                    key={st.profile.id}
                    className="border-b border-sable/50 dark:border-[#2A3F3C]/50"
                  >
                    <td className="py-3 font-bold">
                      {st.profile.prenom} {st.profile.nom}
                    </td>
                    <td className="py-3">
                      {assigned ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="font-medium">{assigned.nom_client}</span>
                          {statusBadge && (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusBadge.className}`}
                            >
                              {statusBadge.label}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-sauge dark:text-[#9BB89B]">Non affecté</span>
                      )}
                    </td>
                    <td className="py-3">
                      {st.hasSubmitted ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Saisi
                        </span>
                      ) : (
                        <span className="text-amber-700 dark:text-amber-400 font-bold">
                          En attente
                        </span>
                      )}
                    </td>
                    <td className="py-3 font-extrabold">
                      {st.hasSubmitted ? formatHours(st.heuresTotales) : '—'}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingTarget({
                            profileId: st.profile.id,
                            pointage: st.pointage ?? null,
                            chantierId: st.pointage?.chantier_id ?? assigned?.id ?? null,
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-craie hover:bg-sable/60 dark:bg-[#1E2E2C] dark:hover:bg-[#263A37] border border-sable dark:border-[#304744] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>{st.pointage ? 'Corriger' : 'Saisir'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {editingTarget && (
        <AdminPointageModal
          profiles={profiles}
          chantiers={chantiers}
          initialPointage={editingTarget.pointage}
          initialProfileId={editingTarget.profileId}
          initialDate={todayStr}
          initialChantierId={editingTarget.chantierId}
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
          onClose={() => setEditingTarget(null)}
        />
      )}
    </div>
  );
}
