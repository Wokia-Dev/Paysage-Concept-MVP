import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { getTodayDateString } from '../../lib/dates';
import { getStatusBadge } from '../../lib/formatters';
import {
  CHANTIER_COLOR_PALETTE,
  getShortChantierLabel,
  type ChantierBarSegment,
  type ChantierColorTheme,
  type MonthChantierLegendItem,
  type MonthGridDay,
  type MonthWeekRow,
  type PlanningMission,
} from '../../lib/planningUtils';
import { MonthMissionQuickModal } from './MonthMissionQuickModal';
import { MonthWeekRowItem } from './MonthWeekRowItem';

interface PlanningMonthViewProps {
  currentUserId?: string;
  selectedDate: string;
  monthOffset: number;
  currentMonthLabel: string;
  monthGridDays: MonthGridDay[];
  monthWeeks: MonthWeekRow[];
  monthLegend: MonthChantierLegendItem[];
  selectedDayLabel: string;
  currentDayMissions: PlanningMission[];
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onJumpToday: () => void;
  onSelectDate: (dateStr: string) => void;
  onSwitchToDayView: () => void;
}

const WEEKDAY_HEADERS = [
  { label: 'Lun.', tone: 'text-sauge dark:text-[#9BB89B]' },
  { label: 'Mar.', tone: 'text-sauge dark:text-[#9BB89B]' },
  { label: 'Mer.', tone: 'text-sauge dark:text-[#9BB89B]' },
  { label: 'Jeu.', tone: 'text-sauge dark:text-[#9BB89B]' },
  { label: 'Ven.', tone: 'text-sauge dark:text-[#9BB89B]' },
  { label: 'Sam.', tone: 'text-sky-700/80 dark:text-sky-400/85' },
  { label: 'Dim.', tone: 'text-terracotta/90 dark:text-[#E38D69]' },
] as const;

export const PlanningMonthView: React.FC<PlanningMonthViewProps> = ({
  currentUserId,
  selectedDate,
  monthOffset,
  currentMonthLabel,
  monthGridDays,
  monthWeeks,
  monthLegend,
  selectedDayLabel,
  currentDayMissions,
  onPrevMonth,
  onNextMonth,
  onJumpToday,
  onSelectDate,
  onSwitchToDayView,
}) => {
  const todayStr = getTodayDateString(0);
  const [focusedChantierId, setFocusedChantierId] = useState<string | null>(null);
  const [quickModalState, setQuickModalState] = useState<{
    mission: PlanningMission;
    dateStr: string;
    color: ChantierColorTheme;
  } | null>(null);

  const activeFocusedChantierId =
    focusedChantierId && monthLegend.some((item) => item.chantier.id === focusedChantierId)
      ? focusedChantierId
      : null;

  const dayMetaByDate = useMemo(
    () => new Map(monthGridDays.map((day) => [day.dateStr, day])),
    [monthGridDays]
  );

  const colorByChantierId = useMemo(
    () => new Map(monthLegend.map((item) => [item.chantier.id, item.color])),
    [monthLegend]
  );

  const handleBarClick = (
    e: React.MouseEvent<HTMLButtonElement>,
    seg: ChantierBarSegment,
    weekDays: MonthWeekRow['days']
  ) => {
    let tappedDateStr = seg.startDateStr;
    if (seg.span > 1 && e.clientX > 0) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width > 0) {
        const ratio = Math.min(0.999, Math.max(0, (e.clientX - rect.left) / rect.width));
        const colOffset = Math.floor(ratio * seg.span);
        const colIndex = Math.min(seg.endCol, Math.max(seg.startCol, seg.startCol + colOffset));
        tappedDateStr = weekDays[colIndex]?.dateStr ?? seg.startDateStr;
      }
    }

    onSelectDate(tappedDateStr);
    const dayCell = weekDays.find((d) => d.dateStr === tappedDateStr);
    const mission =
      dayCell?.missions.find((m) => m.chantier.id === seg.chantier.id) ??
      weekDays.flatMap((d) => d.missions).find((m) => m.chantier.id === seg.chantier.id);

    if (mission) {
      setQuickModalState({ mission, dateStr: tappedDateStr, color: seg.color });
    }
  };

  return (
    <div className="space-y-3">
      {/* Barre de navigation mensuelle avec bouton Aujourd'hui dédié */}
      <div className="flex items-center justify-between bg-white dark:bg-[#172322] rounded-2xl p-2 border border-sable/70 dark:border-[#2A3F3C] shadow-xs">
        <button
          type="button"
          onClick={onPrevMonth}
          className="min-w-[48px] min-h-[48px] rounded-xl hover:bg-craie dark:hover:bg-[#263A37] text-foret/70 dark:text-[#B8C7C2] active:scale-95 transition-all cursor-pointer flex items-center justify-center"
          title="Mois précédent"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <span className="text-xs font-bold text-foret dark:text-[#EDF2F0] capitalize flex items-center gap-1.5">
          <CalendarIcon className="w-3.5 h-3.5 text-terracotta dark:text-[#E38D69]" />
          {currentMonthLabel}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onJumpToday}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95 border ${
              monthOffset === 0 && selectedDate === todayStr
                ? 'bg-craie text-foret/40 border-sable/50 dark:bg-[#1E2E2C] dark:text-[#8FA5A0] dark:border-[#304744]'
                : 'bg-sable/80 hover:bg-sable text-foret border-sable shadow-2xs font-extrabold dark:bg-[#263A37] dark:hover:bg-[#314A46] dark:text-[#EDF2F0] dark:border-[#38524E]'
            }`}
            title="Revenir à aujourd'hui"
          >
            Aujourd'hui
          </button>
          <button
            type="button"
            onClick={onNextMonth}
            className="min-w-[48px] min-h-[48px] rounded-xl hover:bg-craie dark:hover:bg-[#263A37] text-foret/70 dark:text-[#B8C7C2] active:scale-95 transition-all cursor-pointer flex items-center justify-center"
            title="Mois suivant"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Puces interactives des chantiers actifs du mois */}
      {monthLegend.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {monthLegend.map((item) => {
            const isActive = activeFocusedChantierId === item.chantier.id;
            return (
              <button
                key={item.chantier.id}
                type="button"
                aria-pressed={isActive}
                onClick={() =>
                  setFocusedChantierId((prev) =>
                    prev === item.chantier.id ? null : item.chantier.id
                  )
                }
                className={`shrink-0 min-h-[36px] px-2.5 py-1 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 ${
                  isActive
                    ? 'bg-foret text-white border-foret shadow-xs dark:bg-[#235852] dark:text-[#EDF2F0] dark:border-[#4EB0A2]'
                    : 'bg-white text-foret/85 border-sable/80 hover:border-sauge dark:bg-[#172322] dark:text-[#D5E6DC] dark:border-[#2A3F3C] dark:hover:border-[#4A6B66]'
                }`}
                title="Filtrer / mettre en évidence ce chantier sur le mois"
              >
                <span className={`w-2.5 h-2.5 rounded-sm shrink-0 ${item.color.dotClass}`} />
                <span className="truncate max-w-[130px]">{getShortChantierLabel(item.chantier.nom_client)}</span>
                <span className={`text-[10px] font-extrabold tabular-nums ${isActive ? 'text-sable dark:text-[#9BB89B]' : 'text-foret/45 dark:text-[#8FA5A0]'}`}>
                  {item.daysCount}j
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Calendrier Mensuel visuel par semaines & barres continues */}
      <div className="bg-white dark:bg-[#172322] rounded-3xl p-2.5 sm:p-3.5 border border-sable/80 dark:border-[#2A3F3C] shadow-xs">
        <div className="flex items-center pb-1.5 border-b border-sable/60 dark:border-[#2A3F3C]">
          <span className="w-5 shrink-0 text-center text-[9px] font-bold uppercase text-foret/30 dark:text-[#8FA5A0]/50" title="Numéro de semaine">
            S
          </span>
          <div className="flex-1 grid grid-cols-7 text-center font-bold text-[10px] uppercase tracking-wider">
            {WEEKDAY_HEADERS.map((h) => (
              <span key={h.label} className={h.tone}>{h.label}</span>
            ))}
          </div>
        </div>

        <div className="divide-y divide-sable/45 dark:divide-[#2A3F3C]/80">
          {monthWeeks.map((week) => (
            <MonthWeekRowItem
              key={week.days[0].dateStr}
              week={week}
              selectedDate={selectedDate}
              dayMetaByDate={dayMetaByDate}
              activeFocusedChantierId={activeFocusedChantierId}
              onSelectDate={onSelectDate}
              onBarClick={handleBarClick}
            />
          ))}
        </div>
      </div>

      {/* Résumé du jour sélectionné */}
      <div className="bg-white dark:bg-[#172322] rounded-2xl p-4 border border-sable/80 dark:border-[#2A3F3C] shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-sauge dark:text-[#9BB89B] block capitalize">
              {selectedDayLabel}
            </span>
            <span className="text-xs font-bold text-foret dark:text-[#EDF2F0]">
              {currentDayMissions.length} chantier(s) programmé(s)
            </span>
          </div>

          <button
            type="button"
            onClick={onSwitchToDayView}
            className="min-h-[48px] px-3.5 py-1.5 rounded-xl bg-foret text-white text-xs font-bold hover:bg-foret/90 dark:bg-[#235852] dark:hover:bg-[#2B6962] active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-sauge dark:text-[#9BB89B]" />
            <span>Voir le déroulé</span>
          </button>
        </div>

        {currentDayMissions.length === 0 ? (
          <p className="text-xs text-foret/50 dark:text-[#8FA5A0] italic py-1">
            Aucune intervention programmée pour ce jour.
          </p>
        ) : (
          <div className="space-y-2">
            {currentDayMissions.map(({ chantier, assignedMembers }) => {
              const color = colorByChantierId.get(chantier.id) ?? CHANTIER_COLOR_PALETTE[0];
              const statusBadge = getStatusBadge(chantier.statut);
              return (
                <Link
                  key={chantier.id}
                  to={`/chantier/${chantier.id}`}
                  className={`min-h-[48px] p-3 rounded-xl bg-craie hover:bg-sable/40 dark:bg-[#1E2E2C] dark:hover:bg-[#263A37] border border-sable/60 dark:border-[#304744] border-l-4 ${color.borderAccentClass} flex items-center justify-between gap-2 text-xs transition-all active:scale-[0.99]`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${color.dotClass}`} />
                      <p className="font-bold text-foret dark:text-[#EDF2F0] truncate">
                        {chantier.nom_client}
                      </p>
                    </div>
                    <p className="text-[11px] text-foret/60 dark:text-[#B8C7C2] truncate mt-0.5">
                      {chantier.adresse}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusBadge.className}`}
                    >
                      {statusBadge.label}
                    </span>
                    <span className="text-[11px] font-semibold text-sauge dark:text-[#9BB89B]">
                      {assignedMembers.length} équipier(s)
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {quickModalState && (
        <MonthMissionQuickModal
          mission={quickModalState.mission}
          dateStr={quickModalState.dateStr}
          color={quickModalState.color}
          currentUserId={currentUserId}
          onClose={() => setQuickModalState(null)}
          onSwitchToDayView={onSwitchToDayView}
        />
      )}
    </div>
  );
};
