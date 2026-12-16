/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  attemptOpenSignedDocument,
  buildChantierDocumentStoragePath,
  canDeleteChantierDocument,
  CHANTIER_DOCUMENTS_BUCKET,
  formatFileSize,
  getDefaultDocumentDisplayName,
  getDocumentCategoryInfo,
  MAX_CHANTIER_DOCUMENT_NAME_LENGTH,
  MAX_CHANTIER_DOCUMENT_SIZE_BYTES,
  resolveDocumentMimeType,
  sanitizeStorageFileName,
  truncateDocumentFileName,
  validateChantierDocumentFile,
} from '../lib/chantierDocumentsUtils.ts';
import {
  deleteChantierDocument,
  fetchChantierDocuments,
  getChantierDocumentSignedUrl,
  uploadChantierDocument,
} from '../lib/chantierDocumentsService.ts';
import { supabase } from '../lib/supabase.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = resolve(__dirname, '../..');

function withMockBrowserGlobals(
  opts: { isOnline: boolean; isDemoFlag?: boolean },
  fn: () => Promise<void>
): Promise<void> {
  const origNav = globalThis.navigator;
  const origLocalStorage = globalThis.localStorage;

  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: opts.isOnline },
    configurable: true,
  });

  const store = new Map<string, string>();
  if (opts.isDemoFlag) {
    store.set('paysage_is_demo', 'true');
  }
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
    configurable: true,
  });

  return fn().finally(() => {
    Object.defineProperty(globalThis, 'navigator', {
      value: origNav,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'localStorage', {
      value: origLocalStorage,
      configurable: true,
    });
  });
}

describe('Documents partagés par chantier (Supabase Storage + RLS + UI)', () => {
  const migrationPath = resolve(
    projectRoot,
    'supabase/migrations/20261216_chantier_documents.sql'
  );
  const guidePath = resolve(projectRoot, 'supabase/DOCUMENTS_MIGRATION.md');

  describe('1. Migration SQL Supabase (table + bucket Storage + RLS)', () => {
    it('defines idempotent SQL script with chantier_documents table and private 20 Mo bucket', () => {
      assert.ok(existsSync(migrationPath), 'SQL migration file must exist');
      assert.ok(existsSync(guidePath), 'SQL migration guide must exist');

      const sql = readFileSync(migrationPath, 'utf-8');
      assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.chantier_documents/i);
      assert.match(
        sql,
        /chantier_id UUID NOT NULL REFERENCES public\.chantiers\(id\) ON DELETE CASCADE/i
      );
      assert.match(
        sql,
        /uploaded_by UUID NOT NULL DEFAULT auth\.uid\(\) REFERENCES public\.profiles\(id\) ON DELETE CASCADE/i
      );
      assert.match(sql, /size_bytes BIGINT NOT NULL CHECK \(size_bytes > 0 AND size_bytes <= 20971520\)/i);

      assert.match(sql, /INSERT INTO storage\.buckets/i);
      assert.match(sql, /'chantier-documents'/);
      assert.match(sql, /20971520/);
      assert.match(sql, /ON CONFLICT \(id\) DO UPDATE/i);
      assert.doesNotMatch(
        sql,
        /ALTER TABLE storage\.objects ENABLE ROW LEVEL SECURITY/i,
        'Must not attempt ALTER TABLE storage.objects which fails for non-owner in SQL Editor'
      );
    });

    it('configures RLS for authenticated read/upload and author or supervisor delete', () => {
      const sql = readFileSync(migrationPath, 'utf-8');

      assert.match(sql, /ALTER TABLE public\.chantier_documents ENABLE ROW LEVEL SECURITY;/);
      assert.match(
        sql,
        /CREATE POLICY "chantier_documents_select_policy"[\s\S]*?TO authenticated[\s\S]*?USING \(true\)/i
      );
      assert.match(
        sql,
        /CREATE POLICY "chantier_documents_insert_policy"[\s\S]*?TO authenticated[\s\S]*?WITH CHECK \(uploaded_by = auth\.uid\(\)\)/i
      );
      assert.match(
        sql,
        /CREATE POLICY "chantier_documents_delete_policy"[\s\S]*?uploaded_by = auth\.uid\(\)[\s\S]*?role IN \('chef_equipe', 'admin'\)/i
      );

      assert.match(sql, /CREATE POLICY "chantier_documents_storage_select"/i);
      assert.match(sql, /CREATE POLICY "chantier_documents_storage_insert"/i);
      assert.match(sql, /CREATE POLICY "chantier_documents_storage_delete"/i);
    });
  });

  describe('2. Validation pure, formats autorisés, nommage & permissions', () => {
    it('accepts all allowed document and plan image formats up to 20 Mo', () => {
      const validFiles = [
        { name: 'plan.pdf', size: 1024, type: 'application/pdf' },
        { name: 'devis.doc', size: 2048, type: 'application/msword' },
        {
          name: 'cctp.docx',
          size: 4096,
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        },
        { name: 'quantitatif.xls', size: 1024, type: 'application/vnd.ms-excel' },
        {
          name: 'budget.xlsx',
          size: 2048,
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
        { name: 'liste.csv', size: 512, type: 'text/csv' },
        { name: 'notes.txt', size: 256, type: 'text/plain' },
        { name: 'croquis.jpg', size: 10000, type: 'image/jpeg' },
        { name: 'scan.png', size: 10000, type: 'image/png' },
        { name: 'vue.webp', size: 10000, type: 'image/webp' },
        { name: 'photo_iphone.heic', size: 10000, type: '' },
        { name: 'photo_ipad.heif', size: 10000, type: 'application/octet-stream' },
        { name: 'android.jpeg', size: 10000, type: 'image/jpg' },
        { name: 'notes_utf8.txt', size: 512, type: 'text/plain;charset=utf-8' },
        { name: 'export_win.csv', size: 512, type: 'text/x-csv;charset=utf-8' },
        { name: 'export_alt.csv', size: 512, type: 'application/x-csv' },
        { name: 'exact_limit.pdf', size: MAX_CHANTIER_DOCUMENT_SIZE_BYTES, type: 'application/pdf' },
      ];

      for (const f of validFiles) {
        const res = validateChantierDocumentFile(f, 'Plan validé');
        assert.equal(res.ok, true, `Expected ${f.name} (${f.type}) to be accepted`);
      }

      assert.equal(
        resolveDocumentMimeType({ name: 'notes.txt', type: 'text/plain;charset=utf-8' }),
        'text/plain'
      );
      assert.equal(
        resolveDocumentMimeType({ name: 'data.csv', type: 'text/comma-separated-values' }),
        'text/csv'
      );
      const longTruncated = truncateDocumentFileName(`${'a'.repeat(270)}.pdf`, 255);
      assert.equal(longTruncated.length, 255);
      assert.ok(longTruncated.endsWith('.pdf'));
    });

    it('rejects oversized files (> 20 Mo), empty files, disallowed extensions, and invalid names', () => {
      assert.equal(validateChantierDocumentFile(null, 'Test').ok, false);
      assert.equal(
        validateChantierDocumentFile({ name: 'vide.pdf', size: 0, type: 'application/pdf' }, 'Vide').ok,
        false
      );

      const tooBig = validateChantierDocumentFile(
        { name: 'gros.pdf', size: MAX_CHANTIER_DOCUMENT_SIZE_BYTES + 1, type: 'application/pdf' },
        'Gros plan'
      );
      assert.equal(tooBig.ok, false);
      if (!tooBig.ok) {
        assert.match(tooBig.error, /20 Mo/);
      }

      // Spoofed MIME on dangerous extension must be rejected
      assert.equal(
        resolveDocumentMimeType({ name: 'script.exe', type: 'application/pdf' }),
        null
      );
      assert.equal(
        resolveDocumentMimeType({ name: 'vector.svg', type: 'image/svg+xml' }),
        null
      );
      assert.equal(
        resolveDocumentMimeType({ name: 'fake.pdf', type: 'application/x-msdownload' }),
        null
      );

      // Blank or too long custom name
      assert.equal(
        validateChantierDocumentFile({ name: 'ok.pdf', size: 100, type: 'application/pdf' }, '   ').ok,
        false
      );
      assert.equal(
        validateChantierDocumentFile(
          { name: 'ok.pdf', size: 100, type: 'application/pdf' },
          'a'.repeat(MAX_CHANTIER_DOCUMENT_NAME_LENGTH + 1)
        ).ok,
        false
      );
    });

    it('sanitizes storage paths, formats sizes, and computes default display names', () => {
      assert.equal(getDefaultDocumentDisplayName("Plan d'aménagement v2.pdf"), "Plan d'aménagement v2");
      assert.equal(sanitizeStorageFileName("Plan d'été (N°1).pdf"), 'Plan_d_ete_N_1.pdf');
      assert.equal(
        buildChantierDocumentStoragePath('ch-1', 'doc-2', 'Devis client.docx'),
        'ch-1/doc-2-Devis_client.docx'
      );
      assert.equal(formatFileSize(500), '500 o');
      assert.equal(formatFileSize(1536), '2 Ko');
      assert.equal(formatFileSize(2 * 1024 * 1024 + 512 * 1024), '2,5 Mo');
      assert.equal(getDocumentCategoryInfo('application/pdf', 'a.pdf').badge, 'PDF');
      assert.equal(getDocumentCategoryInfo('image/png', 'a.png').isImage, true);
      assert.equal(getDocumentCategoryInfo('text/csv', 'a.csv').badge, 'CSV');
    });

    it('enforces delete permissions: uploader OR chef_equipe/admin only', () => {
      const doc = { uploaded_by: 'worker-1' };
      assert.equal(canDeleteChantierDocument(doc, null, 'admin'), false);
      assert.equal(canDeleteChantierDocument(doc, 'worker-1', 'ouvrier'), true);
      assert.equal(canDeleteChantierDocument(doc, 'worker-2', 'ouvrier'), false);
      assert.equal(canDeleteChantierDocument(doc, 'worker-2', 'apprenti'), false);
      assert.equal(canDeleteChantierDocument(doc, 'worker-2', 'stagiaire'), false);
      assert.equal(canDeleteChantierDocument(doc, 'chef-1', 'chef_equipe'), true);
      assert.equal(canDeleteChantierDocument(doc, 'admin-1', 'admin'), true);
    });
  });

  describe('3. Service Supabase Storage & isolation Démo locale', () => {
    it('blocks upload, delete, signed URL and isolates listing in Demo mode', async (t) => {
      const fromStub = t.mock.method(supabase, 'from', () => {
        throw new Error('Must not query Supabase DB in Demo mode');
      });
      const storageStub = t.mock.method(supabase.storage, 'from', () => {
        throw new Error('Must not call Supabase Storage in Demo mode');
      });

      try {
        await withMockBrowserGlobals({ isOnline: true, isDemoFlag: true }, async () => {
          const listed = await fetchChantierDocuments('ch-1', true);
          assert.deepEqual(listed.documents, []);

          const fakeFile = { name: 'plan.pdf', size: 1024, type: 'application/pdf' } as unknown as File;
          const upRes = await uploadChantierDocument({
            chantierId: 'ch-1',
            file: fakeFile,
            customName: 'Plan Démo',
            isDemo: true,
          });
          assert.equal(upRes.ok, false);
          assert.match(upRes.error ?? '', /Connexion Supabase requise/);

          const delRes = await deleteChantierDocument({
            doc: {
              id: 'd1',
              chantier_id: 'ch-1',
              uploaded_by: 'u1',
              name: 'Doc',
              file_name: 'doc.pdf',
              storage_path: 'ch-1/d1-doc.pdf',
              mime_type: 'application/pdf',
              size_bytes: 100,
              created_at: '2026-12-16T10:00:00Z',
            },
            currentUserRole: 'admin',
            isDemo: true,
          });
          assert.equal(delRes.ok, false);
          assert.match(delRes.error ?? '', /Connexion Supabase requise/);

          const urlRes = await getChantierDocumentSignedUrl('ch-1/d1-doc.pdf', true);
          assert.equal(urlRes.ok, false);
          assert.match(urlRes.error ?? '', /Connexion Supabase requise/);
        });
      } finally {
        fromStub.mock.restore();
        storageStub.mock.restore();
      }
    });

    it('blocks upload, delete, and flags missing session on fetch when no real Supabase session is active', async (t) => {
      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: null },
        error: null,
      }));

      try {
        await withMockBrowserGlobals({ isOnline: true, isDemoFlag: false }, async () => {
          const fetched = await fetchChantierDocuments('ch-1', false);
          assert.deepEqual(fetched.documents, []);
          assert.equal(fetched.requiresAuth, true);
          assert.match(fetched.error ?? '', /Connexion Supabase requise/);

          const fakeFile = { name: 'plan.pdf', size: 1024, type: 'application/pdf' } as unknown as File;
          const upRes = await uploadChantierDocument({
            chantierId: 'ch-1',
            file: fakeFile,
            customName: 'Plan sans session',
            isDemo: false,
          });
          assert.equal(upRes.ok, false);
          assert.match(upRes.error ?? '', /Connexion Supabase requise/);
        });
      } finally {
        sessionStub.mock.restore();
      }
    });

    it('uploads to Storage + inserts metadata row, and rolls back Storage if SQL insert fails', async (t) => {
      const uploadedCalls: Array<{ bucket: string; path: string; contentType?: string }> = [];
      const removedPaths: string[] = [];

      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: { user: { id: 'user-123' } } },
        error: null,
      }));

      const storageStub = t.mock.method(supabase.storage, 'from', (bucket: string) => ({
        upload: async (path: string, _file: File, options?: { contentType?: string }) => {
          uploadedCalls.push({ bucket, path, contentType: options?.contentType });
          return { data: { path }, error: null };
        },
        remove: async (paths: string[]) => {
          removedPaths.push(...paths);
          return { data: [], error: null };
        },
      }));

      let shouldFailDbInsert = false;
      const fromStub = t.mock.method(supabase, 'from', () => ({
        insert: (row: Record<string, unknown>) => ({
          select: () => ({
            single: async () =>
              shouldFailDbInsert
                ? {
                    data: null,
                    error: { message: 'RLS violation' },
                  }
                : {
                    data: {
                      ...row,
                      created_at: '2026-12-16T12:00:00.000Z',
                    },
                    error: null,
                  },
          }),
        }),
      }));

      try {
        await withMockBrowserGlobals({ isOnline: true, isDemoFlag: false }, async () => {
          const fakeFile = { name: 'Plan Jardin.pdf', size: 2048, type: 'application/pdf' } as unknown as File;
          const res = await uploadChantierDocument({
            chantierId: 'ch-abc',
            file: fakeFile,
            customName: 'Plan implantation v1',
            isDemo: false,
          });

          assert.equal(res.ok, true);
          assert.equal(res.data?.name, 'Plan implantation v1');
          assert.equal(res.data?.uploaded_by, 'user-123');
          assert.equal(uploadedCalls.length, 1);
          assert.equal(uploadedCalls[0].bucket, CHANTIER_DOCUMENTS_BUCKET);
          assert.ok(uploadedCalls[0].path.startsWith('ch-abc/'));
          assert.equal(uploadedCalls[0].contentType, 'application/pdf');
          assert.equal(removedPaths.length, 0);
        });

        // 2. Rollback path when SQL insert fails
        shouldFailDbInsert = true;

        await withMockBrowserGlobals({ isOnline: true, isDemoFlag: false }, async () => {
          const fakeFile = { name: 'Plan.pdf', size: 2048, type: 'application/pdf' } as unknown as File;
          const failRes = await uploadChantierDocument({
            chantierId: 'ch-abc',
            file: fakeFile,
            customName: 'Plan rejeté',
            isDemo: false,
          });

          assert.equal(failRes.ok, false);
          assert.match(failRes.error ?? '', /RLS violation/);
          assert.equal(removedPaths.length, 1, 'Orphan file in Storage must be removed on DB failure');
        });
      } finally {
        sessionStub.mock.restore();
        storageStub.mock.restore();
        fromStub.mock.restore();
      }
    });

    it('deletes DB row first then Storage object, leaving Storage untouched on DB RLS failure', async (t) => {
      const callOrder: string[] = [];
      const removedPaths: string[] = [];
      const deletedDbIds: string[] = [];

      let activeUserId = 'other-worker';
      let dbDeleteError: { message: string } | null = null;
      let storageDeleteError: { message: string } | null = null;

      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: { user: { id: activeUserId } } },
        error: null,
      }));
      const storageStub = t.mock.method(supabase.storage, 'from', () => ({
        remove: async (paths: string[]) => {
          callOrder.push('storage');
          if (storageDeleteError) {
            return { data: null, error: storageDeleteError };
          }
          removedPaths.push(...paths);
          return { data: [], error: null };
        },
      }));
      const fromStub = t.mock.method(supabase, 'from', () => ({
        delete: () => ({
          eq: async (_col: string, id: string) => {
            callOrder.push('db');
            if (dbDeleteError) {
              return { error: dbDeleteError };
            }
            deletedDbIds.push(id);
            return { error: null };
          },
        }),
      }));

      const doc = {
        id: 'doc-99',
        chantier_id: 'ch-1',
        uploaded_by: 'author-1',
        name: 'Devis',
        file_name: 'devis.pdf',
        storage_path: 'ch-1/doc-99-devis.pdf',
        mime_type: 'application/pdf',
        size_bytes: 1024,
        created_at: '2026-12-16T10:00:00Z',
      };

      try {
        await withMockBrowserGlobals({ isOnline: true, isDemoFlag: false }, async () => {
          // Other worker denied
          const denied = await deleteChantierDocument({
            doc,
            currentUserRole: 'ouvrier',
            isDemo: false,
          });
          assert.equal(denied.ok, false);
          assert.equal(removedPaths.length, 0);
          assert.equal(deletedDbIds.length, 0);

          // DB RLS error leaves Storage untouched
          activeUserId = 'author-1';
          dbDeleteError = { message: 'RLS denied' };
          const dbFailed = await deleteChantierDocument({
            doc,
            currentUserRole: 'ouvrier',
            isDemo: false,
          });
          assert.equal(dbFailed.ok, false);
          assert.equal(dbFailed.data?.dbDeleted, undefined);
          assert.equal(removedPaths.length, 0, 'Storage must not be deleted when DB delete fails');

          // Author allowed -> DB deleted first, then Storage
          dbDeleteError = null;
          callOrder.length = 0;
          const allowedAuthor = await deleteChantierDocument({
            doc,
            currentUserRole: 'ouvrier',
            isDemo: false,
          });
          assert.equal(allowedAuthor.ok, true);
          assert.deepEqual(callOrder, ['db', 'storage']);
          assert.deepEqual(removedPaths, ['ch-1/doc-99-devis.pdf']);
          assert.deepEqual(deletedDbIds, ['doc-99']);

          // DB deleted but Storage cleanup fails -> reports dbDeleted: true so UI does not keep a ghost row
          storageDeleteError = { message: 'Storage timeout' };
          const partial = await deleteChantierDocument({
            doc,
            currentUserRole: 'chef_equipe',
            isDemo: false,
          });
          assert.equal(partial.ok, false);
          assert.equal(partial.data?.dbDeleted, true);
          assert.match(partial.error ?? '', /Storage timeout/);

          // Supervisor allowed even if not author
          storageDeleteError = null;
          activeUserId = 'chef-9';
          const allowedChef = await deleteChantierDocument({
            doc,
            currentUserRole: 'chef_equipe',
            isDemo: false,
          });
          assert.equal(allowedChef.ok, true);
        });
      } finally {
        sessionStub.mock.restore();
        storageStub.mock.restore();
        fromStub.mock.restore();
      }
    });

    it('re-wraps Blob/File with canonical MIME type when file.type is empty or alias (storage-js FormData fix)', async (t) => {
      const uploadedBodies: Array<{ body: unknown; contentType?: string }> = [];

      const sessionStub = t.mock.method(supabase.auth, 'getSession', async () => ({
        data: { session: { user: { id: 'user-ios' } } },
        error: null,
      }));
      const storageStub = t.mock.method(supabase.storage, 'from', () => ({
        upload: async (path: string, body: unknown, options?: { contentType?: string }) => {
          uploadedBodies.push({ body, contentType: options?.contentType });
          return { data: { path }, error: null };
        },
        remove: async () => ({ data: [], error: null }),
      }));
      const fromStub = t.mock.method(supabase, 'from', () => ({
        insert: (row: Record<string, unknown>) => ({
          select: () => ({
            single: async () => ({
              data: { ...row, created_at: '2026-12-16T12:00:00.000Z' },
              error: null,
            }),
          }),
        }),
      }));

      try {
        await withMockBrowserGlobals({ isOnline: true, isDemoFlag: false }, async () => {
          const heicEmptyType = new File(['heic-binary-content'], 'photo_chantier.heic', {
            type: '',
          });
          const resHeic = await uploadChantierDocument({
            chantierId: 'ch-1',
            file: heicEmptyType,
            customName: 'Photo terrain HEIC',
            isDemo: false,
          });
          assert.equal(resHeic.ok, true);

          const csvAliasType = new File(['col1,col2\n1,2'], 'metres.csv', {
            type: 'text/x-csv',
          });
          const resCsv = await uploadChantierDocument({
            chantierId: 'ch-1',
            file: csvAliasType,
            customName: 'Métrés CSV',
            isDemo: false,
          });
          assert.equal(resCsv.ok, true);

          assert.equal(uploadedBodies.length, 2);
          const firstBlob = uploadedBodies[0].body as Blob;
          assert.ok(firstBlob instanceof Blob);
          assert.equal(firstBlob.type, 'image/heic');
          assert.equal(firstBlob.size, heicEmptyType.size);
          assert.equal(uploadedBodies[0].contentType, 'image/heic');

          const secondBlob = uploadedBodies[1].body as Blob;
          assert.ok(secondBlob instanceof Blob);
          assert.equal(secondBlob.type, 'text/csv');
          assert.equal(secondBlob.size, csvAliasType.size);
          assert.equal(uploadedBodies[1].contentType, 'text/csv');
        });
      } finally {
        sessionStub.mock.restore();
        storageStub.mock.restore();
        fromStub.mock.restore();
      }
    });

    it('exposes clickable fallback link when window.open is blocked (iOS Safari / PWA standalone)', () => {
      const doc = { id: 'doc-ios-1', name: 'Plan terrasse' };
      const url = 'https://example.supabase.co/storage/v1/object/sign/chantier-documents/plan.pdf?token=abc';

      // Desktop / allowed popup -> must NOT pass noopener/noreferrer (which makes window.open return null by spec)
      // and must clear opener on the opened WindowProxy
      const openCalls: Array<{ url: string; target: string; argCount: number }> = [];
      const mockWindow = { closed: false, opener: { location: 'app' } as unknown };
      const allowed = attemptOpenSignedDocument(doc, url, (...args) => {
        openCalls.push({ url: args[0], target: args[1], argCount: args.length });
        return mockWindow;
      });
      assert.equal(allowed, null);
      assert.equal(openCalls.length, 1);
      assert.equal(openCalls[0].url, url);
      assert.equal(openCalls[0].target, '_blank');
      assert.equal(openCalls[0].argCount, 2, 'Must not pass windowFeatures with noopener/noreferrer');
      assert.equal(mockWindow.opener, null, 'Must sever window.opener after opening');

      // Blocked popup returning dummy closed window -> returns fallback link metadata
      const blockedClosed = attemptOpenSignedDocument(doc, url, () => ({ closed: true }));
      assert.deepEqual(blockedClosed, {
        docId: 'doc-ios-1',
        name: 'Plan terrasse',
        url,
      });

      // Blocked by WebKit / iOS popup-blocker -> returns fallback link metadata
      const blockedNull = attemptOpenSignedDocument(doc, url, () => null);
      assert.deepEqual(blockedNull, {
        docId: 'doc-ios-1',
        name: 'Plan terrasse',
        url,
      });

      const blockedThrow = attemptOpenSignedDocument(doc, url, () => {
        throw new Error('Blocked');
      });
      assert.deepEqual(blockedThrow, {
        docId: 'doc-ios-1',
        name: 'Plan terrasse',
        url,
      });

      const noOpenFn = attemptOpenSignedDocument(doc, url, undefined);
      assert.deepEqual(noOpenFn, {
        docId: 'doc-ios-1',
        name: 'Plan terrasse',
        url,
      });
    });
  });

  describe('4. Contrats UI, Mode Sombre, Accessibilité & Taille des composants', () => {
    it('keeps ChantierDocumentsSection, ChantierDocumentRow, ChantierDocumentUploadModal and ChantierDetail concise (<= 300 lines) with dark mode & 48px targets', () => {
      const files = [
        'src/components/chantiers/ChantierDocumentsSection.tsx',
        'src/components/chantiers/ChantierDocumentRow.tsx',
        'src/components/chantiers/ChantierDocumentUploadModal.tsx',
        'src/pages/ChantierDetail.tsx',
      ];
      for (const rel of files) {
        const content = readFileSync(resolve(projectRoot, rel), 'utf-8');
        const lineCount = content.split('\n').length;
        assert.ok(lineCount <= 300, `${rel} should stay <= 300 lines (got ${lineCount})`);
      }

      const sectionSrc = readFileSync(
        resolve(projectRoot, 'src/components/chantiers/ChantierDocumentsSection.tsx'),
        'utf-8'
      );
      const rowSrc = readFileSync(
        resolve(projectRoot, 'src/components/chantiers/ChantierDocumentRow.tsx'),
        'utf-8'
      );
      const modalSrc = readFileSync(
        resolve(projectRoot, 'src/components/chantiers/ChantierDocumentUploadModal.tsx'),
        'utf-8'
      );
      const hookSrc = readFileSync(
        resolve(projectRoot, 'src/hooks/useChantierDetail.ts'),
        'utf-8'
      );
      const viteSrc = readFileSync(resolve(projectRoot, 'vite.config.ts'), 'utf-8');
      const guideSrc = readFileSync(guidePath, 'utf-8');

      assert.match(sectionSrc, /dark:bg-\[#172322\]/);
      assert.match(sectionSrc, /min-h-\[48px\]/);
      assert.match(sectionSrc, /documentsError/);
      assert.match(sectionSrc, /fallbackLink/);
      assert.match(sectionSrc, /target="_blank"/);
      assert.match(sectionSrc, /rel="noopener noreferrer"/);
      assert.match(sectionSrc, /onClearFallbackLink/);
      assert.match(rowSrc, /min-h-\[48px\]/);
      assert.match(rowSrc, /dark:bg-\[#1E2E2C\]/);
      assert.match(modalSrc, /dark:bg-\[#172322\]/);
      assert.match(modalSrc, /min-h-\[48px\]/);
      assert.match(modalSrc, /Nom du document/);
      assert.match(modalSrc, /setErrorMessage\(res\.error/);
      assert.match(hookSrc, /syncEngine\.subscribe[\s\S]*?loadDocs/);
      assert.match(hookSrc, /setDocumentsRequiresAuth\(false\)/);
      assert.match(hookSrc, /documentFallbackLink/);
      assert.match(viteSrc, /navigateFallbackDenylist:\s*\[\s*\/\\\/supabase-proxy\\\/\//);
      assert.match(guideSrc, /42501: must be owner of table objects/);
    });

    it('isolates Demo cache in db.ts and AuthContext.tsx before clearing documents', () => {
      const dbSrc = readFileSync(resolve(projectRoot, 'src/lib/db.ts'), 'utf-8');
      const authSrc = readFileSync(resolve(projectRoot, 'src/context/AuthContext.tsx'), 'utf-8');

      assert.match(dbSrc, /version\(4\)\.stores/);
      assert.match(dbSrc, /chantier_documents:/);
      assert.match(authSrc, /db\.chantier_documents\.clear/);
      assert.match(
        authSrc,
        /loginDemo[\s\S]*?localStorage\.setItem\(LOCAL_STORAGE_IS_DEMO_KEY, 'true'\)[\s\S]*?db\.chantier_documents\.clear/
      );
    });
  });
});
