import type { Chantier, PointageLocal, Profile, UserRole } from '../types/database';
import { getDefaultContractHours } from './adminUtils.ts';
import {
  formatISODate,
  getISOWeekNumber,
  getTodayDateString,
  getWeekMonday,
  parseMiddayUTC,
} from './dates.ts';
import { calculateNormalHours } from './hours.ts';

export type HoursCalculationMode = 'declared' | 'contract_weekly';
export type AccountFilterMode = 'all' | 'active' | 'archived';
export type AdminPeriodPreset =
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'custom';

export interface AdminHoursFilter {
  startDate: string;
  endDate: string;
  roles: UserRole[];
  chantierIds: string[];
  profileIds: string[];
  accountStatus: AccountFilterMode;
}

export interface WeeklyContractBreakdown {
  weekKey: string; // Lundi YYYY-MM-DD
  weekNumber: number;
  weekLabel: string;
  contractHours: number;
  totalHours: number;
  normalHours: number;
  overtimeTotal: number;
  overtime25: number;
  overtime50: number;
  declaredNormalHours: number;
  declaredOvertimeHours: number;
  pauseHours: number;
  workedDays: number;
  deltaVsContract: number;
}

export interface EmployeeHoursReportRow {
  profile: Profile;
  contractWeeklyHours: number;
  workedDaysCount: number;
  totalHours: number;
  totalPause: number;
  declaredNormalHours: number;
  declaredOvertimeHours: number;
  contractNormalHours: number;
  contractOvertime25: number;
  contractOvertime50: number;
  contractOvertimeTotal: number;
  weeklyBreakdown: WeeklyContractBreakdown[];
}

export interface ChantierHoursReportRow {
  chantier: Chantier | null;
  chantierId: string;
  nomClient: string;
  statut: string;
  totalHours: number;
  normalHours: number;
  declaredOvertimeHours: number;
  totalPause: number;
  workersCount: number;
  daysCount: number;
  pointagesCount: number;
}

export interface DailyHoursChartPoint {
  date: string;
  label: string;
  totalHours: number;
  normalHours: number;
  overtimeHours: number;
}

export interface WeeklyHoursChartPoint {
  weekKey: string;
  label: string;
  totalHours: number;
  normalHours: number;
  overtime25: number;
  overtime50: number;
  declaredNormalHours: number;
  declaredOvertime: number;
}

export interface AdminHoursGlobalSummary {
  totalHours: number;
  totalPause: number;
  declaredNormalHours: number;
  declaredOvertimeHours: number;
  contractNormalHours: number;
  contractOvertime25: number;
  contractOvertime50: number;
  contractOvertimeTotal: number;
  workersCount: number;
  pointagesCount: number;
}

export function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

/**
 * Calcule les bornes YYYY-MM-DD pour un preset de période donné.
 */
export function resolveAdminPeriodPreset(
  preset: AdminPeriodPreset,
  todayStr = getTodayDateString(0)
): { startDate: string; endDate: string } {
  const todayObj = parseMiddayUTC(todayStr);

  if (preset === 'this_week') {
    const monday = getWeekMonday(todayObj);
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);
    return { startDate: formatISODate(monday), endDate: formatISODate(sunday) };
  }

  if (preset === 'last_week') {
    const monday = getWeekMonday(todayObj);
    monday.setUTCDate(monday.getUTCDate() - 7);
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);
    return { startDate: formatISODate(monday), endDate: formatISODate(sunday) };
  }

  if (preset === 'last_month') {
    const first = new Date(Date.UTC(todayObj.getUTCFullYear(), todayObj.getUTCMonth() - 1, 1, 12));
    const last = new Date(Date.UTC(todayObj.getUTCFullYear(), todayObj.getUTCMonth(), 0, 12));
    return { startDate: formatISODate(first), endDate: formatISODate(last) };
  }

  // this_month ou fallback
  const first = new Date(Date.UTC(todayObj.getUTCFullYear(), todayObj.getUTCMonth(), 1, 12));
  const last = new Date(Date.UTC(todayObj.getUTCFullYear(), todayObj.getUTCMonth() + 1, 0, 12));
  return { startDate: formatISODate(first), endDate: formatISODate(last) };
}

/**
 * Calcule la ventilation hebdomadaire d'un total d'heures par rapport au contrat hebdomadaire
 * avec tranches françaises +25% (jusqu'à 43h si contrat >= 35h, ou +8h pour temps partiel) et +50% au-delà.
 * Garantit l'invariant : normalHours + overtime25 + overtime50 === totalHours (à 0.01 près).
 */
export function computeWeeklyContractTiers(
  weekTotalHours: number,
  contractWeeklyHours: number
): {
  normalHours: number;
  overtimeTotal: number;
  overtime25: number;
  overtime50: number;
  deltaVsContract: number;
} {
  const total = round2(Math.max(0, Number.isFinite(weekTotalHours) ? weekTotalHours : 0));
  const contract = getDefaultContractHours(contractWeeklyHours);

  const normalHours = round2(Math.min(total, contract));
  const overtimeTotal = round2(Math.max(0, total - normalHours));

  // Tranche +25% :
  // - Pour un 35h : 35h -> 43h (8h max à +25%), >43h à +50%
  // - Pour un 39h : 39h -> 43h (4h max à +25%), >43h à +50%
  // - Pour un >= 43h : 0h à +25%, tout dépassement à +50%
  // - Pour un temps partiel < 35h : jusqu'à +8h au-dessus du contrat à +25%, puis +50%
  let tier25Cap: number;
  if (contract >= 43) {
    tier25Cap = 0;
  } else if (contract >= 35) {
    tier25Cap = round2(43 - contract);
  } else {
    tier25Cap = 8;
  }

  const overtime25 = round2(Math.min(overtimeTotal, tier25Cap));
  const overtime50 = round2(Math.max(0, overtimeTotal - overtime25));
  const deltaVsContract = round2(total - contract);

  return {
    normalHours,
    overtimeTotal,
    overtime25,
    overtime50,
    deltaVsContract,
  };
}

/**
 * Filtre les profils selon les filtres dynamiques (rôles, sélection multi-salariés, actif/archivé).
 */
export function filterAdminProfiles(
  profiles: Profile[],
  filter: Pick<AdminHoursFilter, 'roles' | 'profileIds' | 'accountStatus'>
): Profile[] {
  const roleSet = filter.roles.length > 0 ? new Set(filter.roles) : null;
  const profileSet = filter.profileIds.length > 0 ? new Set(filter.profileIds) : null;

  return profiles.filter((p) => {
    if (filter.accountStatus === 'active' && p.is_active === false) return false;
    if (filter.accountStatus === 'archived' && p.is_active !== false) return false;
    if (roleSet && !roleSet.has(p.role)) return false;
    if (profileSet && !profileSet.has(p.id)) return false;
    return true;
  });
}

/**
 * Filtre les pointages selon la période, les profils retenus et les chantiers sélectionnés.
 */
export function filterAdminPointages(
  pointages: PointageLocal[],
  filter: AdminHoursFilter,
  allowedProfileIds: Set<string>
): PointageLocal[] {
  const chantierSet = filter.chantierIds.length > 0 ? new Set(filter.chantierIds) : null;

  return pointages.filter((pt) => {
    if (!allowedProfileIds.has(pt.profile_id)) return false;
    if (filter.startDate && pt.date < filter.startDate) return false;
    if (filter.endDate && pt.date > filter.endDate) return false;
    if (chantierSet) {
      if (!pt.chantier_id || !chantierSet.has(pt.chantier_id)) return false;
    }
    return true;
  });
}

/**
 * Calcule le rapport complet par salarié (cumul déclaratif + ventilation hebdo contrat +25%/+50%).
 */
export function buildEmployeeHoursReport(params: {
  profiles: Profile[];
  pointages: PointageLocal[];
  filter: AdminHoursFilter;
}): {
  rows: EmployeeHoursReportRow[];
  filteredProfiles: Profile[];
  filteredPointages: PointageLocal[];
  summary: AdminHoursGlobalSummary;
} {
  const { profiles, pointages, filter } = params;
  const filteredProfiles = filterAdminProfiles(profiles, filter);
  const allowedProfileIds = new Set(filteredProfiles.map((p) => p.id));
  const filteredPointages = filterAdminPointages(pointages, filter, allowedProfileIds);

  const pointagesByProfile = new Map<string, PointageLocal[]>();
  for (const pt of filteredPointages) {
    const arr = pointagesByProfile.get(pt.profile_id) ?? [];
    arr.push(pt);
    pointagesByProfile.set(pt.profile_id, arr);
  }

  const rows: EmployeeHoursReportRow[] = filteredProfiles.map((prof) => {
    const pts = pointagesByProfile.get(prof.id) ?? [];
    const contractWeeklyHours = getDefaultContractHours(prof.heures_contrat_hebdo);

    let totalHours = 0;
    let totalPause = 0;
    let declaredNormalHours = 0;
    let declaredOvertimeHours = 0;
    let workedDaysCount = 0;

    const weekMap = new Map<string, PointageLocal[]>();

    for (const pt of pts) {
      const tot = Number(pt.heures_totales) || 0;
      const pause = Number(pt.temps_pause) || 0;
      const sup = Math.min(tot, Math.max(0, Number(pt.heures_sup) || 0));
      const norm = calculateNormalHours(tot, sup);

      totalHours += tot;
      totalPause += pause;
      declaredNormalHours += norm;
      declaredOvertimeHours += sup;
      if (tot > 0) workedDaysCount++;

      const monday = getWeekMonday(parseMiddayUTC(pt.date));
      const weekKey = formatISODate(monday);
      const list = weekMap.get(weekKey) ?? [];
      list.push(pt);
      weekMap.set(weekKey, list);
    }

    const sortedWeekKeys = Array.from(weekMap.keys()).sort();
    let contractNormalHours = 0;
    let contractOvertime25 = 0;
    let contractOvertime50 = 0;
    let contractOvertimeTotal = 0;

    const weeklyBreakdown: WeeklyContractBreakdown[] = sortedWeekKeys.map((weekKey) => {
      const weekPts = weekMap.get(weekKey) ?? [];
      const monday = parseMiddayUTC(weekKey);
      const weekNumber = getISOWeekNumber(monday);
      const sunday = new Date(monday);
      sunday.setUTCDate(monday.getUTCDate() + 6);

      const weekTotal = round2(
        weekPts.reduce((acc, p) => acc + (Number(p.heures_totales) || 0), 0)
      );
      const weekPause = round2(
        weekPts.reduce((acc, p) => acc + (Number(p.temps_pause) || 0), 0)
      );
      let weekDeclaredNormal = 0;
      let weekDeclaredSup = 0;
      for (const wp of weekPts) {
        const wTot = Number(wp.heures_totales) || 0;
        const wSup = Math.min(wTot, Math.max(0, Number(wp.heures_sup) || 0));
        weekDeclaredSup += wSup;
        weekDeclaredNormal += calculateNormalHours(wTot, wSup);
      }
      const weekDays = weekPts.filter((p) => (Number(p.heures_totales) || 0) > 0).length;

      const tiers = computeWeeklyContractTiers(weekTotal, contractWeeklyHours);
      contractNormalHours += tiers.normalHours;
      contractOvertime25 += tiers.overtime25;
      contractOvertime50 += tiers.overtime50;
      contractOvertimeTotal += tiers.overtimeTotal;

      return {
        weekKey,
        weekNumber,
        weekLabel: `S${String(weekNumber).padStart(2, '0')} (${weekKey.slice(5)} → ${formatISODate(sunday).slice(5)})`,
        contractHours: contractWeeklyHours,
        totalHours: weekTotal,
        normalHours: tiers.normalHours,
        overtimeTotal: tiers.overtimeTotal,
        overtime25: tiers.overtime25,
        overtime50: tiers.overtime50,
        declaredNormalHours: round2(weekDeclaredNormal),
        declaredOvertimeHours: round2(weekDeclaredSup),
        pauseHours: weekPause,
        workedDays: weekDays,
        deltaVsContract: tiers.deltaVsContract,
      };
    });

    return {
      profile: prof,
      contractWeeklyHours,
      workedDaysCount,
      totalHours: round2(totalHours),
      totalPause: round2(totalPause),
      declaredNormalHours: round2(declaredNormalHours),
      declaredOvertimeHours: round2(declaredOvertimeHours),
      contractNormalHours: round2(contractNormalHours),
      contractOvertime25: round2(contractOvertime25),
      contractOvertime50: round2(contractOvertime50),
      contractOvertimeTotal: round2(contractOvertimeTotal),
      weeklyBreakdown,
    };
  });

  rows.sort((a, b) => b.totalHours - a.totalHours || a.profile.nom.localeCompare(b.profile.nom));

  const summary = rows.reduce<AdminHoursGlobalSummary>(
    (acc, r) => {
      acc.totalHours = round2(acc.totalHours + r.totalHours);
      acc.totalPause = round2(acc.totalPause + r.totalPause);
      acc.declaredNormalHours = round2(acc.declaredNormalHours + r.declaredNormalHours);
      acc.declaredOvertimeHours = round2(acc.declaredOvertimeHours + r.declaredOvertimeHours);
      acc.contractNormalHours = round2(acc.contractNormalHours + r.contractNormalHours);
      acc.contractOvertime25 = round2(acc.contractOvertime25 + r.contractOvertime25);
      acc.contractOvertime50 = round2(acc.contractOvertime50 + r.contractOvertime50);
      acc.contractOvertimeTotal = round2(acc.contractOvertimeTotal + r.contractOvertimeTotal);
      return acc;
    },
    {
      totalHours: 0,
      totalPause: 0,
      declaredNormalHours: 0,
      declaredOvertimeHours: 0,
      contractNormalHours: 0,
      contractOvertime25: 0,
      contractOvertime50: 0,
      contractOvertimeTotal: 0,
      workersCount: rows.filter((r) => r.totalHours > 0).length,
      pointagesCount: filteredPointages.length,
    }
  );

  return { rows, filteredProfiles, filteredPointages, summary };
}

/**
 * Agrège les heures consommées par chantier sur une liste filtrée de pointages.
 */
export function buildChantierHoursReport(
  pointages: PointageLocal[],
  chantiers: Chantier[]
): ChantierHoursReportRow[] {
  const chantierMap = new Map(chantiers.map((c) => [c.id, c]));
  const grouped = new Map<
    string,
    {
      totalHours: number;
      normalHours: number;
      declaredOvertimeHours: number;
      totalPause: number;
      workers: Set<string>;
      days: Set<string>;
      count: number;
    }
  >();

  for (const pt of pointages) {
    const key = pt.chantier_id || '__none__';
    const cur = grouped.get(key) ?? {
      totalHours: 0,
      normalHours: 0,
      declaredOvertimeHours: 0,
      totalPause: 0,
      workers: new Set<string>(),
      days: new Set<string>(),
      count: 0,
    };

    const tot = Number(pt.heures_totales) || 0;
    const sup = Math.min(tot, Math.max(0, Number(pt.heures_sup) || 0));
    const norm = calculateNormalHours(tot, sup);
    const pause = Number(pt.temps_pause) || 0;

    cur.totalHours += tot;
    cur.normalHours += norm;
    cur.declaredOvertimeHours += sup;
    cur.totalPause += pause;
    if (tot > 0) {
      cur.workers.add(pt.profile_id);
      cur.days.add(pt.date);
    }
    cur.count += 1;
    grouped.set(key, cur);
  }

  const rows: ChantierHoursReportRow[] = [];
  for (const [key, stats] of grouped.entries()) {
    const ch = key === '__none__' ? null : chantierMap.get(key) ?? null;
    rows.push({
      chantier: ch,
      chantierId: key,
      nomClient: ch ? ch.nom_client : 'Sans chantier rattaché',
      statut: ch ? ch.statut : 'aucun',
      totalHours: round2(stats.totalHours),
      normalHours: round2(stats.normalHours),
      declaredOvertimeHours: round2(stats.declaredOvertimeHours),
      totalPause: round2(stats.totalPause),
      workersCount: stats.workers.size,
      daysCount: stats.days.size,
      pointagesCount: stats.count,
    });
  }

  return rows.sort((a, b) => b.totalHours - a.totalHours || a.nomClient.localeCompare(b.nomClient));
}

/**
 * Construit la série chronologique journalière (Normal vs Sup) entre startDate et endDate.
 */
export function buildDailyHoursSeries(
  pointages: PointageLocal[],
  startDate: string,
  endDate: string
): DailyHoursChartPoint[] {
  if (!startDate || !endDate || startDate > endDate) return [];

  const map = new Map<string, { total: number; normal: number; sup: number }>();
  for (const pt of pointages) {
    const tot = Number(pt.heures_totales) || 0;
    const sup = Math.min(tot, Math.max(0, Number(pt.heures_sup) || 0));
    const norm = calculateNormalHours(tot, sup);
    const cur = map.get(pt.date) ?? { total: 0, normal: 0, sup: 0 };
    cur.total += tot;
    cur.normal += norm;
    cur.sup += sup;
    map.set(pt.date, cur);
  }

  const result: DailyHoursChartPoint[] = [];
  const cursor = parseMiddayUTC(startDate);
  const endObj = parseMiddayUTC(endDate);
  let guard = 0;

  while (cursor.getTime() <= endObj.getTime() && guard < 366) {
    const iso = formatISODate(cursor);
    const entry = map.get(iso);
    const label = `${String(cursor.getUTCDate()).padStart(2, '0')}/${String(
      cursor.getUTCMonth() + 1
    ).padStart(2, '0')}`;
    result.push({
      date: iso,
      label,
      totalHours: round2(entry?.total ?? 0),
      normalHours: round2(entry?.normal ?? 0),
      overtimeHours: round2(entry?.sup ?? 0),
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard += 1;
  }

  return result;
}

/**
 * Construit la série hebdomadaire agrégée depuis le rapport des salariés.
 */
export function buildWeeklyHoursSeries(rows: EmployeeHoursReportRow[]): WeeklyHoursChartPoint[] {
  const weekMap = new Map<
    string,
    {
      weekNumber: number;
      total: number;
      normal: number;
      ov25: number;
      ov50: number;
      declaredNormal: number;
      declaredSup: number;
    }
  >();

  for (const r of rows) {
    for (const w of r.weeklyBreakdown) {
      const cur = weekMap.get(w.weekKey) ?? {
        weekNumber: w.weekNumber,
        total: 0,
        normal: 0,
        ov25: 0,
        ov50: 0,
        declaredNormal: 0,
        declaredSup: 0,
      };
      cur.total += w.totalHours;
      cur.normal += w.normalHours;
      cur.ov25 += w.overtime25;
      cur.ov50 += w.overtime50;
      cur.declaredNormal += w.declaredNormalHours;
      cur.declaredSup += w.declaredOvertimeHours;
      weekMap.set(w.weekKey, cur);
    }
  }

  return Array.from(weekMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekKey, stats]) => ({
      weekKey,
      label: `S${String(stats.weekNumber).padStart(2, '0')}`,
      totalHours: round2(stats.total),
      normalHours: round2(stats.normal),
      overtime25: round2(stats.ov25),
      overtime50: round2(stats.ov50),
      declaredNormalHours: round2(stats.declaredNormal),
      declaredOvertime: round2(stats.declaredSup),
    }));
}
