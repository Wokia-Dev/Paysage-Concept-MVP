import type { Affectation, Chantier, PointageLocal, Profile } from '../types/database';
import { getTodayDateString } from './dates.ts';
import { formatHours } from './hours.ts';

export type AnomalyType =
  | 'missing_pointage'
  | 'excessive_hours'
  | 'chantier_mismatch'
  | 'unassigned_pointage';

export type AnomalySeverity = 'high' | 'medium' | 'low';

export interface AdminAnomalyItem {
  id: string;
  type: AnomalyType;
  severity: AnomalySeverity;
  date: string;
  profile: Profile;
  chantier: Chantier | null;
  expectedChantiers: Chantier[];
  pointage: PointageLocal | null;
  title: string;
  description: string;
  canQuickFix: boolean;
  quickFixKind?: 'create_default_pointage' | 'align_chantier';
  quickFixLabel?: string;
  suggestedChantierId?: string | null;
}

export interface DetectAnomaliesParams {
  profiles: Profile[];
  chantiers: Chantier[];
  affectations: Affectation[];
  pointages: PointageLocal[];
  startDate: string;
  endDate: string;
  todayStr?: string;
  excessiveDailyThreshold?: number;
}

/**
 * Détecte les anomalies et oublis de pointage sur une période donnée (jusqu'à todayStr inclus).
 */
export function detectAdminAnomalies(params: DetectAnomaliesParams): AdminAnomalyItem[] {
  const {
    profiles,
    chantiers,
    affectations,
    pointages,
    startDate,
    endDate,
    todayStr = getTodayDateString(0),
    excessiveDailyThreshold = 10,
  } = params;

  const effectiveEnd = endDate && endDate < todayStr ? endDate : todayStr;
  if (startDate && effectiveEnd < startDate) {
    return [];
  }

  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const chantierMap = new Map(chantiers.map((c) => [c.id, c]));

  const pointageByKey = new Map<string, PointageLocal>();
  for (const pt of pointages) {
    if (startDate && pt.date < startDate) continue;
    if (pt.date > effectiveEnd) continue;
    pointageByKey.set(`${pt.profile_id}::${pt.date}`, pt);
  }

  // Regroupe les affectations par (profile_id, date)
  const affsByKey = new Map<string, Affectation[]>();
  for (const aff of affectations) {
    if (startDate && aff.date_intervention < startDate) continue;
    if (aff.date_intervention > effectiveEnd) continue;
    const key = `${aff.profile_id}::${aff.date_intervention}`;
    const list = affsByKey.get(key) ?? [];
    list.push(aff);
    affsByKey.set(key, list);
  }

  const anomalies: AdminAnomalyItem[] = [];

  // 1. Oublis de pointage et écarts de chantier à partir des affectations passées/du jour
  for (const [key, dayAffs] of affsByKey.entries()) {
    const [profileId, dateStr] = key.split('::');
    const prof = profileMap.get(profileId);
    if (!prof || prof.is_active === false) continue;

    const pt = pointageByKey.get(key) ?? null;
    const expectedChantiers = dayAffs
      .map((a) => chantierMap.get(a.chantier_id))
      .filter((c): c is Chantier => Boolean(c));
    const primaryChantier = expectedChantiers[0] ?? null;

    if (!pt || (Number(pt.heures_totales) || 0) <= 0) {
      anomalies.push({
        id: `missing::${key}`,
        type: 'missing_pointage',
        severity: 'high',
        date: dateStr,
        profile: prof,
        chantier: primaryChantier,
        expectedChantiers,
        pointage: pt,
        title: 'Oubli de pointage',
        description: `${prof.prenom} ${prof.nom} était affecté(e) sur ${
          primaryChantier ? primaryChantier.nom_client : 'un chantier'
        } mais n'a saisi aucune heure.`,
        canQuickFix: true,
        quickFixKind: 'create_default_pointage',
        quickFixLabel: 'Saisir 7h00 (08h-15h30)',
        suggestedChantierId: primaryChantier?.id ?? dayAffs[0]?.chantier_id ?? null,
      });
      continue;
    }

    const expectedIds = new Set(dayAffs.map((a) => a.chantier_id));
    if (!pt.chantier_id || !expectedIds.has(pt.chantier_id)) {
      const actualChantier = pt.chantier_id ? chantierMap.get(pt.chantier_id) ?? null : null;
      const canAlign = expectedIds.size === 1 && Boolean(primaryChantier);
      anomalies.push({
        id: `mismatch::${key}`,
        type: 'chantier_mismatch',
        severity: 'medium',
        date: dateStr,
        profile: prof,
        chantier: actualChantier,
        expectedChantiers,
        pointage: pt,
        title: 'Écart chantier / planning',
        description: pt.chantier_id
          ? `Pointé sur « ${actualChantier?.nom_client || 'Autre chantier'} » alors que le planning prévoyait « ${
              expectedChantiers.map((c) => c.nom_client).join(', ') || 'Chantier'
            } ».`
          : `Pointage enregistré sans chantier alors qu'une affectation existe sur « ${
              primaryChantier?.nom_client || 'Chantier'
            } ».`,
        canQuickFix: canAlign,
        quickFixKind: canAlign ? 'align_chantier' : undefined,
        quickFixLabel: canAlign ? `Aligner sur ${primaryChantier?.nom_client}` : undefined,
        suggestedChantierId: primaryChantier?.id ?? null,
      });
    }
  }

  // 2. Journées > seuil (10h) et pointages hors planning
  for (const [key, pt] of pointageByKey.entries()) {
    const prof = profileMap.get(pt.profile_id);
    if (!prof) continue;

    const total = Number(pt.heures_totales) || 0;
    const ch = pt.chantier_id ? chantierMap.get(pt.chantier_id) ?? null : null;

    if (total > excessiveDailyThreshold) {
      anomalies.push({
        id: `excessive::${key}`,
        type: 'excessive_hours',
        severity: 'high',
        date: pt.date,
        profile: prof,
        chantier: ch,
        expectedChantiers: [],
        pointage: pt,
        title: `Journée > ${excessiveDailyThreshold}h (${formatHours(total)})`,
        description: `${prof.prenom} ${prof.nom} a déclaré ${formatHours(
          total
        )} le ${pt.date} (dépassement du seuil journalier de ${excessiveDailyThreshold}h).`,
        canQuickFix: false,
      });
    }

    if (total > 0 && !affsByKey.has(key)) {
      anomalies.push({
        id: `unassigned::${key}`,
        type: 'unassigned_pointage',
        severity: 'low',
        date: pt.date,
        profile: prof,
        chantier: ch,
        expectedChantiers: [],
        pointage: pt,
        title: 'Pointage hors affectation',
        description: `${prof.prenom} ${prof.nom} a déclaré ${formatHours(
          total
        )} sans affectation enregistrée au planning ce jour-là.`,
        canQuickFix: false,
      });
    }
  }

  const severityWeight: Record<AnomalySeverity, number> = { high: 0, medium: 1, low: 2 };
  return anomalies.sort(
    (a, b) =>
      severityWeight[a.severity] - severityWeight[b.severity] ||
      b.date.localeCompare(a.date) ||
      a.profile.nom.localeCompare(b.profile.nom)
  );
}
