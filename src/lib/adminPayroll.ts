import type { Affectation, Chantier, PointageLocal, Profile } from '../types/database';
import {
  buildEmployeeHoursReport,
  round2,
  type WeeklyContractBreakdown,
} from './adminHours.ts';
import { getAdminRoleLabel, getDefaultContractHours } from './adminUtils.ts';
import { formatFrenchMonthYear, formatISODate, parseMiddayUTC } from './dates.ts';
import { calculateNormalHours } from './hours.ts';

export interface PayrollDayRow {
  date: string;
  dayLabel: string;
  isWeekend: boolean;
  assignedChantierName: string;
  pointageChantierName: string;
  heureDebut: string;
  heureFin: string;
  tempsPause: number;
  heuresNormales: number;
  heuresSup: number;
  heuresTotales: number;
}

export interface EmployeePayrollSheet {
  profile: Profile;
  roleLabel: string;
  contractWeeklyHours: number;
  year: number;
  month: number; // 1..12
  monthLabel: string;
  startDate: string;
  endDate: string;
  days: PayrollDayRow[];
  weeklyBreakdown: WeeklyContractBreakdown[];
  workedDaysCount: number;
  totalHours: number;
  totalPause: number;
  declaredNormalHours: number;
  declaredOvertimeHours: number;
  contractNormalHours: number;
  contractOvertime25: number;
  contractOvertime50: number;
}

/**
 * Construit la fiche récapitulative mensuelle prête à imprimer / exporter en PDF pour la paie.
 */
export function buildEmployeePayrollSheet(params: {
  profile: Profile;
  year: number;
  month: number; // 1..12
  pointages: PointageLocal[];
  chantiers: Chantier[];
  affectations: Affectation[];
}): EmployeePayrollSheet {
  const { profile, year, month, pointages, chantiers, affectations } = params;
  const firstDay = new Date(Date.UTC(year, month - 1, 1, 12));
  const lastDay = new Date(Date.UTC(year, month, 0, 12));
  const daysInMonth = lastDay.getUTCDate();

  const startDate = formatISODate(firstDay);
  const endDate = formatISODate(lastDay);
  const monthLabel = formatFrenchMonthYear(firstDay, 'UTC');

  const chantierMap = new Map(chantiers.map((c) => [c.id, c.nom_client]));
  const pointageByDate = new Map(
    pointages
      .filter((pt) => pt.profile_id === profile.id && pt.date >= startDate && pt.date <= endDate)
      .map((pt) => [pt.date, pt])
  );

  const affByDate = new Map<string, string[]>();
  for (const aff of affectations) {
    if (
      aff.profile_id === profile.id &&
      aff.date_intervention >= startDate &&
      aff.date_intervention <= endDate
    ) {
      const list = affByDate.get(aff.date_intervention) ?? [];
      const chName = chantierMap.get(aff.chantier_id) || 'Chantier';
      if (!list.includes(chName)) list.push(chName);
      affByDate.set(aff.date_intervention, list);
    }
  }

  const days: PayrollDayRow[] = [];
  for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
    const cur = new Date(Date.UTC(year, month - 1, dayNum, 12));
    const dateStr = formatISODate(cur);
    const utcDay = cur.getUTCDay();
    const isWeekend = utcDay === 0 || utcDay === 6;

    const weekdayShort = new Intl.DateTimeFormat('fr-FR', {
      weekday: 'short',
      timeZone: 'UTC',
    })
      .format(cur)
      .replace('.', '');
    const dayLabel = `${weekdayShort.charAt(0).toUpperCase() + weekdayShort.slice(1)} ${String(
      dayNum
    ).padStart(2, '0')}/${String(month).padStart(2, '0')}`;

    const pt = pointageByDate.get(dateStr);
    const tot = pt ? Number(pt.heures_totales) || 0 : 0;
    const sup = pt ? Math.min(tot, Math.max(0, Number(pt.heures_sup) || 0)) : 0;
    const norm = calculateNormalHours(tot, sup);
    const pause = pt ? Number(pt.temps_pause) || 0 : 0;

    days.push({
      date: dateStr,
      dayLabel,
      isWeekend,
      assignedChantierName: (affByDate.get(dateStr) ?? []).join(', ') || '—',
      pointageChantierName: pt?.chantier_id ? chantierMap.get(pt.chantier_id) || 'Chantier' : '—',
      heureDebut: pt?.heure_debut ? pt.heure_debut.slice(0, 5) : '—',
      heureFin: pt?.heure_fin ? pt.heure_fin.slice(0, 5) : '—',
      tempsPause: round2(pause),
      heuresNormales: round2(norm),
      heuresSup: round2(sup),
      heuresTotales: round2(tot),
    });
  }

  const report = buildEmployeeHoursReport({
    profiles: [profile],
    pointages,
    filter: {
      startDate,
      endDate,
      roles: [],
      chantierIds: [],
      profileIds: [profile.id],
      accountStatus: 'all',
    },
  });

  const row = report.rows[0];
  const contractWeeklyHours = getDefaultContractHours(profile.heures_contrat_hebdo);

  return {
    profile,
    roleLabel: getAdminRoleLabel(profile.role),
    contractWeeklyHours,
    year,
    month,
    monthLabel,
    startDate,
    endDate,
    days,
    weeklyBreakdown: row?.weeklyBreakdown ?? [],
    workedDaysCount: row?.workedDaysCount ?? 0,
    totalHours: row?.totalHours ?? 0,
    totalPause: row?.totalPause ?? 0,
    declaredNormalHours: row?.declaredNormalHours ?? 0,
    declaredOvertimeHours: row?.declaredOvertimeHours ?? 0,
    contractNormalHours: row?.contractNormalHours ?? 0,
    contractOvertime25: row?.contractOvertime25 ?? 0,
    contractOvertime50: row?.contractOvertime50 ?? 0,
  };
}

export function getMonthOptionsForSelector(): Array<{ year: number; month: number; label: string }> {
  const now = new Date();
  const options: Array<{ year: number; month: number; label: string }> = [];
  for (let offset = 0; offset < 12; offset++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1, 12));
    options.push({
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      label: formatFrenchMonthYear(parseMiddayUTC(formatISODate(d)), 'UTC'),
    });
  }
  return options;
}
