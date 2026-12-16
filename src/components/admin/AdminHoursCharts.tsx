import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { useTheme } from '../../context/useTheme';
import { formatHours } from '../../lib/hours';
import type {
  ChantierHoursReportRow,
  DailyHoursChartPoint,
  EmployeeHoursReportRow,
  HoursCalculationMode,
  WeeklyHoursChartPoint,
} from '../../lib/adminHours';

interface AdminHoursChartsProps {
  calcMode: HoursCalculationMode;
  dailySeries: DailyHoursChartPoint[];
  weeklySeries: WeeklyHoursChartPoint[];
  employeeRows: EmployeeHoursReportRow[];
  chantierRows: ChantierHoursReportRow[];
}

export const AdminHoursCharts: React.FC<AdminHoursChartsProps> = ({
  calcMode,
  dailySeries,
  weeklySeries,
  employeeRows,
  chantierRows,
}) => {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const [timeGrain, setTimeGrain] = useState<'daily' | 'weekly'>('daily');
  const [breakdownMode, setBreakdownMode] = useState<'employees' | 'chantiers'>('employees');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const normalColor = isDark ? '#3B8B80' : '#15302F';
  const sup25Color = isDark ? '#E38D69' : '#C47452';
  const sup50Color = isDark ? '#F59E0B' : '#B45309';
  const gridColor = isDark ? '#2A3F3C' : '#E8E3D9';

  const activeSeries = useMemo(() => {
    if (timeGrain === 'weekly' || calcMode === 'contract_weekly') {
      return weeklySeries.map((w) => ({
        key: w.weekKey,
        label: w.label,
        total: w.totalHours,
        normal: calcMode === 'contract_weekly' ? w.normalHours : w.declaredNormalHours,
        sup1: calcMode === 'contract_weekly' ? w.overtime25 : w.declaredOvertime,
        sup2: calcMode === 'contract_weekly' ? w.overtime50 : 0,
      }));
    }
    return dailySeries.map((d) => ({
      key: d.date,
      label: d.label,
      total: d.totalHours,
      normal: d.normalHours,
      sup1: d.overtimeHours,
      sup2: 0,
    }));
  }, [calcMode, dailySeries, timeGrain, weeklySeries]);

  const maxBarValue = useMemo(() => {
    const peak = Math.max(8, ...activeSeries.map((item) => item.total));
    return Math.ceil(peak / 5) * 5 || 10;
  }, [activeSeries]);

  const topBreakdown = useMemo(() => {
    if (breakdownMode === 'employees') {
      return employeeRows.slice(0, 8).map((r) => ({
        id: r.profile.id,
        label: `${r.profile.prenom} ${r.profile.nom}`,
        total: r.totalHours,
        normal: calcMode === 'contract_weekly' ? r.contractNormalHours : r.declaredNormalHours,
        overtime: calcMode === 'contract_weekly' ? r.contractOvertimeTotal : r.declaredOvertimeHours,
      }));
    }
    return chantierRows.slice(0, 8).map((c) => ({
      id: c.chantierId,
      label: c.nomClient,
      total: c.totalHours,
      normal: c.normalHours,
      overtime: c.declaredOvertimeHours,
    }));
  }, [breakdownMode, calcMode, chantierRows, employeeRows]);

  const maxBreakdown = Math.max(1, ...topBreakdown.map((item) => item.total));
  const hoveredPoint = hoveredIdx !== null ? activeSeries[hoveredIdx] ?? null : null;

  const svgWidth = 680;
  const svgHeight = 220;
  const padTop = 18;
  const padBottom = 28;
  const usableH = svgHeight - padTop - padBottom;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Graphique temporel empilé */}
      <div className="xl:col-span-7 bg-white dark:bg-[#172322] rounded-3xl p-5 border border-sable/80 dark:border-[#2A3F3C] shadow-soft space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-foret dark:text-[#EDF2F0] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-terracotta dark:text-[#E38D69]" />
              <span>Évolution des heures ({calcMode === 'contract_weekly' ? 'Semaines contrat' : timeGrain === 'weekly' ? 'Par semaine' : 'Par jour'})</span>
            </h3>
            <p className="text-[11px] text-sauge dark:text-[#9BB89B]">
              {hoveredPoint
                ? `${hoveredPoint.label} : ${formatHours(hoveredPoint.total)} (${formatHours(
                    hoveredPoint.normal
                  )} norm. + ${formatHours(hoveredPoint.sup1 + hoveredPoint.sup2)} sup)`
                : 'Survolez une barre pour voir le détail exact'}
            </p>
          </div>

          {calcMode === 'declared' && (
            <div className="bg-craie dark:bg-[#1E2E2C] p-1 rounded-xl border border-sable/70 dark:border-[#304744] flex text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setTimeGrain('daily')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                  timeGrain === 'daily'
                    ? 'bg-white text-foret shadow-2xs dark:bg-[#2A423F] dark:text-[#EDF2F0]'
                    : 'text-foret/65 dark:text-[#B8C7C2]'
                }`}
              >
                Jour
              </button>
              <button
                type="button"
                onClick={() => setTimeGrain('weekly')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                  timeGrain === 'weekly'
                    ? 'bg-white text-foret shadow-2xs dark:bg-[#2A423F] dark:text-[#EDF2F0]'
                    : 'text-foret/65 dark:text-[#B8C7C2]'
                }`}
              >
                Semaine
              </button>
            </div>
          )}
        </div>

        {/* Légende */}
        <div className="flex items-center gap-4 text-[11px] font-bold">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: normalColor }} />
            Normales
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: sup25Color }} />
            {calcMode === 'contract_weekly' ? 'Sup +25%' : 'Heures sup'}
          </span>
          {calcMode === 'contract_weekly' && (
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: sup50Color }} />
              Sup +50%
            </span>
          )}
        </div>

        {activeSeries.length === 0 ? (
          <p className="text-xs text-center py-12 text-sauge dark:text-[#9BB89B]">
            Aucune donnée sur la période sélectionnée.
          </p>
        ) : (
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full h-56 overflow-visible"
            aria-label="Graphique heures normales et supplémentaires"
          >
            {[0, 0.5, 1].map((ratio) => {
              const y = padTop + usableH * (1 - ratio);
              const val = Math.round(maxBarValue * ratio);
              return (
                <g key={ratio}>
                  <line x1="28" y1={y} x2={svgWidth} y2={y} stroke={gridColor} strokeDasharray="3 3" />
                  <text
                    x="0"
                    y={y + 3}
                    className="text-[10px] font-semibold fill-foret/60 dark:fill-[#9BB89B]"
                  >
                    {val}h
                  </text>
                </g>
              );
            })}

            {activeSeries.map((item, idx) => {
              const count = activeSeries.length;
              const slotW = (svgWidth - 36) / count;
              const barW = Math.min(42, Math.max(2, slotW * 0.7));
              const x = 36 + idx * slotW + (slotW - barW) / 2;

              const normH = (item.normal / maxBarValue) * usableH;
              const sup1H = (item.sup1 / maxBarValue) * usableH;
              const sup2H = (item.sup2 / maxBarValue) * usableH;
              const showLabel = count <= 14 || idx % Math.ceil(count / 10) === 0;

              return (
                <g
                  key={item.key}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x}
                    y={padTop}
                    width={barW}
                    height={usableH}
                    rx={4}
                    fill={hoveredIdx === idx ? gridColor : 'transparent'}
                    opacity={0.4}
                  />
                  {normH > 0 && (
                    <rect
                      x={x}
                      y={padTop + usableH - normH}
                      width={barW}
                      height={normH}
                      rx={2}
                      fill={normalColor}
                    />
                  )}
                  {sup1H > 0 && (
                    <rect
                      x={x}
                      y={padTop + usableH - normH - sup1H}
                      width={barW}
                      height={sup1H}
                      rx={2}
                      fill={sup25Color}
                    />
                  )}
                  {sup2H > 0 && (
                    <rect
                      x={x}
                      y={padTop + usableH - normH - sup1H - sup2H}
                      width={barW}
                      height={sup2H}
                      rx={2}
                      fill={sup50Color}
                    />
                  )}
                  {showLabel && (
                    <text
                      x={x + barW / 2}
                      y={svgHeight - 8}
                      textAnchor="middle"
                      className="text-[9px] font-bold fill-foret/70 dark:fill-[#9BB89B]"
                    >
                      {item.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>

      {/* Comparatif horizontal Salariés vs Chantiers */}
      <div className="xl:col-span-5 bg-white dark:bg-[#172322] rounded-3xl p-5 border border-sable/80 dark:border-[#2A3F3C] shadow-soft space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-foret dark:text-[#EDF2F0]">
            Répartition comparée
          </h3>
          <div className="bg-craie dark:bg-[#1E2E2C] p-1 rounded-xl border border-sable/70 dark:border-[#304744] flex text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setBreakdownMode('employees')}
              className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                breakdownMode === 'employees'
                  ? 'bg-white text-foret shadow-2xs dark:bg-[#2A423F] dark:text-[#EDF2F0]'
                  : 'text-foret/65 dark:text-[#B8C7C2]'
              }`}
            >
              Par salarié
            </button>
            <button
              type="button"
              onClick={() => setBreakdownMode('chantiers')}
              className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                breakdownMode === 'chantiers'
                  ? 'bg-white text-foret shadow-2xs dark:bg-[#2A423F] dark:text-[#EDF2F0]'
                  : 'text-foret/65 dark:text-[#B8C7C2]'
              }`}
            >
              Par chantier
            </button>
          </div>
        </div>

        {topBreakdown.length === 0 ? (
          <p className="text-xs text-center py-12 text-sauge dark:text-[#9BB89B]">
            Aucune heure enregistrée pour ce groupe.
          </p>
        ) : (
          <div className="space-y-3">
            {topBreakdown.map((item) => {
              const normPct = Math.min(100, (item.normal / maxBreakdown) * 100);
              const ovPct = Math.min(100 - normPct, (item.overtime / maxBreakdown) * 100);
              return (
                <div key={item.id} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold truncate text-foret dark:text-[#EDF2F0]">
                      {item.label}
                    </span>
                    <span className="font-extrabold shrink-0 text-foret dark:text-[#EDF2F0]">
                      {formatHours(item.total)}
                      {item.overtime > 0 && (
                        <span className="text-terracotta dark:text-[#E38D69] font-bold ml-1">
                          (+{formatHours(item.overtime)})
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-craie dark:bg-[#1E2E2C] overflow-hidden flex">
                    <div
                      className="h-full transition-all"
                      style={{ width: `${normPct}%`, backgroundColor: normalColor }}
                    />
                    <div
                      className="h-full transition-all"
                      style={{ width: `${ovPct}%`, backgroundColor: sup25Color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
