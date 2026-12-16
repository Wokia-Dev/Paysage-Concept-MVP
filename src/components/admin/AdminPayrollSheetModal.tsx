import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Printer, X } from 'lucide-react';
import type { Affectation, Chantier, PointageLocal, Profile } from '../../types/database';
import { buildEmployeePayrollSheet, getMonthOptionsForSelector } from '../../lib/adminPayroll';
import { formatFrenchMonthYear, formatISODate, parseMiddayUTC } from '../../lib/dates';
import { formatHours } from '../../lib/hours';

interface AdminPayrollSheetModalProps {
  profile: Profile;
  pointages: PointageLocal[];
  chantiers: Chantier[];
  affectations: Affectation[];
  initialYear?: number;
  initialMonth?: number;
  onEnsureMonthLoaded?: (startDate: string, endDate: string) => void | Promise<void>;
  onClose: () => void;
}

export const AdminPayrollSheetModal: React.FC<AdminPayrollSheetModalProps> = ({
  profile,
  pointages,
  chantiers,
  affectations,
  initialYear,
  initialMonth,
  onEnsureMonthLoaded,
  onClose,
}) => {
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(initialYear ?? now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(initialMonth ?? now.getMonth() + 1);
  const [loadingMonth, setLoadingMonth] = useState(false);

  const ensureMonthLoadedRef = useRef(onEnsureMonthLoaded);
  const printCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    ensureMonthLoadedRef.current = onEnsureMonthLoaded;
  }, [onEnsureMonthLoaded]);

  useEffect(() => {
    const ensureFn = ensureMonthLoadedRef.current;
    if (!ensureFn) return;

    let cancelled = false;
    const firstDay = new Date(Date.UTC(selectedYear, selectedMonth - 1, 1, 12));
    const lastDay = new Date(Date.UTC(selectedYear, selectedMonth, 0, 12));
    setLoadingMonth(true);

    Promise.resolve(ensureFn(formatISODate(firstDay), formatISODate(lastDay)))
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingMonth(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedYear, selectedMonth]);

  useEffect(() => {
    return () => {
      printCleanupRef.current?.();
      document.body.classList.remove('printing-payroll-sheet');
    };
  }, []);
  const monthOptions = useMemo(() => {
    const base = getMonthOptionsForSelector();
    const extraTargets: Array<{ year: number; month: number }> = [];
    if (
      typeof initialYear === 'number' &&
      typeof initialMonth === 'number' &&
      Number.isFinite(initialYear) &&
      Number.isFinite(initialMonth)
    ) {
      extraTargets.push({ year: initialYear, month: initialMonth });
    }
    extraTargets.push({ year: selectedYear, month: selectedMonth });

    const options = [...base];
    for (const target of extraTargets) {
      const exists = options.some((opt) => opt.year === target.year && opt.month === target.month);
      if (!exists) {
        const d = new Date(Date.UTC(target.year, target.month - 1, 1, 12));
        options.push({
          year: target.year,
          month: target.month,
          label: formatFrenchMonthYear(parseMiddayUTC(formatISODate(d)), 'UTC'),
        });
      }
    }
    return options;
  }, [initialMonth, initialYear, selectedMonth, selectedYear]);

  const sheet = useMemo(
    () =>
      buildEmployeePayrollSheet({
        profile,
        year: selectedYear,
        month: selectedMonth,
        pointages,
        chantiers,
        affectations,
      }),
    [affectations, chantiers, pointages, profile, selectedMonth, selectedYear]
  );

  const handlePrint = () => {
    printCleanupRef.current?.();
    document.body.classList.add('printing-payroll-sheet');
    const cleanup = () => {
      document.body.classList.remove('printing-payroll-sheet');
      window.removeEventListener('afterprint', cleanup);
      if (printCleanupRef.current === cleanup) {
        printCleanupRef.current = null;
      }
    };
    printCleanupRef.current = cleanup;
    window.addEventListener('afterprint', cleanup);
    window.print();
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      className="payroll-print-overlay fixed inset-0 z-50 bg-black/60 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="payroll-print-card bg-white dark:bg-[#172322] w-full max-w-4xl rounded-3xl shadow-2xl border border-sable dark:border-[#2A3F3C] max-h-[92vh] flex flex-col overflow-hidden">
        {/* Barre d'actions modale */}
        <div className="no-print px-6 py-4 border-b border-sable dark:border-[#2A3F3C] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-foret dark:text-[#EDF2F0]">
              Fiche récapitulative mensuelle (Paie / PDF)
            </h2>
            <p className="text-xs text-sauge dark:text-[#9BB89B] flex items-center gap-1.5">
              <span>
                {profile.prenom} {profile.nom} • {sheet.monthLabel}
              </span>
              {loadingMonth && <Loader2 className="w-3.5 h-3.5 animate-spin text-terracotta" />}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <select
              value={`${selectedYear}-${selectedMonth}`}
              onChange={(e) => {
                const [y, m] = e.target.value.split('-').map(Number);
                if (Number.isFinite(y) && Number.isFinite(m) && y > 1900 && m >= 1 && m <= 12) {
                  setSelectedYear(y);
                  setSelectedMonth(m);
                }
              }}
              className="h-10 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] text-xs font-bold"
            >
              {monthOptions.map((opt) => (
                <option key={`${opt.year}-${opt.month}`} value={`${opt.year}-${opt.month}`}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2.5 rounded-xl bg-foret hover:bg-foret/90 dark:bg-[#235852] dark:hover:bg-[#2B6962] text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimer / PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="w-10 h-10 rounded-xl hover:bg-craie dark:hover:bg-[#263A37] flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Feuille A4 imprimable */}
        <div id="payroll-print-root" className="p-6 overflow-y-auto space-y-5 text-xs">
          {/* En-tête document */}
          <div className="flex items-start justify-between border-b-2 border-foret pb-4">
            <div>
              <p className="text-lg font-extrabold text-foret dark:text-[#EDF2F0]">
                PAYSAGE CONCEPT — RELEVÉ D'HEURES MENSUEL
              </p>
              <p className="text-xs text-sauge dark:text-[#9BB89B] font-semibold">
                Période : {sheet.monthLabel} ({sheet.startDate} au {sheet.endDate})
              </p>
            </div>
            <div className="text-right">
              <p className="font-extrabold text-sm">
                {profile.prenom} {profile.nom}
              </p>
              <p className="text-[11px] text-foret/75 dark:text-[#B8C7C2]">
                {sheet.roleLabel} • Contrat {sheet.contractWeeklyHours}h / semaine
              </p>
              {profile.email && (
                <p className="text-[11px] text-foret/65 dark:text-[#9BB89B]">{profile.email}</p>
              )}
            </div>
          </div>

          {/* Synthèse mensuelle */}
          <div className="grid grid-cols-5 gap-2.5">
            {[
              { label: 'Jours travaillés', value: `${sheet.workedDaysCount} j` },
              { label: 'Total mensuel', value: formatHours(sheet.totalHours) },
              { label: 'Base contrat', value: formatHours(sheet.contractNormalHours) },
              { label: 'Sup +25% (hebdo)', value: formatHours(sheet.contractOvertime25) },
              { label: 'Sup +50% (hebdo)', value: formatHours(sheet.contractOvertime50) },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="p-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744]"
              >
                <span className="text-[10px] font-bold uppercase text-sauge dark:text-[#9BB89B] block">
                  {kpi.label}
                </span>
                <span className="text-sm font-extrabold text-foret dark:text-[#EDF2F0]">
                  {kpi.value}
                </span>
              </div>
            ))}
          </div>

          {/* Sous-totaux hebdomadaires */}
          {sheet.weeklyBreakdown.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="font-extrabold uppercase text-[11px] text-sauge dark:text-[#9BB89B]">
                Ventilation hebdomadaire (Base contrat {sheet.contractWeeklyHours}h)
              </h3>
              <table className="w-full text-left border-collapse border border-sable dark:border-[#304744]">
                <thead>
                  <tr className="bg-craie dark:bg-[#1E2E2C] border-b border-sable dark:border-[#304744] text-[11px]">
                    <th className="p-2">Semaine</th>
                    <th className="p-2">Jours</th>
                    <th className="p-2">Total</th>
                    <th className="p-2">Normales</th>
                    <th className="p-2">Sup +25%</th>
                    <th className="p-2">Sup +50%</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.weeklyBreakdown.map((w) => (
                    <tr
                      key={w.weekKey}
                      className="border-b border-sable/60 dark:border-[#2A3F3C]/60 text-[11px]"
                    >
                      <td className="p-2 font-bold">{w.weekLabel}</td>
                      <td className="p-2">{w.workedDays} j</td>
                      <td className="p-2 font-extrabold">{formatHours(w.totalHours)}</td>
                      <td className="p-2">{formatHours(w.normalHours)}</td>
                      <td className="p-2 text-terracotta dark:text-[#E38D69] font-bold">{formatHours(w.overtime25)}</td>
                      <td className="p-2 text-amber-700 dark:text-amber-300 font-bold">
                        {formatHours(w.overtime50)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Détail jour par jour */}
          <div className="space-y-1.5">
            <h3 className="font-extrabold uppercase text-[11px] text-sauge dark:text-[#9BB89B]">
              Détail journalier du mois
            </h3>
            <table className="w-full text-left border-collapse border border-sable dark:border-[#304744] text-[11px]">
              <thead>
                <tr className="bg-craie dark:bg-[#1E2E2C] border-b border-sable dark:border-[#304744]">
                  <th className="p-1.5">Jour</th>
                  <th className="p-1.5">Chantier pointé</th>
                  <th className="p-1.5">Horaires</th>
                  <th className="p-1.5">Pause</th>
                  <th className="p-1.5">Normales</th>
                  <th className="p-1.5">Sup décl.</th>
                  <th className="p-1.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {sheet.days.map((d) => (
                  <tr
                    key={d.date}
                    className={`border-b border-sable/50 dark:border-[#2A3F3C]/50 ${
                      d.isWeekend && d.heuresTotales === 0
                        ? 'bg-craie/60 dark:bg-[#1E2E2C]/40 opacity-65'
                        : ''
                    }`}
                  >
                    <td className="p-1.5 font-semibold whitespace-nowrap">{d.dayLabel}</td>
                    <td className="p-1.5 truncate max-w-[200px]">{d.pointageChantierName}</td>
                    <td className="p-1.5 whitespace-nowrap">
                      {d.heuresTotales > 0 ? `${d.heureDebut} – ${d.heureFin}` : '—'}
                    </td>
                    <td className="p-1.5">{d.heuresTotales > 0 ? formatHours(d.tempsPause) : '—'}</td>
                    <td className="p-1.5">{d.heuresTotales > 0 ? formatHours(d.heuresNormales) : '—'}</td>
                    <td className="p-1.5 text-terracotta dark:text-[#E38D69] font-semibold">
                      {d.heuresSup > 0 ? formatHours(d.heuresSup) : '—'}
                    </td>
                    <td className="p-1.5 text-right font-extrabold">
                      {d.heuresTotales > 0 ? formatHours(d.heuresTotales) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Visas */}
          <div className="grid grid-cols-2 gap-6 pt-4">
            <div className="p-4 rounded-xl border border-dashed border-sable dark:border-[#304744] h-20">
              <span className="text-[10px] font-bold uppercase text-sauge">
                Signature du salarié
              </span>
            </div>
            <div className="p-4 rounded-xl border border-dashed border-sable dark:border-[#304744] h-20">
              <span className="text-[10px] font-bold uppercase text-sauge">
                Visa Chef d'équipe / Direction
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
