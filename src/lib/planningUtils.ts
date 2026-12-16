import type { Affectation, Chantier, Profile } from '../types/database';
import {
  formatISODate,
  getISOWeekNumber,
  getTodayDateString,
  getWeekMonday,
  parseMiddayUTC,
} from './dates.ts';

export type ViewMode = 'day' | 'week' | 'month';

export interface DayItem {
  dateStr: string;
  dayNumber: number;
  dayName: string;
  isToday: boolean;
  dateObj: Date;
}

export interface MonthGridDay {
  dateStr: string;
  dayNumber: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  missionsCount: number;
  hasUserMission: boolean;
}

export interface PlanningMission {
  chantier: Chantier;
  assignedMembers: Profile[];
  isUserAssigned: boolean;
}

/**
 * Génère les 7 jours (Lundi -> Dimanche) de la semaine contenant `weekMonday`.
 */
export function generateWeekDays(weekMonday: Date, todayStr = getTodayDateString(0)): DayItem[] {
  const days: DayItem[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekMonday);
    d.setUTCDate(weekMonday.getUTCDate() + i);

    const dateStr = formatISODate(d);
    const dayName = new Intl.DateTimeFormat('fr-FR', {
      weekday: 'short',
      timeZone: 'UTC',
    })
      .format(d)
      .replace('.', '')
      .toUpperCase();

    days.push({
      dateStr,
      dayNumber: d.getUTCDate(),
      dayName,
      isToday: dateStr === todayStr,
      dateObj: d,
    });
  }
  return days;
}

/**
 * Calcule le libellé relatif d'une semaine par rapport à la semaine courante.
 */
export function getRelativeWeekLabel(
  currentWeekMonday: Date,
  todayStr = getTodayDateString(0)
): string {
  const today = parseMiddayUTC(todayStr);
  const todayMonday = getWeekMonday(today);

  const diffMs = currentWeekMonday.getTime() - todayMonday.getTime();
  const diffWeeks = Math.round(diffMs / (7 * 24 * 60 * 60 * 1000));

  if (diffWeeks === 0) return 'Cette semaine';
  if (diffWeeks > 0) return `Dans +${diffWeeks} sem.`;
  return `Il y a ${Math.abs(diffWeeks)} sem.`;
}

/**
 * Récupère les chantiers et équipiers affectés à une date donnée, filtrés selon le rôle/filtre.
 */
export function getMissionsForDate(params: {
  dateStr: string;
  affectations: Affectation[];
  chantiers: Chantier[];
  profiles: Profile[];
  currentUserId: string | null;
  targetFilterProfileId: string | null;
}): PlanningMission[] {
  const { dateStr, affectations, chantiers, profiles, currentUserId, targetFilterProfileId } =
    params;

  const dayAffs = affectations.filter((a) => a.date_intervention === dateStr);
  const relevantAffs = targetFilterProfileId
    ? dayAffs.filter((a) => a.profile_id === targetFilterProfileId)
    : dayAffs;

  const chantierIds = Array.from(new Set(relevantAffs.map((a) => a.chantier_id)));

  const missions = chantierIds
    .map((id) => chantiers.find((c) => c.id === id))
    .filter((c): c is Chantier => c !== undefined);

  return missions.map((ch) => {
    const assignedProfileIds = dayAffs
      .filter((a) => a.chantier_id === ch.id)
      .map((a) => a.profile_id);

    const assignedMembers = profiles.filter((p) => assignedProfileIds.includes(p.id));

    return {
      chantier: ch,
      assignedMembers,
      isUserAssigned: currentUserId ? assignedProfileIds.includes(currentUserId) : true,
    };
  });
}

/**
 * Génère la matrice complète (multiple de 7 colonnes, Lun -> Dim) d'un mois donné.
 */
export function generateMonthGridDays(params: {
  currentMonthDate: Date;
  selectedDate: string;
  todayStr?: string;
  getMissions: (dateStr: string) => PlanningMission[];
}): MonthGridDay[] {
  const {
    currentMonthDate,
    selectedDate,
    todayStr = getTodayDateString(0),
    getMissions,
  } = params;

  const year = currentMonthDate.getFullYear();
  const month = currentMonthDate.getMonth();

  const firstDayOfMonth = new Date(year, month, 1);
  const lastDayOfMonth = new Date(year, month + 1, 0);

  const firstDayOfWeek = (firstDayOfMonth.getDay() + 6) % 7;
  const totalDaysInMonth = lastDayOfMonth.getDate();

  const days: MonthGridDay[] = [];

  const prevMonthLastDay = new Date(year, month, 0).getDate();
  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    const prevDate = new Date(year, month - 1, prevMonthLastDay - i);
    const y = prevDate.getFullYear();
    const m = String(prevDate.getMonth() + 1).padStart(2, '0');
    const d = String(prevDate.getDate()).padStart(2, '0');
    const dateStr = `${y}-${m}-${d}`;

    const missions = getMissions(dateStr);
    days.push({
      dateStr,
      dayNumber: prevDate.getDate(),
      isCurrentMonth: false,
      isToday: dateStr === todayStr,
      isSelected: dateStr === selectedDate,
      missionsCount: missions.length,
      hasUserMission: missions.some((mission) => mission.isUserAssigned),
    });
  }

  for (let dayNum = 1; dayNum <= totalDaysInMonth; dayNum++) {
    const dStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    const missions = getMissions(dStr);
    days.push({
      dateStr: dStr,
      dayNumber: dayNum,
      isCurrentMonth: true,
      isToday: dStr === todayStr,
      isSelected: dStr === selectedDate,
      missionsCount: missions.length,
      hasUserMission: missions.some((mission) => mission.isUserAssigned),
    });
  }

  const remainder = days.length % 7;
  if (remainder > 0) {
    const fillCount = 7 - remainder;
    for (let i = 1; i <= fillCount; i++) {
      const nextDate = new Date(year, month + 1, i);
      const y = nextDate.getFullYear();
      const m = String(nextDate.getMonth() + 1).padStart(2, '0');
      const d = String(nextDate.getDate()).padStart(2, '0');
      const dateStr = `${y}-${m}-${d}`;

      const missions = getMissions(dateStr);
      days.push({
        dateStr,
        dayNumber: i,
        isCurrentMonth: false,
        isToday: dateStr === todayStr,
        isSelected: dateStr === selectedDate,
        missionsCount: missions.length,
        hasUserMission: missions.some((mission) => mission.isUserAssigned),
      });
    }
  }

  return days;
}

export interface ChantierColorTheme {
  id: string;
  barClass: string;
  dotClass: string;
  borderAccentClass: string;
  ringClass: string;
}

export interface ChantierBarSegment {
  chantier: Chantier;
  startCol: number;
  endCol: number;
  span: number;
  startDateStr: string;
  endDateStr: string;
  dates: string[];
  isUserAssigned: boolean;
  continuesFromPrevWeek: boolean;
  continuesToNextWeek: boolean;
  color: ChantierColorTheme;
}

export interface MonthWeekDayCell extends MonthGridDay {
  missions: PlanningMission[];
}

export interface MonthWeekRow {
  weekNumber: number;
  days: MonthWeekDayCell[];
  lanes: ChantierBarSegment[][];
  overflowByCol: number[];
}

export interface MonthChantierLegendItem {
  chantier: Chantier;
  color: ChantierColorTheme;
  daysCount: number;
  isUserAssigned: boolean;
}

export const CHANTIER_COLOR_PALETTE: readonly ChantierColorTheme[] = [
  {
    id: 'foret',
    barClass:
      'bg-[#1D5C54] text-white hover:bg-[#164942] dark:bg-[#236B61] dark:text-[#EDF2F0] dark:hover:bg-[#2B7E72]',
    dotClass: 'bg-[#1D5C54] dark:bg-[#3A9A8C]',
    borderAccentClass: 'border-l-[#1D5C54] dark:border-l-[#3A9A8C]',
    ringClass: 'ring-[#1D5C54]/35 dark:ring-[#3A9A8C]/45',
  },
  {
    id: 'terracotta',
    barClass:
      'bg-[#A85536] text-white hover:bg-[#91472B] dark:bg-[#B86342] dark:text-[#FFF8F5] dark:hover:bg-[#C9714F]',
    dotClass: 'bg-[#A85536] dark:bg-[#E38D69]',
    borderAccentClass: 'border-l-[#A85536] dark:border-l-[#E38D69]',
    ringClass: 'ring-[#A85536]/35 dark:ring-[#E38D69]/45',
  },
  {
    id: 'ardoise',
    barClass:
      'bg-[#2B6CB0] text-white hover:bg-[#235994] dark:bg-[#2E6296] dark:text-[#EDF4FA] dark:hover:bg-[#3773B0]',
    dotClass: 'bg-[#2B6CB0] dark:bg-[#5A9AD8]',
    borderAccentClass: 'border-l-[#2B6CB0] dark:border-l-[#5A9AD8]',
    ringClass: 'ring-[#2B6CB0]/35 dark:ring-[#5A9AD8]/45',
  },
  {
    id: 'olive',
    barClass:
      'bg-[#4D7C46] text-white hover:bg-[#3F6839] dark:bg-[#416E3B] dark:text-[#EEF7ED] dark:hover:bg-[#4E8247]',
    dotClass: 'bg-[#4D7C46] dark:bg-[#7BB673]',
    borderAccentClass: 'border-l-[#4D7C46] dark:border-l-[#7BB673]',
    ringClass: 'ring-[#4D7C46]/35 dark:ring-[#7BB673]/45',
  },
  {
    id: 'ambre',
    barClass:
      'bg-[#9A5B10] text-white hover:bg-[#824C0C] dark:bg-[#9E6319] dark:text-[#FFFBEB] dark:hover:bg-[#B47320]',
    dotClass: 'bg-[#9A5B10] dark:bg-[#E09B3D]',
    borderAccentClass: 'border-l-[#9A5B10] dark:border-l-[#E09B3D]',
    ringClass: 'ring-[#9A5B10]/35 dark:ring-[#E09B3D]/45',
  },
  {
    id: 'prune',
    barClass:
      'bg-[#7B4B94] text-white hover:bg-[#663C7C] dark:bg-[#6F4487] dark:text-[#F7F0FA] dark:hover:bg-[#81509C]',
    dotClass: 'bg-[#7B4B94] dark:bg-[#B17ACC]',
    borderAccentClass: 'border-l-[#7B4B94] dark:border-l-[#B17ACC]',
    ringClass: 'ring-[#7B4B94]/35 dark:ring-[#B17ACC]/45',
  },
  {
    id: 'lagune',
    barClass:
      'bg-[#197485] text-white hover:bg-[#135F6D] dark:bg-[#1B6978] dark:text-[#EBFAFD] dark:hover:bg-[#227D8E]',
    dotClass: 'bg-[#197485] dark:bg-[#47ACC0]',
    borderAccentClass: 'border-l-[#197485] dark:border-l-[#47ACC0]',
    ringClass: 'ring-[#197485]/35 dark:ring-[#47ACC0]/45',
  },
];

function hashStringFNV1a(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Extrait un libellé court pour les barres étroites du calendrier mensuel
 * (ex: "Villa Laurent - Jardin Zen" -> "Villa Laurent").
 */
export function getShortChantierLabel(nomClient: string): string {
  const trimmed = nomClient.trim();
  if (!trimmed) return 'Chantier';
  const separatorIdx = trimmed.search(/\s[-–—]\s/);
  if (separatorIdx > 0) {
    return trimmed.slice(0, separatorIdx).trim();
  }
  return trimmed;
}

/**
 * Assigne de manière déterministe et sans collision (jusqu'à 7 chantiers simultanés)
 * un thème de couleur à chaque chantier fourni.
 */
export function assignChantierColors(chantiers: Chantier[]): Map<string, ChantierColorTheme> {
  const map = new Map<string, ChantierColorTheme>();
  const usedIndices = new Set<number>();
  const sorted = [...chantiers].sort((a, b) => a.id.localeCompare(b.id));

  for (const chantier of sorted) {
    const baseIndex = hashStringFNV1a(chantier.id) % CHANTIER_COLOR_PALETTE.length;
    let chosenIndex = baseIndex;

    if (usedIndices.size < CHANTIER_COLOR_PALETTE.length) {
      for (let offset = 0; offset < CHANTIER_COLOR_PALETTE.length; offset++) {
        const candidate = (baseIndex + offset) % CHANTIER_COLOR_PALETTE.length;
        if (!usedIndices.has(candidate)) {
          chosenIndex = candidate;
          usedIndices.add(candidate);
          break;
        }
      }
    }

    map.set(chantier.id, CHANTIER_COLOR_PALETTE[chosenIndex]);
  }

  return map;
}

function shiftISODate(dateStr: string, deltaDays: number): string {
  const d = parseMiddayUTC(dateStr);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return formatISODate(d);
}

/**
 * Construit les lignes hebdomadaires du mois avec segments continus multi-jours
 * empilés par pistes sans chevauchement, numéros de semaine ISO et légende du mois.
 */
export function buildMonthWeekRows(params: {
  monthGridDays: MonthGridDay[];
  getMissions: (dateStr: string) => PlanningMission[];
  maxVisibleLanes?: number;
}): {
  weeks: MonthWeekRow[];
  legend: MonthChantierLegendItem[];
} {
  const { monthGridDays, getMissions, maxVisibleLanes = 4 } = params;
  if (monthGridDays.length === 0) {
    return { weeks: [], legend: [] };
  }

  const missionsCache = new Map<string, PlanningMission[]>();
  const getCachedMissions = (dateStr: string): PlanningMission[] => {
    const existing = missionsCache.get(dateStr);
    if (existing) return existing;
    const computed = getMissions(dateStr);
    missionsCache.set(dateStr, computed);
    return computed;
  };

  const uniqueChantiersMap = new Map<string, Chantier>();
  const legendStats = new Map<
    string,
    { chantier: Chantier; daysCount: number; isUserAssigned: boolean }
  >();

  for (const day of monthGridDays) {
    const dayMissions = getCachedMissions(day.dateStr);
    for (const mission of dayMissions) {
      uniqueChantiersMap.set(mission.chantier.id, mission.chantier);
      const prev = legendStats.get(mission.chantier.id);
      if (prev) {
        prev.daysCount += 1;
        prev.isUserAssigned = prev.isUserAssigned || mission.isUserAssigned;
      } else {
        legendStats.set(mission.chantier.id, {
          chantier: mission.chantier,
          daysCount: 1,
          isUserAssigned: mission.isUserAssigned,
        });
      }
    }
  }

  const colorByChantierId = assignChantierColors(Array.from(uniqueChantiersMap.values()));

  const weeks: MonthWeekRow[] = [];

  for (let weekStart = 0; weekStart < monthGridDays.length; weekStart += 7) {
    const slice = monthGridDays.slice(weekStart, weekStart + 7);
    if (slice.length === 0) continue;

    const weekDays: MonthWeekDayCell[] = slice.map((day) => ({
      ...day,
      missions: getCachedMissions(day.dateStr),
    }));

    const weekNumber = getISOWeekNumber(parseMiddayUTC(weekDays[0].dateStr));

    // Regroupe les présences contiguës de chaque chantier sur les 7 colonnes (0..6)
    const rawSegments: ChantierBarSegment[] = [];
    const chantierIdsInWeek = new Set<string>();
    for (const wd of weekDays) {
      for (const m of wd.missions) {
        chantierIdsInWeek.add(m.chantier.id);
      }
    }

    for (const chantierId of chantierIdsInWeek) {
      let col = 0;
      while (col < weekDays.length) {
        const mission = weekDays[col].missions.find((m) => m.chantier.id === chantierId);
        if (!mission) {
          col++;
          continue;
        }

        const startCol = col;
        let endCol = col;
        const dates: string[] = [weekDays[col].dateStr];
        let isUserAssigned = mission.isUserAssigned;

        while (endCol + 1 < weekDays.length) {
          const nextMission = weekDays[endCol + 1].missions.find(
            (m) => m.chantier.id === chantierId
          );
          if (!nextMission) break;
          endCol++;
          dates.push(weekDays[endCol].dateStr);
          isUserAssigned = isUserAssigned || nextMission.isUserAssigned;
        }

        let continuesFromPrevWeek = false;
        if (startCol === 0) {
          const prevDayStr = shiftISODate(weekDays[0].dateStr, -1);
          continuesFromPrevWeek = getCachedMissions(prevDayStr).some(
            (m) => m.chantier.id === chantierId
          );
        }

        let continuesToNextWeek = false;
        if (endCol === weekDays.length - 1) {
          const nextDayStr = shiftISODate(weekDays[endCol].dateStr, 1);
          continuesToNextWeek = getCachedMissions(nextDayStr).some(
            (m) => m.chantier.id === chantierId
          );
        }

        rawSegments.push({
          chantier: mission.chantier,
          startCol,
          endCol,
          span: endCol - startCol + 1,
          startDateStr: weekDays[startCol].dateStr,
          endDateStr: weekDays[endCol].dateStr,
          dates,
          isUserAssigned,
          continuesFromPrevWeek,
          continuesToNextWeek,
          color: colorByChantierId.get(chantierId) ?? CHANTIER_COLOR_PALETTE[0],
        });

        col = endCol + 1;
      }
    }

    // Tri : début le plus tôt -> durée la plus longue -> mission personnelle -> ordre alphabétique
    rawSegments.sort((a, b) => {
      if (a.startCol !== b.startCol) return a.startCol - b.startCol;
      if (a.span !== b.span) return b.span - a.span;
      if (a.isUserAssigned !== b.isUserAssigned) return a.isUserAssigned ? -1 : 1;
      return a.chantier.nom_client.localeCompare(b.chantier.nom_client, 'fr');
    });

    // Empilement glouton par pistes sans chevauchement
    const allLanes: ChantierBarSegment[][] = [];
    for (const seg of rawSegments) {
      let placed = false;
      for (const lane of allLanes) {
        const hasOverlap = lane.some(
          (existing) => !(seg.endCol < existing.startCol || seg.startCol > existing.endCol)
        );
        if (!hasOverlap) {
          lane.push(seg);
          placed = true;
          break;
        }
      }
      if (!placed) {
        allLanes.push([seg]);
      }
    }

    const overflowByCol = Array<number>(weekDays.length).fill(0);
    let visibleLanes = allLanes;
    if (allLanes.length > maxVisibleLanes) {
      // Garde maxVisibleLanes - 1 pistes visibles + 1 ligne réservée aux compteurs +N
      const cap = Math.max(1, maxVisibleLanes - 1);
      visibleLanes = allLanes.slice(0, cap);
      const hiddenLanes = allLanes.slice(cap);
      for (const lane of hiddenLanes) {
        for (const seg of lane) {
          for (let c = seg.startCol; c <= seg.endCol; c++) {
            overflowByCol[c] += 1;
          }
        }
      }
    }

    weeks.push({
      weekNumber,
      days: weekDays,
      lanes: visibleLanes,
      overflowByCol,
    });
  }

  const legend: MonthChantierLegendItem[] = Array.from(legendStats.values())
    .map((entry) => ({
      chantier: entry.chantier,
      color: colorByChantierId.get(entry.chantier.id) ?? CHANTIER_COLOR_PALETTE[0],
      daysCount: entry.daysCount,
      isUserAssigned: entry.isUserAssigned,
    }))
    .sort((a, b) => {
      if (b.daysCount !== a.daysCount) return b.daysCount - a.daysCount;
      return a.chantier.nom_client.localeCompare(b.chantier.nom_client, 'fr');
    });

  return { weeks, legend };
}
