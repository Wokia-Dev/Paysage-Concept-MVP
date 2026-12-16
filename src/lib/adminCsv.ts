import type { Chantier, PointageLocal, Profile } from '../types/database';
import type { AdminAnomalyItem } from './adminAnomalies.ts';
import type { ChantierHoursReportRow, EmployeeHoursReportRow } from './adminHours.ts';
import { getAdminRoleLabel } from './adminUtils.ts';
import { getStatusBadge } from './formatters.ts';
import { calculateNormalHours } from './hours.ts';

const CSV_DELIMITER = ';';
const UTF8_BOM = '\uFEFF';

/**
 * Formate un nombre décimal au format Excel français (virgule décimale).
 */
export function formatFrenchCsvNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toFixed(2).replace('.', ',');
}

/**
 * Échappe une cellule texte pour CSV Excel FR tout en neutralisant l'injection de formules (=, +, -, @).
 */
export function escapeCsvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number') {
    return formatFrenchCsvNumber(raw);
  }
  let text = String(raw);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[;"\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildCsvDocument(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(CSV_DELIMITER);
  const bodyLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(CSV_DELIMITER));
  return `${UTF8_BOM}${[headerLine, ...bodyLines].join('\r\n')}`;
}

export function exportPointagesCsv(
  pointages: PointageLocal[],
  profiles: Profile[],
  chantiers: Chantier[]
): string {
  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const chantierMap = new Map(chantiers.map((c) => [c.id, c]));

  const sorted = [...pointages].sort(
    (a, b) => b.date.localeCompare(a.date) || a.profile_id.localeCompare(b.profile_id)
  );

  const headers = [
    'Date',
    'Salarié',
    'Rôle',
    'Statut compte',
    'Chantier',
    'Heure début',
    'Heure fin',
    'Pause (h)',
    'Heures normales (h)',
    'Heures sup déclarées (h)',
    'Heures totales (h)',
    'Synchronisation',
  ];

  const rows = sorted.map((pt) => {
    const prof = profileMap.get(pt.profile_id);
    const ch = pt.chantier_id ? chantierMap.get(pt.chantier_id) : undefined;
    const tot = Number(pt.heures_totales) || 0;
    const sup = Math.min(tot, Math.max(0, Number(pt.heures_sup) || 0));
    const norm = calculateNormalHours(tot, sup);

    return [
      pt.date,
      prof ? `${prof.prenom} ${prof.nom}` : 'Salarié inconnu',
      prof ? getAdminRoleLabel(prof.role) : '',
      prof?.is_active === false ? 'Archivé' : 'Actif',
      ch ? ch.nom_client : 'Sans chantier',
      pt.heure_debut || '',
      pt.heure_fin || '',
      Number(pt.temps_pause) || 0,
      norm,
      sup,
      tot,
      pt.synced ? 'Synchronisé' : 'Local en attente',
    ];
  });

  return buildCsvDocument(headers, rows);
}

export function exportHoursSummaryCsv(
  employeeRows: EmployeeHoursReportRow[],
  startDate: string,
  endDate: string
): string {
  const headers = [
    'Période début',
    'Période fin',
    'Salarié',
    'Email',
    'Rôle',
    'Statut compte',
    'Contrat hebdo (h)',
    'Jours travaillés',
    'Total heures (h)',
    'Normales déclarées (h)',
    'Sup déclarées (h)',
    'Base contrat hebdo (h)',
    'Heures sup +25% (h)',
    'Heures sup +50% (h)',
    'Total pauses (h)',
  ];

  const rows = employeeRows.map((row) => [
    startDate,
    endDate,
    `${row.profile.prenom} ${row.profile.nom}`,
    row.profile.email || '',
    getAdminRoleLabel(row.profile.role),
    row.profile.is_active === false ? 'Archivé' : 'Actif',
    row.contractWeeklyHours,
    String(row.workedDaysCount),
    row.totalHours,
    row.declaredNormalHours,
    row.declaredOvertimeHours,
    row.contractNormalHours,
    row.contractOvertime25,
    row.contractOvertime50,
    row.totalPause,
  ]);

  return buildCsvDocument(headers, rows);
}

export function exportChantiersCsv(chantierRows: ChantierHoursReportRow[]): string {
  const headers = [
    'Chantier / Client',
    'Adresse',
    'Statut',
    'Date début',
    'Date fin',
    'Contact client',
    'Téléphone client',
    'Heures pointées (h)',
    'Heures normales (h)',
    'Heures sup déclarées (h)',
    'Intervenants distincts',
    'Jours pointés',
  ];

  const rows = chantierRows.map((row) => [
    row.nomClient,
    row.chantier?.adresse || '',
    row.chantier ? getStatusBadge(row.chantier.statut).label : 'Aucun',
    row.chantier?.date_debut || '',
    row.chantier?.date_fin || '',
    row.chantier?.contact_client || '',
    row.chantier?.telephone_client || '',
    row.totalHours,
    row.normalHours,
    row.declaredOvertimeHours,
    String(row.workersCount),
    String(row.daysCount),
  ]);

  return buildCsvDocument(headers, rows);
}

export function exportAnomaliesCsv(anomalies: AdminAnomalyItem[]): string {
  const headers = [
    'Date',
    'Gravité',
    'Type',
    'Salarié',
    'Chantier concerné',
    'Titre',
    'Description',
  ];

  const severityLabel: Record<AdminAnomalyItem['severity'], string> = {
    high: 'Haute',
    medium: 'Moyenne',
    low: 'Info',
  };

  const rows = anomalies.map((item) => [
    item.date,
    severityLabel[item.severity],
    item.type,
    `${item.profile.prenom} ${item.profile.nom}`,
    item.chantier?.nom_client || item.expectedChantiers.map((c) => c.nom_client).join(' / '),
    item.title,
    item.description,
  ]);

  return buildCsvDocument(headers, rows);
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
