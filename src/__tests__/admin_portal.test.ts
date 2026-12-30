/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFilesConcat } from './helpers/sourceReader.ts';

import {
  ADMIN_MIN_VIEWPORT_WIDTH,
  evaluateDesktopAccess,
} from '../lib/desktopGuard.ts';
import {
  generateTemporaryPassword,
  getAdminRoleLabel,
  getDefaultContractHours,
  isAdminRole,
} from '../lib/adminUtils.ts';
import {
  buildChantierHoursReport,
  buildDailyHoursSeries,
  buildEmployeeHoursReport,
  buildWeeklyHoursSeries,
  computeWeeklyContractTiers,
  resolveAdminPeriodPreset,
} from '../lib/adminHours.ts';
import { detectAdminAnomalies } from '../lib/adminAnomalies.ts';
import {
  escapeCsvCell,
  exportAnomaliesCsv,
  exportChantiersCsv,
  exportHoursSummaryCsv,
  exportPointagesCsv,
} from '../lib/adminCsv.ts';
import { buildEmployeePayrollSheet } from '../lib/adminPayroll.ts';
import {
  adminSavePointage,
  createEmployeeAccount,
  fetchAdminPointagesRange,
  setEmployeeActiveStatus,
  updateEmployeeProfile,
} from '../lib/adminUsersService.ts';
import {
  buildRequestedRedirectPath,
  isSafeInternalRedirectPath,
  resolvePostLoginRedirect,
} from '../lib/authRedirect.ts';
import { getRoleLabel } from '../lib/formatters.ts';
import { db } from '../lib/db.ts';
import { supabase } from '../lib/supabase.ts';
import type { Affectation, Chantier, PointageLocal, Profile } from '../types/database.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = resolve(__dirname, '../..');

const SAMPLE_PROFILES: Profile[] = [
  {
    id: 'p-admin',
    nom: 'Martin',
    prenom: 'Claire',
    role: 'admin',
    email: 'claire.martin@paysageconcept.fr',
    heures_contrat_hebdo: 35,
    is_active: true,
  },
  {
    id: 'p-chef',
    nom: 'Vasseur',
    prenom: 'Marc',
    role: 'chef_equipe',
    email: 'marc.vasseur@paysageconcept.fr',
    heures_contrat_hebdo: 39,
    is_active: true,
  },
  {
    id: 'p-ouvrier',
    nom: 'Dupont',
    prenom: 'Jean',
    role: 'ouvrier',
    email: 'jean.dupont@paysageconcept.fr',
    heures_contrat_hebdo: 35,
    is_active: true,
  },
  {
    id: 'p-archived',
    nom: 'Ancien',
    prenom: 'Paul',
    role: 'ouvrier',
    email: 'paul.ancien@paysageconcept.fr',
    heures_contrat_hebdo: 35,
    is_active: false,
    archived_at: '2026-10-01T10:00:00.000Z',
  },
];

const SAMPLE_CHANTIERS: Chantier[] = [
  {
    id: 'c-laurent',
    nom_client: 'Villa Laurent',
    adresse: '14 Chemin des Côtes',
    statut: 'en_cours',
  },
  {
    id: 'c-cedres',
    nom_client: 'Résidence Les Cèdres',
    adresse: '28 Avenue Leclerc',
    statut: 'en_cours',
  },
];

describe('Portail PC Gestion & Admin (/admin/*)', () => {
  describe('1. Garde PC navigateur uniquement (desktopGuard.ts)', () => {
    it('blocks small devices and ultra-narrow viewports (< 480px or mobile screens)', () => {
      for (const width of [320, 390, 768, 899]) {
        const res = evaluateDesktopAccess({
          viewportWidth: width,
          screenWidth: width,
          isStandalone: false,
          hasFinePointer: false,
          hasAnyFinePointer: false,
          isCoarsePointer: false,
          hasPointerCapabilities: false,
        });
        assert.equal(res.allowed, false);
        assert.equal(res.reason, 'viewport_too_small');
        assert.equal(res.minWidth, ADMIN_MIN_VIEWPORT_WIDTH);
      }

      const ultraNarrowDesktop = evaluateDesktopAccess({
        viewportWidth: 420,
        screenWidth: 1920,
        isStandalone: false,
        hasFinePointer: true,
        hasAnyFinePointer: true,
        isCoarsePointer: false,
        hasPointerCapabilities: true,
        isMobileUserAgent: false,
      });
      assert.equal(ultraNarrowDesktop.allowed, false);
      assert.equal(ultraNarrowDesktop.reason, 'viewport_too_small');
    });

    it('allows real PC browsers in split/narrow windows (e.g. 603px) with isNarrowWindow warning flag', () => {
      const res = evaluateDesktopAccess({
        viewportWidth: 603,
        screenWidth: 1920,
        isStandalone: false,
        hasFinePointer: true,
        hasAnyFinePointer: true,
        isCoarsePointer: false,
        hasPointerCapabilities: true,
        isMobileUserAgent: false,
      });
      assert.equal(res.allowed, true);
      assert.equal(res.reason, 'ok');
      assert.equal(res.isNarrowWindow, true);
    });

    it('blocks mobile user-agents even if desktop viewport or pointer is spoofed', () => {
      const mobileDesktopMode = evaluateDesktopAccess({
        viewportWidth: 1024,
        screenWidth: 1024,
        isStandalone: false,
        hasFinePointer: false,
        hasAnyFinePointer: false,
        isCoarsePointer: true,
        hasPointerCapabilities: true,
        isMobileUserAgent: true,
      });
      assert.equal(mobileDesktopMode.allowed, false);
      assert.equal(mobileDesktopMode.reason, 'touch_only_device');
    });

    it('blocks installed PWA standalone mode even on wide screens', () => {
      const res = evaluateDesktopAccess({
        viewportWidth: 1440,
        screenWidth: 1440,
        isStandalone: true,
        hasFinePointer: true,
        hasAnyFinePointer: true,
        isCoarsePointer: false,
        hasPointerCapabilities: true,
      });
      assert.equal(res.allowed, false);
      assert.equal(res.reason, 'pwa_standalone');
    });

    it('blocks touch-only devices (no fine pointer) while allowing touchscreen laptops with trackpad/mouse', () => {
      const tabletOnly = evaluateDesktopAccess({
        viewportWidth: 1180,
        screenWidth: 1180,
        isStandalone: false,
        hasFinePointer: false,
        hasAnyFinePointer: false,
        isCoarsePointer: true,
        hasPointerCapabilities: true,
      });
      assert.equal(tabletOnly.allowed, false);
      assert.equal(tabletOnly.reason, 'touch_only_device');

      const touchscreenLaptop = evaluateDesktopAccess({
        viewportWidth: 1280,
        screenWidth: 1280,
        isStandalone: false,
        hasFinePointer: true,
        hasAnyFinePointer: true,
        isCoarsePointer: true,
        hasPointerCapabilities: true,
      });
      assert.equal(touchscreenLaptop.allowed, true);
      assert.equal(touchscreenLaptop.reason, 'ok');
      assert.equal(touchscreenLaptop.isNarrowWindow, false);
    });
  });

  describe('2. Rôles Admin vs Chef d’équipe & Helpers (adminUtils.ts)', () => {
    it('strictly distinguishes admin from chef_equipe while preserving mobile getRoleLabel contract', () => {
      assert.equal(isAdminRole('admin'), true);
      assert.equal(isAdminRole('chef_equipe'), false);
      assert.equal(isAdminRole('ouvrier'), false);

      assert.equal(getAdminRoleLabel('admin'), 'Administrateur');
      assert.equal(getAdminRoleLabel('chef_equipe'), "Chef d'équipe");
      assert.equal(getAdminRoleLabel('admin', 'short'), 'Admin');

      // Mobile contract must remain intact
      assert.equal(getRoleLabel('admin', 'full'), "Chef d'équipe");
      assert.equal(getRoleLabel('admin', 'short'), 'Chef');
    });

    it('generates strong temporary passwords and clamps contract defaults', () => {
      const pwd = generateTemporaryPassword(12);
      assert.ok(pwd.length >= 12);
      assert.match(pwd, /[A-Z]/);
      assert.match(pwd, /[a-z]/);
      assert.match(pwd, /[0-9]/);

      assert.equal(getDefaultContractHours(undefined), 35);
      assert.equal(getDefaultContractHours(39), 39);
      assert.equal(getDefaultContractHours(-5), 35);
    });
  });

  describe('3. Calcul des heures, tranches +25% / +50% et filtres dynamiques (adminHours.ts)', () => {
    it('computes +25% and +50% weekly overtime brackets accurately for 35h, 39h, 24h and 45h contracts', () => {
      // 35h: 35->43 = +25% (8h max), >43 = +50%
      const w35_47 = computeWeeklyContractTiers(47, 35);
      assert.deepEqual(w35_47, {
        normalHours: 35,
        overtimeTotal: 12,
        overtime25: 8,
        overtime50: 4,
        deltaVsContract: 12,
      });

      // 39h: 39->43 = +25% (4h max), >43 = +50%
      const w39_46 = computeWeeklyContractTiers(46, 39);
      assert.deepEqual(w39_46, {
        normalHours: 39,
        overtimeTotal: 7,
        overtime25: 4,
        overtime50: 3,
        deltaVsContract: 7,
      });

      // 24h part-time: up to +8h at +25%, beyond at +50%
      const w24_35 = computeWeeklyContractTiers(35, 24);
      assert.deepEqual(w24_35, {
        normalHours: 24,
        overtimeTotal: 11,
        overtime25: 8,
        overtime50: 3,
        deltaVsContract: 11,
      });

      // 45h contract: >= 43h so all overtime is +50%
      const w45_48 = computeWeeklyContractTiers(48, 45);
      assert.deepEqual(w45_48, {
        normalHours: 45,
        overtimeTotal: 3,
        overtime25: 0,
        overtime50: 3,
        deltaVsContract: 3,
      });

      // Combinatorial invariant check: normalHours + overtime25 + overtime50 === totalHours
      for (const contract of [24, 35, 39, 42, 45]) {
        for (let total = 0; total <= 55; total += 1.25) {
          const t = computeWeeklyContractTiers(total, contract);
          assert.ok(
            Math.abs(t.normalHours + t.overtime25 + t.overtime50 - total) < 0.02,
            `Invariant failed for contract=${contract}, total=${total}`
          );
        }
      }
    });

    it('filters dynamically by role, chantier, multi-employee selection, and preserves archived history', () => {
      const pointages: PointageLocal[] = [
        {
          id: 'pt-1',
          profile_id: 'p-ouvrier',
          chantier_id: 'c-laurent',
          date: '2026-10-12', // Mon
          heures_totales: 9,
          temps_pause: 0.5,
          heures_sup: 2,
          synced: true,
        },
        {
          id: 'pt-2',
          profile_id: 'p-ouvrier',
          chantier_id: 'c-cedres',
          date: '2026-10-13', // Tue
          heures_totales: 8,
          temps_pause: 0.5,
          heures_sup: 1,
          synced: true,
        },
        {
          id: 'pt-3',
          profile_id: 'p-archived',
          chantier_id: 'c-laurent',
          date: '2026-10-12',
          heures_totales: 7,
          temps_pause: 0.5,
          heures_sup: 0,
          synced: true,
        },
      ];

      // Include all accounts + filter by chantier c-laurent
      const laurentReport = buildEmployeeHoursReport({
        profiles: SAMPLE_PROFILES,
        pointages,
        filter: {
          startDate: '2026-10-01',
          endDate: '2026-10-31',
          roles: [],
          chantierIds: ['c-laurent'],
          profileIds: [],
          accountStatus: 'all',
        },
      });
      assert.equal(laurentReport.summary.totalHours, 16);
      assert.equal(laurentReport.summary.declaredOvertimeHours, 2);

      // Active accounts only excludes archived worker
      const activeOnly = buildEmployeeHoursReport({
        profiles: SAMPLE_PROFILES,
        pointages,
        filter: {
          startDate: '2026-10-01',
          endDate: '2026-10-31',
          roles: ['ouvrier'],
          chantierIds: [],
          profileIds: [],
          accountStatus: 'active',
        },
      });
      assert.equal(activeOnly.rows.length, 1);
      assert.equal(activeOnly.rows[0].totalHours, 17);

      const chReport = buildChantierHoursReport(pointages, SAMPLE_CHANTIERS);
      assert.equal(chReport[0].chantierId, 'c-laurent');
      assert.equal(chReport[0].totalHours, 16);

      const daily = buildDailyHoursSeries(pointages, '2026-10-12', '2026-10-14');
      assert.equal(daily.length, 3);
      assert.equal(daily[0].totalHours, 16);

      const weekly = buildWeeklyHoursSeries(activeOnly.rows);
      assert.equal(weekly.length, 1);
      assert.equal(weekly[0].totalHours, 17);
      assert.equal(weekly[0].declaredNormalHours, 14);
      assert.equal(weekly[0].declaredOvertime, 3);

      // Single 10h day in a week (3h declared sup) for 35h contract:
      // Contract weekly has 0h overtime (10 <= 35), while declared weekly has 7h normal + 3h sup
      const singleDayReport = buildEmployeeHoursReport({
        profiles: [SAMPLE_PROFILES[2]],
        pointages: [
          {
            id: 'pt-single-10h',
            profile_id: 'p-ouvrier',
            chantier_id: 'c-laurent',
            date: '2026-10-12',
            heures_totales: 10,
            temps_pause: 0.5,
            heures_sup: 3,
            synced: true,
          },
        ],
        filter: {
          startDate: '2026-10-12',
          endDate: '2026-10-18',
          roles: [],
          chantierIds: [],
          profileIds: [],
          accountStatus: 'all',
        },
      });
      const singleWeekly = buildWeeklyHoursSeries(singleDayReport.rows);
      assert.equal(singleWeekly[0].normalHours, 10);
      assert.equal(singleWeekly[0].overtime25, 0);
      assert.equal(singleWeekly[0].declaredNormalHours, 7);
      assert.equal(singleWeekly[0].declaredOvertime, 3);
    });

    it('resolves period presets cleanly across leap years and month boundaries', () => {
      const feb2024 = resolveAdminPeriodPreset('this_month', '2024-02-15');
      assert.deepEqual(feb2024, { startDate: '2024-02-01', endDate: '2024-02-29' });

      const prevMonthJan = resolveAdminPeriodPreset('last_month', '2026-01-10');
      assert.deepEqual(prevMonthJan, { startDate: '2025-12-01', endDate: '2025-12-31' });
    });
  });

  describe('4. Centre d’anomalies & oublis (adminAnomalies.ts)', () => {
    it('detects missing pointages (excluding future dates & archived), >10h days, chantier mismatch, and unassigned pointages', () => {
      const affectations: Affectation[] = [
        {
          id: 'a-1',
          chantier_id: 'c-laurent',
          profile_id: 'p-ouvrier',
          date_intervention: '2026-10-12', // missing pointage
        },
        {
          id: 'a-2',
          chantier_id: 'c-laurent',
          profile_id: 'p-chef',
          date_intervention: '2026-10-12', // mismatch (pointed on c-cedres)
        },
        {
          id: 'a-future',
          chantier_id: 'c-laurent',
          profile_id: 'p-ouvrier',
          date_intervention: '2026-10-20', // future -> should NOT be flagged
        },
        {
          id: 'a-arch',
          chantier_id: 'c-laurent',
          profile_id: 'p-archived',
          date_intervention: '2026-10-12', // archived -> ignored
        },
      ];

      const pointages: PointageLocal[] = [
        {
          id: 'pt-chef',
          profile_id: 'p-chef',
          chantier_id: 'c-cedres',
          date: '2026-10-12',
          heures_totales: 11.5, // >10h + mismatch
          temps_pause: 0.5,
          heures_sup: 4.5,
          synced: true,
        },
        {
          id: 'pt-unassigned',
          profile_id: 'p-admin',
          chantier_id: 'c-cedres',
          date: '2026-10-13',
          heures_totales: 6,
          temps_pause: 0,
          heures_sup: 0,
          synced: true,
        },
      ];

      const anomalies = detectAdminAnomalies({
        profiles: SAMPLE_PROFILES,
        chantiers: SAMPLE_CHANTIERS,
        affectations,
        pointages,
        startDate: '2026-10-01',
        endDate: '2026-10-31',
        todayStr: '2026-10-15',
      });

      const types = anomalies.map((a) => a.type);
      assert.ok(types.includes('missing_pointage'));
      assert.ok(types.includes('excessive_hours'));
      assert.ok(types.includes('chantier_mismatch'));
      assert.ok(types.includes('unassigned_pointage'));
      assert.equal(anomalies.some((a) => a.date === '2026-10-20'), false);
      assert.equal(anomalies.some((a) => a.profile.id === 'p-archived'), false);

      const missing = anomalies.find((a) => a.type === 'missing_pointage')!;
      assert.equal(missing.canQuickFix, true);
      assert.equal(missing.suggestedChantierId, 'c-laurent');

      const mismatch = anomalies.find((a) => a.type === 'chantier_mismatch')!;
      assert.equal(mismatch.canQuickFix, true);
      assert.equal(mismatch.suggestedChantierId, 'c-laurent');
    });
  });

  describe('5. Exports CSV Excel FR & Fiche Paie Mensuelle (adminCsv.ts & adminPayroll.ts)', () => {
    it('exports UTF-8 BOM CSV with semicolon delimiter, French decimal commas, and formula injection protection', () => {
      assert.equal(escapeCsvCell('=cmd()'), "'=cmd()");
      assert.equal(escapeCsvCell('+123'), "'+123");
      assert.equal(escapeCsvCell(7.5), '7,50');
      assert.equal(escapeCsvCell('Client; "VIP"'), '"Client; ""VIP"""');

      const ptCsv = exportPointagesCsv(
        [
          {
            id: 'pt-csv',
            profile_id: 'p-ouvrier',
            chantier_id: 'c-laurent',
            date: '2026-10-12',
            heure_debut: '08:00',
            heure_fin: '16:30',
            heures_totales: 8,
            temps_pause: 0.5,
            heures_sup: 1,
            synced: true,
          },
        ],
        SAMPLE_PROFILES,
        SAMPLE_CHANTIERS
      );
      assert.ok(ptCsv.startsWith('\uFEFFDate;Salarié;'));
      assert.ok(ptCsv.includes('Jean Dupont'));
      assert.ok(ptCsv.includes('7,00;1,00;8,00'));

      const report = buildEmployeeHoursReport({
        profiles: SAMPLE_PROFILES,
        pointages: [],
        filter: {
          startDate: '2026-10-01',
          endDate: '2026-10-31',
          roles: [],
          chantierIds: [],
          profileIds: [],
          accountStatus: 'all',
        },
      });
      const summaryCsv = exportHoursSummaryCsv(report.rows, '2026-10-01', '2026-10-31');
      assert.ok(summaryCsv.startsWith('\uFEFFPériode début;'));
      assert.ok(summaryCsv.includes('Archivé'));

      const chCsv = exportChantiersCsv(buildChantierHoursReport([], SAMPLE_CHANTIERS));
      assert.ok(chCsv.startsWith('\uFEFFChantier / Client;'));

      const anomCsv = exportAnomaliesCsv([]);
      assert.ok(anomCsv.startsWith('\uFEFFDate;Gravité;'));
    });

    it('builds complete day-by-day monthly payroll sheet including leap Feb', () => {
      const sheet = buildEmployeePayrollSheet({
        profile: SAMPLE_PROFILES[2],
        year: 2024,
        month: 2,
        pointages: [
          {
            id: 'pt-feb',
            profile_id: 'p-ouvrier',
            chantier_id: 'c-laurent',
            date: '2024-02-29',
            heure_debut: '08:00',
            heure_fin: '17:00',
            heures_totales: 8.5,
            temps_pause: 0.5,
            heures_sup: 1.5,
            synced: true,
          },
        ],
        chantiers: SAMPLE_CHANTIERS,
        affectations: [],
      });

      assert.equal(sheet.days.length, 29);
      assert.equal(sheet.workedDaysCount, 1);
      assert.equal(sheet.totalHours, 8.5);
      assert.equal(sheet.contractNormalHours, 8.5);
    });
  });

  describe('6. Services Comptes Employés & Pointages PC (adminUsersService.ts)', () => {
    it('supports Demo mode employee creation, editing, archiving and self-archive guard', async (t) => {
      const storedProfiles = [...SAMPLE_PROFILES];
      const toArrayStub = t.mock.method(db.profiles, 'toArray', async () => storedProfiles);
      const getStub = t.mock.method(db.profiles, 'get', async (id: string) =>
        storedProfiles.find((p) => p.id === id)
      );
      const putStub = t.mock.method(db.profiles, 'put', async (p: Profile) => {
        const idx = storedProfiles.findIndex((item) => item.id === p.id);
        if (idx >= 0) storedProfiles[idx] = p;
        else storedProfiles.push(p);
        return p.id;
      });

      try {
        const created = await createEmployeeAccount(
          {
            email: 'nouveau@paysageconcept.fr',
            nom: 'Durand',
            prenom: 'Léa',
            telephone: '06 00 11 22 33',
            role: 'ouvrier',
            heures_contrat_hebdo: 35,
            creationMode: 'temp_password',
            password: 'TempPassword2026!',
          },
          true
        );
        assert.equal(created.ok, true);
        assert.equal(created.data?.is_active, true);

        const updated = await updateEmployeeProfile(
          created.data!.id,
          {
            nom: 'Durand',
            prenom: 'Léa',
            telephone: '06 99 88 77 66',
            role: 'chef_equipe',
            heures_contrat_hebdo: 39,
          },
          true
        );
        assert.equal(updated.ok, true);
        assert.equal(updated.data?.role, 'chef_equipe');
        assert.equal(updated.data?.heures_contrat_hebdo, 39);

        const selfArchive = await setEmployeeActiveStatus(
          'p-admin',
          false,
          'p-admin',
          true
        );
        assert.equal(selfArchive.ok, false);

        const archived = await setEmployeeActiveStatus(
          created.data!.id,
          false,
          'p-admin',
          true
        );
        assert.equal(archived.ok, true);
        assert.equal(archived.data?.is_active, false);
      } finally {
        toArrayStub.mock.restore();
        getStub.mock.restore();
        putStub.mock.restore();
      }
    });

    it('invokes Supabase admin-users Edge Function in Online JWT mode and handles errors safely', async (t) => {
      const origNav = globalThis.navigator;
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
      });

      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: { user: { id: 'p-admin' } } },
        error: null,
      }));
      let invokeCount = 0;
      const functionsProto = Object.getPrototypeOf(supabase.functions) as {
        invoke: (name: string, options?: unknown) => Promise<unknown>;
      };
      const fnStub = t.mock.method(functionsProto, 'invoke', async () => {
        invokeCount += 1;
        return {
          data: {
            profile: {
              id: 'new-uuid',
              email: 'invite@paysageconcept.fr',
              nom: 'Roux',
              prenom: 'Camille',
              role: 'apprenti',
              heures_contrat_hebdo: 35,
              is_active: true,
            },
          },
          error: null,
        };
      });
      const putStub = t.mock.method(db.profiles, 'put', async (p: Profile) => p.id);

      try {
        const res = await createEmployeeAccount(
          {
            email: 'invite@paysageconcept.fr',
            nom: 'Roux',
            prenom: 'Camille',
            role: 'apprenti',
            heures_contrat_hebdo: 35,
            creationMode: 'invite',
          },
          false
        );
        assert.equal(res.ok, true, res.error);
        assert.equal(invokeCount, 1);
      } finally {
        sessionStub.mock.restore();
        fnStub.mock.restore();
        putStub.mock.restore();
        Object.defineProperty(globalThis, 'navigator', {
          value: origNav,
          configurable: true,
        });
      }
    });

    it('rejects invalid contract hours like 0 instead of silently defaulting to 35', async () => {
      const badCreate = await createEmployeeAccount(
        {
          email: 'zero@paysageconcept.fr',
          nom: 'Test',
          prenom: 'Zero',
          role: 'ouvrier',
          heures_contrat_hebdo: 0,
          creationMode: 'temp_password',
          password: 'TempPassword2026!',
        },
        true
      );
      assert.equal(badCreate.ok, false);
      assert.match(badCreate.error || '', /1h et 60h/);

      const badUpdate = await updateEmployeeProfile(
        'p-ouvrier',
        {
          nom: 'Dupont',
          prenom: 'Jean',
          role: 'ouvrier',
          heures_contrat_hebdo: 0,
        },
        true
      );
      assert.equal(badUpdate.ok, false);
      assert.match(badUpdate.error || '', /1h et 60h/);
    });

    it('does not bypass Auth ban when admin-users returns an explicit error on setEmployeeActiveStatus', async (t) => {
      const origNav = globalThis.navigator;
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
      });

      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: { user: { id: 'p-admin' } } },
        error: null,
      }));
      const functionsProto = Object.getPrototypeOf(supabase.functions) as {
        invoke: (name: string, options?: unknown) => Promise<unknown>;
      };
      const fnStub = t.mock.method(functionsProto, 'invoke', async () => ({
        data: { error: 'Ban Auth refusé par le serveur' },
        error: null,
      }));
      let directUpdateCalled = false;
      const fromStub = t.mock.method(supabase, 'from', () => {
        directUpdateCalled = true;
        return {} as never;
      });

      try {
        const res = await setEmployeeActiveStatus('p-ouvrier', false, 'p-admin', false);
        assert.equal(res.ok, false);
        assert.match(res.error || '', /Ban Auth refusé/);
        assert.equal(directUpdateCalled, false);
      } finally {
        sessionStub.mock.restore();
        fnStub.mock.restore();
        fromStub.mock.restore();
        Object.defineProperty(globalThis, 'navigator', {
          value: origNav,
          configurable: true,
        });
      }
    });

    it('paginates fetchAdminPointagesRange past 1000 rows without failing', async (t) => {
      const origNav = globalThis.navigator;
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
      });

      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: { user: { id: 'p-admin' } } },
        error: null,
      }));

      let rangeCalls = 0;
      const fromStub = t.mock.method(supabase, 'from', () => ({
        select: () => ({
          gte: () => ({
            lte: () => ({
              order: () => ({
                order: () => ({
                  range: async (fromIdx: number, toIdx: number) => {
                    rangeCalls += 1;
                    if (fromIdx === 0) {
                      const batch = Array.from({ length: toIdx - fromIdx + 1 }, (_, i) => ({
                        id: `pt-${i}`,
                        profile_id: 'p-ouvrier',
                        chantier_id: 'c-laurent',
                        date: '2026-10-12',
                        heures_totales: 7,
                        temps_pause: 0.5,
                        heures_sup: 0,
                      }));
                      return { data: batch, error: null };
                    }
                    return {
                      data: [
                        {
                          id: 'pt-1000',
                          profile_id: 'p-ouvrier',
                          chantier_id: 'c-laurent',
                          date: '2026-10-13',
                          heures_totales: 8,
                          temps_pause: 0.5,
                          heures_sup: 1,
                        },
                      ],
                      error: null,
                    };
                  },
                }),
              }),
            }),
          }),
        }),
      }));

      try {
        const res = await fetchAdminPointagesRange('2026-10-01', '2026-10-31', false);
        assert.equal(res.ok, true);
        assert.equal(rangeCalls, 2);
        assert.equal(res.data?.length, 1001);
      } finally {
        sessionStub.mock.restore();
        fromStub.mock.restore();
        Object.defineProperty(globalThis, 'navigator', {
          value: origNav,
          configurable: true,
        });
      }
    });

    it('persists PC-corrected pointages in Demo mode via Dexie [profile_id+date]', async (t) => {
      const savedList: PointageLocal[] = [];
      const whereStub = t.mock.method(db.pointages, 'where', () => ({
        equals: () => ({
          first: async () => undefined,
        }),
      }));
      const putStub = t.mock.method(db.pointages, 'put', async (pt: PointageLocal) => {
        savedList.push(pt);
        return pt.id;
      });

      try {
        const res = await adminSavePointage(
          {
            profile_id: 'p-ouvrier',
            chantier_id: 'c-laurent',
            date: '2026-10-14',
            heure_debut: '08:00',
            heure_fin: '16:30',
            heures_totales: 8,
            temps_pause: 0.5,
            heures_sup: 1,
          },
          true
        );
        assert.equal(res.ok, true);
        assert.equal(savedList.length, 1);
        assert.equal(savedList[0]?.heures_totales, 8);
      } finally {
        whereStub.mock.restore();
        putStub.mock.restore();
      }
    });
  });

  describe('7. Contrats Sécurité Login, AuthContext, App.tsx & Migration SQL', () => {
    it('removes public registration from Login.tsx and blocks inactive accounts in AuthContext.tsx', () => {
      const loginSrc = readFilesConcat([
        'src/pages/Login.tsx',
        'src/components/auth/DemoQuickAuth.tsx',
      ]);
      const authSrc = readFileSync(resolve(projectRoot, 'src/context/AuthContext.tsx'), 'utf-8');
      const appSrc = readFileSync(resolve(projectRoot, 'src/App.tsx'), 'utf-8');

      assert.doesNotMatch(loginSrc, /supabase\.auth\.signUp/);
      assert.doesNotMatch(loginSrc, /Nouveau compte/);
      assert.match(authSrc, /is_active === false/);
      assert.match(appSrc, /path="\/admin\/\*"/);
      assert.match(appSrc, /lazy\(\(\)\s*=>\s*import\('\.\/pages\/AdminPortal'\)/);
    });

    it('defines idempotent SQL migration with contract hours, archiving, guard trigger and admin-only RLS', () => {
      const sql = readFileSync(
        resolve(projectRoot, 'supabase/migrations/20261217_admin_portal_accounts_contracts.sql'),
        'utf-8'
      );
      assert.match(sql, /ADD COLUMN IF NOT EXISTS email TEXT NULL/);
      assert.match(sql, /FROM auth\.users u/);
      assert.match(sql, /heures_contrat_hebdo NUMERIC\(4,2\) NOT NULL DEFAULT 35\.00/);
      assert.match(sql, /is_active BOOLEAN NOT NULL DEFAULT true/);
      assert.match(sql, /ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION NULL/);
      assert.match(sql, /ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION NULL/);
      assert.match(sql, /guard_profile_sensitive_columns/);
      assert.match(sql, /CREATE POLICY "profiles_insert_policy"[\s\S]*?p\.role = 'admin'/);
      assert.match(sql, /CREATE POLICY "profiles_update_policy"[\s\S]*?p\.role = 'admin'/);
    });

    it('preserves /admin/* post-login redirects safely and excludes AdminPortal from Workbox precache', () => {
      const appSrc = readFileSync(resolve(projectRoot, 'src/App.tsx'), 'utf-8');
      const loginSrc = readFilesConcat([
        'src/pages/Login.tsx',
        'src/components/auth/DemoQuickAuth.tsx',
      ]);
      const viteSrc = readFileSync(resolve(projectRoot, 'vite.config.ts'), 'utf-8');

      assert.match(appSrc, /buildRequestedRedirectPath\(location\)/);
      assert.match(appSrc, /resolvePostLoginRedirect\(location\)/);
      assert.match(loginSrc, /useLocation/);
      assert.match(loginSrc, /resolvePostLoginRedirect\(location\)/);
      assert.match(loginSrc, /isMountedRef\.current/);
      assert.doesNotMatch(loginSrc, /navigate\(\s*['"]\/['"]/);
      assert.equal(
        (loginSrc.match(/navigate\(postLoginTarget,\s*\{\s*replace:\s*true\s*\}\)/g) || []).length,
        4
      );
      assert.match(viteSrc, /globIgnores:\s*\[[\s\S]*?\*\*\/AdminPortal-\*\.js/);

      // Functional tests on redirect helper
      assert.equal(buildRequestedRedirectPath({ pathname: '/' }), undefined);
      assert.equal(
        buildRequestedRedirectPath({ pathname: '/admin', search: '?tab=heures', hash: '#top' }),
        '/admin?tab=heures#top'
      );
      assert.equal(resolvePostLoginRedirect({ state: { from: '/admin' } }), '/admin');
      assert.equal(
        resolvePostLoginRedirect({ state: { from: { pathname: '/admin/equipe', search: '?q=marc' } } }),
        '/admin/equipe?q=marc'
      );
      assert.equal(resolvePostLoginRedirect({ search: '?redirect=/admin/heures' }), '/admin/heures');
      assert.equal(resolvePostLoginRedirect(null), '/');

      // Open redirect, control-char & case-insensitive loop protections
      for (const unsafe of [
        '',
        'https://evil.com/admin',
        '//evil.com',
        '///evil.com',
        '/\\evil.com',
        ' /admin',
        '/admin\n',
        '/admin\t',
        '/\t/evil.com',
        '/login',
        '/Login',
        '/LOGIN?redirect=/admin',
        '/login/',
        '/Login/sub',
        '/login?redirect=/admin',
        '/admin/../login',
        '/admin/../../LOGIN',
      ]) {
        assert.equal(isSafeInternalRedirectPath(unsafe), false, `Must reject ${JSON.stringify(unsafe)}`);
        assert.equal(resolvePostLoginRedirect({ state: { from: unsafe } }), '/');
        assert.equal(resolvePostLoginRedirect({ search: `?redirect=${encodeURIComponent(unsafe)}` }), '/');
      }
    });

    it('checks Auth update errors in admin-users Edge Function and isolates payroll print modal cleanly', () => {
      const fnSrc = readFileSync(
        resolve(projectRoot, 'supabase/functions/admin-users/index.ts'),
        'utf-8'
      );
      const payrollModalSrc = readFileSync(
        resolve(projectRoot, 'src/components/admin/AdminPayrollSheetModal.tsx'),
        'utf-8'
      );
      const adminChantiersSrc = readFileSync(
        resolve(projectRoot, 'src/pages/admin/AdminChantiersPage.tsx'),
        'utf-8'
      );
      const cssSrc = readFileSync(resolve(projectRoot, 'src/index.css'), 'utf-8');

      assert.doesNotMatch(fnSrc, /updateUserById\(profileId,\s*authPatch\)\.catch/);
      assert.match(fnSrc, /if\s*\(\s*authUpdateErr\s*\)/);
      assert.match(payrollModalSrc, /createPortal\(/);
      assert.match(payrollModalSrc, /opt\.year\s*===\s*target\.year\s*&&\s*opt\.month\s*===\s*target\.month/);
      assert.match(payrollModalSrc, /payroll-print-overlay/);
      assert.match(payrollModalSrc, /payroll-print-card/);
      assert.doesNotMatch(payrollModalSrc, /setTimeout\(cleanup,\s*1500\)/);
      assert.match(adminChantiersSrc, /savingForm/);
      assert.match(adminChantiersSrc, /date_debut\s*>\s*formState\.date_fin/);
      assert.match(cssSrc, /body\.printing-payroll-sheet\s+#root\s*\{\s*display:\s*none\s*!important;/);
    });
  });
});
