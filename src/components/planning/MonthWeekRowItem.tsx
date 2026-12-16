import React from 'react';
import { formatFrenchWeekdayDate } from '../../lib/dates';
import {
  getShortChantierLabel,
  type ChantierBarSegment,
  type MonthGridDay,
  type MonthWeekRow,
} from '../../lib/planningUtils';

interface MonthWeekRowItemProps {
  week: MonthWeekRow;
  selectedDate: string;
  dayMetaByDate: Map<string, MonthGridDay>;
  activeFocusedChantierId: string | null;
  onSelectDate: (dateStr: string) => void;
  onBarClick: (
    e: React.MouseEvent<HTMLButtonElement>,
    seg: ChantierBarSegment,
    weekDays: MonthWeekRow['days']
  ) => void;
}

export const MonthWeekRowItem: React.FC<MonthWeekRowItemProps> = ({
  week,
  selectedDate,
  dayMetaByDate,
  activeFocusedChantierId,
  onSelectDate,
  onBarClick,
}) => {
  const hasOverflow = week.overflowByCol.some((count) => count > 0);

  return (
    <div className="flex items-stretch">
      {/* Numéro de semaine ISO */}
      <div className="w-5 shrink-0 pt-2 flex justify-center text-[10px] font-bold tabular-nums text-foret/35 dark:text-[#8FA5A0]/55 select-none">
        {week.weekNumber}
      </div>

      <div className="relative flex-1 min-w-0 min-h-[68px]">
        {/* Couche 1 : Cibles tactiles des 7 jours + surbrillance colonne sélectionnée */}
        <div className="absolute inset-0 grid grid-cols-7">
          {week.days.map((day) => {
            const meta = dayMetaByDate.get(day.dateStr) ?? day;
            const isSelected = meta.isSelected || day.dateStr === selectedDate;
            return (
              <button
                key={day.dateStr}
                type="button"
                onClick={() => onSelectDate(day.dateStr)}
                aria-pressed={isSelected}
                aria-label={`${formatFrenchWeekdayDate(day.dateStr)}, ${day.missions.length} chantier(s)`}
                className={`min-h-[48px] h-full w-full border-r last:border-r-0 border-sable/25 dark:border-[#2A3F3C]/40 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-foret/40 dark:focus-visible:ring-[#4EB0A2] ${
                  isSelected
                    ? 'bg-sable/55 ring-1 ring-inset ring-foret/30 rounded-lg dark:bg-[#223634] dark:ring-[#4EB0A2]/50'
                    : meta.isToday
                      ? 'bg-foret/[0.04] dark:bg-[#1C3230]/55'
                      : 'hover:bg-craie/80 dark:hover:bg-[#1E2E2C]/50'
                }`}
              />
            );
          })}
        </div>

        {/* Couche 2 : Numéros des jours & barres multi-jours en flux normal */}
        <div className="relative z-10 pointer-events-none pb-1.5">
          <div className="grid grid-cols-7 h-7 items-center">
            {week.days.map((day, colIdx) => {
              const isSelected = day.dateStr === selectedDate;
              const numberTone = day.isToday
                ? 'bg-foret text-white font-extrabold shadow-2xs dark:bg-[#EDF2F0] dark:text-[#0F1716]'
                : isSelected
                  ? 'font-extrabold text-foret dark:text-[#EDF2F0]'
                  : !day.isCurrentMonth
                    ? 'font-medium text-foret/30 dark:text-[#8FA5A0]/40'
                    : colIdx === 5
                      ? 'font-bold text-sky-700/85 dark:text-sky-400/90'
                      : colIdx === 6
                        ? 'font-bold text-terracotta/90 dark:text-[#E38D69]'
                        : 'font-semibold text-foret/85 dark:text-[#D9E5E1]';

              return (
                <div key={day.dateStr} className="flex items-center justify-center">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] tabular-nums ${numberTone}`}
                  >
                    {day.dayNumber}
                  </span>
                </div>
              );
            })}
          </div>

          {week.lanes.length === 0 ? (
            <div className="h-5" aria-hidden="true" />
          ) : (
            <div className="space-y-1 px-0.5">
              {week.lanes.map((lane, laneIdx) => (
                <div
                  key={`${week.days[0].dateStr}-lane-${laneIdx}`}
                  className="grid grid-cols-7 gap-x-0.5"
                >
                  {lane.map((seg) => {
                    const isDimmed =
                      activeFocusedChantierId !== null &&
                      activeFocusedChantierId !== seg.chantier.id;
                    const isTerminated = seg.chantier.statut === 'termine';
                    const radiusClass = `${
                      seg.continuesFromPrevWeek ? 'rounded-l-[3px]' : 'rounded-l-md'
                    } ${seg.continuesToNextWeek ? 'rounded-r-[3px]' : 'rounded-r-md'}`;

                    return (
                      <button
                        key={`${seg.chantier.id}-${seg.startCol}`}
                        type="button"
                        onClick={(e) => onBarClick(e, seg, week.days)}
                        style={{
                          gridColumn: `${seg.startCol + 1} / span ${seg.span}`,
                        }}
                        title={`${seg.chantier.nom_client} — Cliquer pour le détail`}
                        aria-label={`${seg.chantier.nom_client}, ${
                          seg.span > 1 ? `du ${seg.startDateStr} au ${seg.endDateStr}` : seg.startDateStr
                        }`}
                        className={`pointer-events-auto h-[20px] px-1.5 text-[10px] font-bold leading-none flex items-center gap-1 shadow-2xs transition-all cursor-pointer active:scale-[0.98] min-w-0 ${radiusClass} ${seg.color.barClass} ${
                          isDimmed ? 'opacity-20' : isTerminated ? 'opacity-75' : ''
                        }`}
                      >
                        <span className="truncate">
                          {seg.span >= 3
                            ? seg.chantier.nom_client
                            : getShortChantierLabel(seg.chantier.nom_client)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}

          {hasOverflow && (
            <div className="grid grid-cols-7 gap-x-0.5 mt-1 px-0.5">
              {week.overflowByCol.map((count, colIdx) =>
                count > 0 ? (
                  <span
                    key={`${week.days[colIdx].dateStr}-more`}
                    className="text-[9px] font-extrabold text-foret/75 dark:text-[#9BB89B] text-center bg-sable/70 dark:bg-[#263A37] rounded px-1 py-0.5 leading-none"
                  >
                    +{count}
                  </span>
                ) : (
                  <span key={`${week.days[colIdx].dateStr}-empty`} />
                )
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
