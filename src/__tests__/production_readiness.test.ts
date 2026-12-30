/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { fetchChantierWeather } from '../lib/weather.ts';
import {
  fetchAdminPointagesRange,
  setEmployeeActiveStatus,
} from '../lib/adminUsersService.ts';
import { syncEngine } from '../lib/sync.ts';
import { supabase } from '../lib/supabase.ts';
import { db } from '../lib/db.ts';
import { projectRoot } from './helpers/sourceReader.ts';

function read(relPath: string): string {
  return readFileSync(resolve(projectRoot, relPath), 'utf-8');
}

describe('V1 Production Readiness & Security Hardening', () => {
  describe('1. Versioning, PWA, Accessibility & CI/CD', () => {
    it('sets package.json version to 1.0.0 aligned with Plus.tsx', () => {
      const pkg = JSON.parse(read('package.json')) as { version: string };
      assert.equal(pkg.version, '1.0.0');
      const plusSrc = read('src/pages/Plus.tsx');
      assert.match(plusSrc, /Version 1\.0\.0/);
      assert.doesNotMatch(plusSrc, /\(MVP\)/);
      assert.doesNotMatch(plusSrc, /Dexie\.js|IndexedDB|Forcer la synchronisation Supabase/);
    });

    it('enables pinch-zoom in index.html and sets manifest lang="fr" in vite.config.ts', () => {
      const indexHtml = read('index.html');
      assert.doesNotMatch(indexHtml, /maximum-scale=1\.0/);
      assert.doesNotMatch(indexHtml, /user-scalable=no/);

      const viteConfig = read('vite.config.ts');
      assert.match(viteConfig, /lang:\s*'fr'/);
      assert.match(viteConfig, /id:\s*basePath/);
      assert.doesNotMatch(viteConfig, /globPatterns:\s*\[\s*'\*\*\/\*\.\{js,css,html,ico,png,svg,jpg,jpeg\}'\s*\]/);
    });

    it('hardens .github/workflows/deploy.yml with Node 22, blocking checks, normalized base path, and VITE_ENABLE_DEMO=false', () => {
      const workflow = read('.github/workflows/deploy.yml');
      assert.match(workflow, /node-version:\s*22/);
      assert.match(workflow, /npm run lint/);
      assert.match(workflow, /npx tsc -p tsconfig\.app\.json --strict --noEmit/);
      assert.match(workflow, /npx tsc -p tsconfig\.node\.json --strict --noEmit/);
      assert.match(workflow, /npm test/);
      assert.match(workflow, /VITE_ENABLE_DEMO:\s*'false'/);
      assert.match(workflow, /VITE_BASE_PATH=\//);
      assert.doesNotMatch(workflow, /VITE_BASE_PATH:\s*\$\{\{\s*steps\.pages\.outputs\.base_path\s*\}\}\//);
    });

    it('documents VITE_ENABLE_DEMO=false in .env.example', () => {
      const envExample = read('.env.example');
      assert.match(envExample, /VITE_ENABLE_DEMO=false/);
    });
  });

  describe('2. Demo Isolation & Jargon Removal', () => {
    it('keeps Login.tsx, db.ts, and AdminEmployeeModal.tsx free of demo secrets and V1 invite option', () => {
      const loginSrc = read('src/pages/Login.tsx');
      assert.doesNotMatch(loginSrc, /Paysage2026!/);
      assert.doesNotMatch(loginSrc, /DemoAccountsPanel/);
      assert.doesNotMatch(loginSrc, /paysageconcept\.fr/);
      assert.doesNotMatch(loginSrc, /Supabase/);
      assert.match(loginSrc, /VITE_ENABLE_DEMO === 'true'/);

      const dbSrc = read('src/lib/db.ts');
      assert.doesNotMatch(dbSrc, /mockChannels/);
      assert.doesNotMatch(dbSrc, /paysageconcept\.fr/);
      assert.match(dbSrc, /clearAllLocalData/);

      const modalSrc = read('src/components/admin/AdminEmployeeModal.tsx');
      assert.doesNotMatch(modalSrc, /Lien d'invitation email/);
      assert.match(modalSrc, /creationMode:\s*'temp_password'/);
    });

    it('removes technical jargon from AdminLayout, ChantierDocumentsSection, and Plus diagnostic hook', () => {
      const adminLayout = read('src/components/admin/AdminLayout.tsx');
      assert.doesNotMatch(adminLayout, /Supabase en ligne/);

      const docSection = read('src/components/chantiers/ChantierDocumentsSection.tsx');
      assert.doesNotMatch(docSection, /Supabase/);

      const plusHook = read('src/hooks/usePlusDiagnostics.ts');
      assert.doesNotMatch(plusHook, /pullRemoteChantiers/);
      assert.doesNotMatch(plusHook, /Supabase/);
      assert.doesNotMatch(plusHook, /IndexedDB/);
      assert.match(plusHook, /if \(!DEMO_ENABLED\) return;/);
    });
  });

  describe('3. Auth Lifecycle & ErrorBoundary', () => {
    it('hardens AuthContext with onAuthStateChange, no fake profile fallback, and full purge on logout', () => {
      const authSrc = read('src/context/AuthContext.tsx');
      assert.match(authSrc, /onAuthStateChange/);
      assert.match(authSrc, /clearAllLocalData/);
      assert.match(authSrc, /Votre profil salarié est introuvable/);
      assert.doesNotMatch(authSrc, /nom:\s*'Utilisateur'/);
      assert.match(authSrc, /if \(!DEMO_ENABLED\)/);
      assert.match(authSrc, /isDefinitiveAuthOrProfileError/);
      assert.doesNotMatch(
        authSrc,
        /await syncEngine\.pullRemoteData\(\);\s*await syncEngine\.triggerSync\(\);/
      );

      const loginSrc = read('src/pages/Login.tsx');
      assert.match(loginSrc, /Invalid login credentials/);
      assert.match(loginSrc, /Adresse e-mail ou mot de passe incorrect/);
    });

    it('wraps root App in ErrorBoundary in main.tsx', () => {
      const mainSrc = read('src/main.tsx');
      const boundarySrc = read('src/components/common/ErrorBoundary.tsx');
      assert.match(mainSrc, /<ErrorBoundary>/);
      assert.match(boundarySrc, /Recharger l'application/);
    });
  });

  describe('4. Reliability: Weather, Sync, Admin Services', () => {
    it('returns null from fetchChantierWeather when offline instead of fake 19°C weather', async () => {
      const origNav = globalThis.navigator;
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: false },
        configurable: true,
      });

      try {
        const result = await fetchChantierWeather();
        assert.equal(result, null);
      } finally {
        Object.defineProperty(globalThis, 'navigator', {
          value: origNav,
          configurable: true,
        });
      }

      const weatherSrc = read('src/lib/weather.ts');
      assert.doesNotMatch(weatherSrc, /temperature:\s*19/);
      assert.doesNotMatch(weatherSrc, /windSpeed:\s*10/);

      const headerSrc = read('src/components/home/HomeHeader.tsx');
      assert.doesNotMatch(headerSrc, /'11°C'/);
      assert.match(headerSrc, /Météo indisponible/);
    });

    it('removes module-load sync side effect from SyncEngine constructor', () => {
      const syncSrc = read('src/lib/sync.ts');
      const ctorMatch = syncSrc.match(/constructor\(\)\s*\{([\s\S]*?)\n {2}\}/);
      assert.ok(ctorMatch, 'SyncEngine constructor must exist');
      assert.doesNotMatch(ctorMatch[1], /pullRemoteData\(/);
      assert.doesNotMatch(ctorMatch[1], /pullRemoteChat\(/);
      assert.doesNotMatch(ctorMatch[1], /pullAllChantierDocuments\(/);
      assert.doesNotMatch(syncSrc, /\.limit\(300\)/);
    });

    it('paginates pullRemoteData pointages past 1000 rows and only reconciles deletes when complete', async (t) => {
      const origNav = globalThis.navigator;
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
      });

      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: { user: { id: 'u-1' } } },
        error: null,
      }));

      let rangeCalls = 0;
      const orderArgs: Array<[string, boolean | undefined]> = [];
      const fromStub = t.mock.method(supabase, 'from', (tableName: string) => {
        if (tableName === 'pointages') {
          return {
            select: () => ({
              order: (col: string, opts?: { ascending?: boolean }) => {
                orderArgs.push([col, opts?.ascending]);
                return {
                  order: (col2: string, opts2?: { ascending?: boolean }) => {
                    orderArgs.push([col2, opts2?.ascending]);
                    return {
                      range: async (fromIdx: number, toIdx: number) => {
                        rangeCalls += 1;
                        if (fromIdx === 0) {
                          const batch = Array.from({ length: toIdx - fromIdx + 1 }, (_, i) => ({
                            id: `pt-${i}`,
                            profile_id: 'u-1',
                            chantier_id: null,
                            date: '2026-11-01',
                            heures_totales: 7,
                            temps_pause: 0.5,
                            heures_sup: 0,
                            synchronise_le: '2026-11-01T18:00:00Z',
                          }));
                          return { data: batch, error: null };
                        }
                        return { data: [], error: null };
                      },
                    };
                  },
                };
              },
            }),
          };
        }
        return { select: async () => ({ data: [], error: null }) };
      });

      const deletedIds: string[][] = [];
      const chCol = t.mock.method(db.chantiers, 'toCollection', () => ({ primaryKeys: async () => [] }));
      const prCol = t.mock.method(db.profiles, 'toCollection', () => ({ primaryKeys: async () => [] }));
      const affCol = t.mock.method(db.affectations, 'toCollection', () => ({ primaryKeys: async () => [] }));
      const ptArr = t.mock.method(db.pointages, 'toArray', async () => [
        { id: 'stale-synced', synced: true },
        { id: 'unsynced-draft', synced: false },
      ]);
      const ptDel = t.mock.method(db.pointages, 'bulkDelete', async (ids: string[]) => {
        deletedIds.push(ids);
      });
      const ptWhere = t.mock.method(db.pointages, 'where', () => ({
        equals: () => ({ first: async () => undefined }),
      }));
      const ptPut = t.mock.method(db.pointages, 'put', async (row: { id: string }) => row.id);

      try {
        await syncEngine.pullRemoteData();
        assert.equal(rangeCalls, 2);
        assert.deepEqual(orderArgs, [
          ['date', false],
          ['id', true],
          ['date', false],
          ['id', true],
        ]);
        assert.deepEqual(deletedIds, [['stale-synced']]);
      } finally {
        sessionStub.mock.restore();
        fromStub.mock.restore();
        chCol.mock.restore();
        prCol.mock.restore();
        affCol.mock.restore();
        ptArr.mock.restore();
        ptDel.mock.restore();
        ptWhere.mock.restore();
        ptPut.mock.restore();
        Object.defineProperty(globalThis, 'navigator', {
          value: origNav,
          configurable: true,
        });
      }
    });

    it('fails explicitly in setEmployeeActiveStatus when admin-users Edge Function is unavailable (no silent SQL-only fallback)', async (t) => {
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
        data: null,
        error: { message: 'Edge Function returned 404', context: { status: 404 } },
      }));
      let directDbTouched = false;
      const fromStub = t.mock.method(supabase, 'from', () => {
        directDbTouched = true;
        return {} as never;
      });

      try {
        const res = await setEmployeeActiveStatus('p-worker', false, 'p-admin', false);
        assert.equal(res.ok, false);
        assert.equal(directDbTouched, false);
        assert.match(res.error || '', /Impossible de modifier le statut du compte/);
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

    it('returns ok: false with empty array in fetchAdminPointagesRange when session is missing', async (t) => {
      const origNav = globalThis.navigator;
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
      });
      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: null },
        error: null,
      }));

      try {
        const res = await fetchAdminPointagesRange('2026-10-01', '2026-10-31', false);
        assert.equal(res.ok, false);
        assert.deepEqual(res.data, []);
        assert.match(res.error || '', /Session expirée ou absente/);
      } finally {
        sessionStub.mock.restore();
        Object.defineProperty(globalThis, 'navigator', {
          value: origNav,
          configurable: true,
        });
      }
    });
  });

  describe('5. SQL Hardening Migration & Release Checklist', () => {
    it('ships additive idempotent RLS hardening SQL migration with all security rules', () => {
      const sqlPath = resolve(projectRoot, 'supabase/migrations/20261230_v1_security_hardening.sql');
      assert.ok(existsSync(sqlPath));
      const sql = read('supabase/migrations/20261230_v1_security_hardening.sql');

      assert.doesNotMatch(sql, /DROP TABLE/i);
      assert.doesNotMatch(sql, /TRUNCATE/i);
      assert.match(sql, /CREATE OR REPLACE FUNCTION public\.is_active_user\(\)/);
      assert.match(sql, /CREATE OR REPLACE FUNCTION public\.is_active_supervisor\(\)/);
      assert.match(sql, /CREATE OR REPLACE FUNCTION public\.is_active_admin\(\)/);
      assert.match(sql, /p\.is_active = true/);
      assert.match(sql, /auth\.uid\(\) = profile_id AND public\.is_active_user\(\)/);
      const sqlWithoutComments = sql
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n');
      assert.doesNotMatch(sqlWithoutComments, /OR auth\.uid\(\) IS NULL/);
      assert.doesNotMatch(sql, /FROM public\.chat_channel_members m\s+WHERE m\.channel_id = c\.id/);
      assert.match(sql, /bucket_id = 'chantier-documents'\s+AND public\.is_active_user\(\)/);
      assert.match(sql, /REVOKE ALL ON FUNCTION public\.guard_profile_sensitive_columns\(\) FROM PUBLIC/);
      assert.match(sql, /REVOKE ALL ON FUNCTION public\.can_access_chat_channel\(UUID\) FROM PUBLIC/);
      assert.match(sql, /REVOKE ALL ON FUNCTION public\.can_join_chat_channel\(UUID\) FROM PUBLIC/);
      assert.match(sql, /REVOKE ALL ON FUNCTION public\.can_post_in_chat_channel\(UUID\) FROM PUBLIC/);
    });

    it('does not delete synced local rows in fetchAdminPointagesRange when pagination hits the 20000-row cap', async (t) => {
      const origNav = globalThis.navigator;
      const origIndexedDB = globalThis.indexedDB;
      Object.defineProperty(globalThis, 'navigator', {
        value: { onLine: true },
        configurable: true,
      });
      Object.defineProperty(globalThis, 'indexedDB', {
        value: {},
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
                    const batch = Array.from({ length: toIdx - fromIdx + 1 }, (_, i) => ({
                      id: `pt-${fromIdx + i}`,
                      profile_id: 'p-ouvrier',
                      chantier_id: null,
                      date: '2026-10-12',
                      heures_totales: 7,
                      temps_pause: 0.5,
                      heures_sup: 0,
                    }));
                    return { data: batch, error: null };
                  },
                }),
              }),
            }),
          }),
        }),
      }));

      let bulkDeleteCalled = false;
      const ptWhere = t.mock.method(db.pointages, 'where', () => ({
        between: () => ({
          toArray: async () => [{ id: 'beyond-cap-synced', profile_id: 'p-ouvrier', date: '2026-10-01', synced: true }],
        }),
      }));
      const ptDel = t.mock.method(db.pointages, 'bulkDelete', async () => {
        bulkDeleteCalled = true;
      });
      const ptPut = t.mock.method(db.pointages, 'bulkPut', async () => undefined);

      try {
        const res = await fetchAdminPointagesRange('2026-01-01', '2026-12-31', false);
        assert.equal(res.ok, true);
        assert.equal(rangeCalls, 20);
        assert.equal(res.data?.length, 20000);
        assert.equal(bulkDeleteCalled, false);
      } finally {
        sessionStub.mock.restore();
        fromStub.mock.restore();
        ptWhere.mock.restore();
        ptDel.mock.restore();
        ptPut.mock.restore();
        Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
        Object.defineProperty(globalThis, 'indexedDB', { value: origIndexedDB, configurable: true });
      }
    });

    it('guards triggerSync chat sync behind requiresRealAuth and fetchAdminPointagesRange deletes behind isComplete', () => {
      const syncSrc = read('src/lib/sync.ts');
      assert.match(
        syncSrc,
        /if \(!pointagesResult\.requiresRealAuth\)\s*\{[\s\S]*syncPendingChatMessages\(\)/
      );

      const adminSvc = read('src/lib/adminUsersService.ts');
      assert.match(adminSvc, /if \(isComplete\)\s*\{\s*const staleSyncedIds/);
      assert.match(adminSvc, /\.order\('id', \{ ascending: true \}\)/);
    });

    it('ships docs/RELEASE_CHECKLIST_V1.md covering manual Supabase, Auth, Edge Function and GitHub checks', () => {
      const guidePath = resolve(projectRoot, 'docs/RELEASE_CHECKLIST_V1.md');
      assert.ok(existsSync(guidePath));
      const guide = read('docs/RELEASE_CHECKLIST_V1.md');
      assert.match(guide, /supabase_clean_seed\.sql/);
      assert.match(guide, /20261230_v1_security_hardening\.sql/);
      assert.match(guide, /admin-users/);
      assert.match(guide, /CORS/);
      assert.match(guide, /VITE_SUPABASE_PUBLISHABLE_KEY/);
    });
  });
});
