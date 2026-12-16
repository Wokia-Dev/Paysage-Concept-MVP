import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Pencil, Plus, Printer } from 'lucide-react';
import {
  buildChantierHoursReport,
  buildDailyHoursSeries,
  buildEmployeeHoursReport,
  buildWeeklyHoursSeries,
  resolveAdminPeriodPreset,
  type AdminHoursFilter,
  type AdminPeriodPreset,
  type HoursCalculationMode,
} from '../../lib/adminHours';
import {
  downloadCsvFile,
  exportChantiersCsv,
  exportHoursSummaryCsv,
  exportPointagesCsv,
} from '../../lib/adminCsv';
import { getAdminRoleBadgeClass, getAdminRoleLabel } from '../../lib/adminUtils';
import { adminDeletePointage, adminSavePointage } from '../../lib/adminUsersService';
import { calculateNormalHours, formatHours } from '../../lib/hours';
import { AdminHoursFilters } from '../../components/admin/AdminHoursFilters';
import { AdminHoursCharts } from '../../components/admin/AdminHoursCharts';
import { AdminPointageModal } from '../../components/admin/AdminPointageModal';
import { AdminPayrollSheetModal } from '../../components/admin/AdminPayrollSheetModal';
import type { Affectation, Chantier, PointageLocal, Profile } from '../../types/database';

interface AdminHoursPageProps {
  profiles: Profile[];
  chantiers: Chantier[];
  affectations: Affectation[];
  pointages: PointageLocal[];
  isDemo: boolean;
  onChangeDateRange: (start: string, end: string) => void | Promise<void>;
  onEnsureDateRange?: (start: string, end: string) => void | Promise<void>;
  onRefresh: () => Promise<void>;
}

export function AdminHoursPage({
  profiles,
  chantiers,
  affectations,
  pointages,
  isDemo,
  onChangeDateRange,
  onEnsureDateRange,
  onRefresh,
}: AdminHoursPageProps) {
  const initialRange = useMemo(() => resolveAdminPeriodPreset('this_month'), []);
  const [preset, setPreset] = useState<AdminPeriodPreset>('this_month');
  const [calcMode, setCalcMode] = useState<HoursCalculationMode>('declared');
  const [filter, setFilter] = useState<AdminHoursFilter>({
    startDate: initialRange.startDate,
    endDate: initialRange.endDate,
    roles: [],
    chantierIds: [],
    profileIds: [],
    accountStatus: 'all',
  });

  const [activeTab, setActiveTab] = useState<'employees' | 'chantiers' | 'pointages'>('employees');
  const [pointageModalState, setPointageModalState] = useState<{
    open: boolean;
    pointage?: PointageLocal | null;
  }>({ open: false, pointage: null });
  const [payrollProfile, setPayrollProfile] = useState<Profile | null>(null);

  const handleSelectPreset = (nextPreset: AdminPeriodPreset) => {
    const resolved = resolveAdminPeriodPreset(nextPreset);
    setPreset(nextPreset);
    setFilter((prev) => ({
      ...prev,
      startDate: resolved.startDate,
      endDate: resolved.endDate,
    }));
    onChangeDateRange(resolved.startDate, resolved.endDate);
  };

  const handleFilterChange = (next: AdminHoursFilter) => {
    if (next.startDate !== filter.startDate || next.endDate !== filter.endDate) {
      setPreset('custom');
      if (next.startDate && next.endDate && next.startDate <= next.endDate) {
        void onChangeDateRange(next.startDate, next.endDate);
      }
    }
    setFilter(next);
  };

  const handleResetFilters = () => {
    const resolved = resolveAdminPeriodPreset('this_month');
    setPreset('this_month');
    setFilter({
      startDate: resolved.startDate,
      endDate: resolved.endDate,
      roles: [],
      chantierIds: [],
      profileIds: [],
      accountStatus: 'all',
    });
    onChangeDateRange(resolved.startDate, resolved.endDate);
  };

  const report = useMemo(
    () => buildEmployeeHoursReport({ profiles, pointages, filter }),
    [filter, pointages, profiles]
  );

  const chantierRows = useMemo(
    () => buildChantierHoursReport(report.filteredPointages, chantiers),
    [chantiers, report.filteredPointages]
  );

  const dailySeries = useMemo(
    () => buildDailyHoursSeries(report.filteredPointages, filter.startDate, filter.endDate),
    [filter.endDate, filter.startDate, report.filteredPointages]
  );

  const weeklySeries = useMemo(() => buildWeeklyHoursSeries(report.rows), [report.rows]);

  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const chantierMap = useMemo(() => new Map(chantiers.map((c) => [c.id, c])), [chantiers]);

  const sortedPointages = useMemo(
    () =>
      [...report.filteredPointages].sort(
        (a, b) => b.date.localeCompare(a.date) || a.profile_id.localeCompare(b.profile_id)
      ),
    [report.filteredPointages]
  );

  const [payrollInitialYear, payrollInitialMonth] = useMemo(() => {
    const [y, m] = filter.startDate.split('-').map(Number);
    if (Number.isFinite(y) && Number.isFinite(m) && y > 1900 && m >= 1 && m <= 12) {
      return [y, m];
    }
    const now = new Date();
    return [now.getFullYear(), now.getMonth() + 1];
  }, [filter.startDate]);

  return (
    <div className="space-y-6">
      <AdminHoursFilters
        preset={preset}
        filter={filter}
        calcMode={calcMode}
        profiles={profiles}
        chantiers={chantiers}
        onSelectPreset={handleSelectPreset}
        onChangeFilter={handleFilterChange}
        onChangeCalcMode={setCalcMode}
        onReset={handleResetFilters}
      />

      {/* KPIs & Boutons Export CSV */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-[#172322] rounded-2xl p-4 border border-sable/80 dark:border-[#2A3F3C] shadow-soft">
            <span className="text-[11px] font-bold text-sauge dark:text-[#9BB89B] block">
              Heures totales
            </span>
            <span className="text-xl font-extrabold">{formatHours(report.summary.totalHours)}</span>
          </div>

          <div className="bg-white dark:bg-[#172322] rounded-2xl p-4 border border-sable/80 dark:border-[#2A3F3C] shadow-soft">
            <span className="text-[11px] font-bold text-sauge dark:text-[#9BB89B] block">
              {calcMode === 'contract_weekly' ? 'Heures base contrat' : 'Normales déclarées'}
            </span>
            <span className="text-xl font-extrabold">
              {formatHours(
                calcMode === 'contract_weekly'
                  ? report.summary.contractNormalHours
                  : report.summary.declaredNormalHours
              )}
            </span>
          </div>

          <div className="bg-white dark:bg-[#172322] rounded-2xl p-4 border border-sable/80 dark:border-[#2A3F3C] shadow-soft">
            <span className="text-[11px] font-bold text-sauge dark:text-[#9BB89B] block">
              {calcMode === 'contract_weekly' ? 'Sup +25% / +50%' : 'Sup déclarées'}
            </span>
            <span className="text-xl font-extrabold text-terracotta dark:text-[#E38D69]">
              {calcMode === 'contract_weekly'
                ? `${formatHours(report.summary.contractOvertime25)} / ${formatHours(
                    report.summary.contractOvertime50
                  )}`
                : formatHours(report.summary.declaredOvertimeHours)}
            </span>
          </div>

          <div className="bg-white dark:bg-[#172322] rounded-2xl p-4 border border-sable/80 dark:border-[#2A3F3C] shadow-soft">
            <span className="text-[11px] font-bold text-sauge dark:text-[#9BB89B] block">
              Pauses / Pointages
            </span>
            <span className="text-xl font-extrabold">
              {formatHours(report.summary.totalPause)}
            </span>
            <span className="text-[11px] text-sauge dark:text-[#9BB89B] block">
              {report.summary.pointagesCount} saisie(s)
            </span>
          </div>
        </div>

        <div className="xl:col-span-4 bg-white dark:bg-[#172322] rounded-2xl p-4 border border-sable/80 dark:border-[#2A3F3C] shadow-soft flex flex-col justify-between gap-2">
          <span className="text-[11px] font-bold uppercase text-sauge dark:text-[#9BB89B] flex items-center gap-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5 text-foret dark:text-[#9BB89B]" />
            Exports CSV (Excel FR)
          </span>
          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              onClick={() =>
                downloadCsvFile(
                  `recap-paie-${filter.startDate}_${filter.endDate}.csv`,
                  exportHoursSummaryCsv(report.rows, filter.startDate, filter.endDate)
                )
              }
              className="flex-1 px-3 py-2 rounded-xl bg-foret hover:bg-foret/90 dark:bg-[#235852] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Récap Paie</span>
            </button>

            <button
              type="button"
              onClick={() =>
                downloadCsvFile(
                  `pointages-${filter.startDate}_${filter.endDate}.csv`,
                  exportPointagesCsv(report.filteredPointages, profiles, chantiers)
                )
              }
              className="flex-1 px-3 py-2 rounded-xl bg-craie hover:bg-sable/60 dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Pointages</span>
            </button>

            <button
              type="button"
              onClick={() =>
                downloadCsvFile(
                  `chantiers-heures-${filter.startDate}_${filter.endDate}.csv`,
                  exportChantiersCsv(chantierRows)
                )
              }
              className="px-3 py-2 rounded-xl bg-craie hover:bg-sable/60 dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Chantiers</span>
            </button>
          </div>
        </div>
      </div>

      {/* Graphiques */}
      <AdminHoursCharts
        calcMode={calcMode}
        dailySeries={dailySeries}
        weeklySeries={weeklySeries}
        employeeRows={report.rows}
        chantierRows={chantierRows}
      />

      {/* Tableaux détaillés */}
      <div className="bg-white dark:bg-[#172322] rounded-3xl border border-sable/80 dark:border-[#2A3F3C] shadow-soft overflow-hidden">
        <div className="px-5 py-3.5 border-b border-sable dark:border-[#2A3F3C] flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2 text-xs font-bold">
            {[
              { key: 'employees', label: `Par salarié (${report.rows.length})` },
              { key: 'chantiers', label: `Par chantier (${chantierRows.length})` },
              { key: 'pointages', label: `Journal détaillé (${sortedPointages.length})` },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key as typeof activeTab)}
                className={`px-3.5 py-2 rounded-xl cursor-pointer transition-all ${
                  activeTab === t.key
                    ? 'bg-foret text-white dark:bg-[#235852]'
                    : 'bg-craie dark:bg-[#1E2E2C] text-foret/75 dark:text-[#B8C7C2]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setPointageModalState({ open: true, pointage: null })}
            className="px-3.5 py-2 rounded-xl bg-terracotta hover:bg-terracotta/90 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Saisir un pointage</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          {activeTab === 'employees' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-craie dark:bg-[#1E2E2C] border-b border-sable dark:border-[#2A3F3C] text-[11px] uppercase text-sauge dark:text-[#9BB89B]">
                  <th className="p-3.5">Salarié</th>
                  <th className="p-3.5">Contrat</th>
                  <th className="p-3.5">Jours</th>
                  <th className="p-3.5">Total</th>
                  {calcMode === 'declared' ? (
                    <>
                      <th className="p-3.5">Normales décl.</th>
                      <th className="p-3.5">Sup décl.</th>
                    </>
                  ) : (
                    <>
                      <th className="p-3.5">Base contrat</th>
                      <th className="p-3.5">Sup +25%</th>
                      <th className="p-3.5">Sup +50%</th>
                    </>
                  )}
                  <th className="p-3.5">Pauses</th>
                  <th className="p-3.5 text-right">Fiche paie</th>
                </tr>
              </thead>
              <tbody>
                {report.rows.map((row) => (
                  <tr
                    key={row.profile.id}
                    className="border-b border-sable/50 dark:border-[#2A3F3C]/50 hover:bg-craie/60 dark:hover:bg-[#1E2E2C]/60"
                  >
                    <td className="p-3.5">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold">
                          {row.profile.prenom} {row.profile.nom}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getAdminRoleBadgeClass(
                            row.profile.role
                          )}`}
                        >
                          {getAdminRoleLabel(row.profile.role, 'short')}
                        </span>
                        {row.profile.is_active === false && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            Archivé
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-3.5 font-semibold">{row.contractWeeklyHours}h/sem</td>
                    <td className="p-3.5">{row.workedDaysCount} j</td>
                    <td className="p-3.5 font-extrabold">{formatHours(row.totalHours)}</td>
                    {calcMode === 'declared' ? (
                      <>
                        <td className="p-3.5">{formatHours(row.declaredNormalHours)}</td>
                        <td className="p-3.5 font-bold text-terracotta dark:text-[#E38D69]">
                          {formatHours(row.declaredOvertimeHours)}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="p-3.5">{formatHours(row.contractNormalHours)}</td>
                        <td className="p-3.5 font-bold text-terracotta dark:text-[#E38D69]">
                          {formatHours(row.contractOvertime25)}
                        </td>
                        <td className="p-3.5 font-bold text-amber-700 dark:text-amber-300">
                          {formatHours(row.contractOvertime50)}
                        </td>
                      </>
                    )}
                    <td className="p-3.5">{formatHours(row.totalPause)}</td>
                    <td className="p-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setPayrollProfile(row.profile)}
                        className="px-3 py-1.5 rounded-xl bg-craie hover:bg-sable/60 dark:bg-[#1E2E2C] dark:hover:bg-[#263A37] border border-sable dark:border-[#304744] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>PDF Paie</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'chantiers' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-craie dark:bg-[#1E2E2C] border-b border-sable dark:border-[#2A3F3C] text-[11px] uppercase text-sauge dark:text-[#9BB89B]">
                  <th className="p-3.5">Chantier</th>
                  <th className="p-3.5">Intervenants</th>
                  <th className="p-3.5">Jours pointés</th>
                  <th className="p-3.5">Normales</th>
                  <th className="p-3.5">Sup déclarées</th>
                  <th className="p-3.5 text-right">Total heures</th>
                </tr>
              </thead>
              <tbody>
                {chantierRows.map((ch) => (
                  <tr
                    key={ch.chantierId}
                    className="border-b border-sable/50 dark:border-[#2A3F3C]/50"
                  >
                    <td className="p-3.5 font-extrabold">{ch.nomClient}</td>
                    <td className="p-3.5">{ch.workersCount} salarié(s)</td>
                    <td className="p-3.5">{ch.daysCount} j</td>
                    <td className="p-3.5">{formatHours(ch.normalHours)}</td>
                    <td className="p-3.5 font-bold text-terracotta dark:text-[#E38D69]">
                      {formatHours(ch.declaredOvertimeHours)}
                    </td>
                    <td className="p-3.5 text-right font-extrabold">
                      {formatHours(ch.totalHours)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'pointages' && (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-craie dark:bg-[#1E2E2C] border-b border-sable dark:border-[#2A3F3C] text-[11px] uppercase text-sauge dark:text-[#9BB89B]">
                  <th className="p-3.5">Date</th>
                  <th className="p-3.5">Salarié</th>
                  <th className="p-3.5">Chantier</th>
                  <th className="p-3.5">Horaires</th>
                  <th className="p-3.5">Pause</th>
                  <th className="p-3.5">Normales</th>
                  <th className="p-3.5">Sup</th>
                  <th className="p-3.5">Total</th>
                  <th className="p-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {sortedPointages.map((pt) => {
                  const prof = profileMap.get(pt.profile_id);
                  const ch = pt.chantier_id ? chantierMap.get(pt.chantier_id) : undefined;
                  const tot = Number(pt.heures_totales) || 0;
                  const sup = Number(pt.heures_sup) || 0;
                  const norm = calculateNormalHours(tot, sup);

                  return (
                    <tr
                      key={pt.id}
                      className="border-b border-sable/50 dark:border-[#2A3F3C]/50 hover:bg-craie/60 dark:hover:bg-[#1E2E2C]/60"
                    >
                      <td className="p-3.5 font-bold whitespace-nowrap">{pt.date}</td>
                      <td className="p-3.5 font-semibold">
                        {prof ? `${prof.prenom} ${prof.nom}` : 'Inconnu'}
                      </td>
                      <td className="p-3.5 truncate max-w-[200px]">
                        {ch ? ch.nom_client : 'Sans chantier'}
                      </td>
                      <td className="p-3.5 whitespace-nowrap">
                        {pt.heure_debut && pt.heure_fin
                          ? `${pt.heure_debut.slice(0, 5)} – ${pt.heure_fin.slice(0, 5)}`
                          : '—'}
                      </td>
                      <td className="p-3.5">{formatHours(Number(pt.temps_pause) || 0)}</td>
                      <td className="p-3.5">{formatHours(norm)}</td>
                      <td className="p-3.5 text-terracotta dark:text-[#E38D69] font-bold">
                        {formatHours(sup)}
                      </td>
                      <td className="p-3.5 font-extrabold">{formatHours(tot)}</td>
                      <td className="p-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setPointageModalState({ open: true, pointage: pt })}
                          className="px-2.5 py-1.5 rounded-xl bg-craie hover:bg-sable/60 dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Corriger</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {pointageModalState.open && (
        <AdminPointageModal
          profiles={profiles}
          chantiers={chantiers}
          initialPointage={pointageModalState.pointage}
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
          onClose={() => setPointageModalState({ open: false, pointage: null })}
        />
      )}

      {payrollProfile && (
        <AdminPayrollSheetModal
          profile={payrollProfile}
          pointages={pointages}
          chantiers={chantiers}
          affectations={affectations}
          initialYear={payrollInitialYear}
          initialMonth={payrollInitialMonth}
          onEnsureMonthLoaded={onEnsureDateRange ?? onChangeDateRange}
          onClose={() => setPayrollProfile(null)}
        />
      )}
    </div>
  );
}
