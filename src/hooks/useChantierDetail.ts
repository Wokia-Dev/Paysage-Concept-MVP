import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { db, getTodayDateString } from '../lib/db';
import { syncEngine } from '../lib/sync';
import {
  applyBatchAffectations,
  toggleWorkerAffectation,
  updateChantierStatut,
  type BatchAffectationPayload,
} from '../lib/chantiersService';
import {
  deleteChantierDocument,
  fetchChantierDocuments,
  getChantierDocumentSignedUrl,
  loadLocalChantierDocuments,
  uploadChantierDocument,
} from '../lib/chantierDocumentsService';
import {
  attemptOpenSignedDocument,
  type DocumentFallbackLink,
} from '../lib/chantierDocumentsUtils';
import { formatBatchAffectationFeedback } from '../lib/affectationsUtils';
import { isSupervisorRole } from '../lib/formatters';
import type {
  Affectation,
  Chantier,
  ChantierDocument,
  ChantierStatut,
  Profile,
} from '../types/database';

export function useChantierDetail(
  id: string | undefined,
  profile: Profile | null,
  options?: { isDemo?: boolean; isOnline?: boolean }
) {
  const isDemo = options?.isDemo ?? false;
  const isOnline = options?.isOnline ?? (typeof navigator !== 'undefined' ? navigator.onLine : true);

  const [chantier, setChantier] = useState<Chantier | null>(null);
  const [allChantiers, setAllChantiers] = useState<Chantier[]>([]);
  const [teamMembers, setTeamMembers] = useState<Profile[]>([]);
  const [allProfiles, setAllProfiles] = useState<Profile[]>([]);
  const [affectations, setAffectations] = useState<Affectation[]>([]);
  const [allAffectations, setAllAffectations] = useState<Affectation[]>([]);
  const [documentsState, setDocumentsState] = useState<{
    chantierId: string | null;
    items: ChantierDocument[];
  }>({ chantierId: null, items: [] });
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [documentsError, setDocumentsError] = useState<string | null>(null);
  const [documentsRequiresAuth, setDocumentsRequiresAuth] = useState(false);
  const [uploadingDocument, setUploadingDocument] = useState(false);
  const [deletingDocumentId, setDeletingDocumentId] = useState<string | null>(null);
  const [openingDocumentId, setOpeningDocumentId] = useState<string | null>(null);
  const [documentFallbackLinkState, setDocumentFallbackLinkState] = useState<{
    chantierId: string;
    link: DocumentFallbackLink;
  } | null>(null);
  const [targetDate, setTargetDate] = useState<string>(() => getTodayDateString(0));
  const [loading, setLoading] = useState(true);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [actionFeedbackType, setActionFeedbackType] = useState<'success' | 'error'>('success');
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const docsRequestSeqRef = useRef(0);
  const docsInFlightIdRef = useRef<string | null>(null);

  const isSupervisor = isSupervisorRole(profile?.role);

  const showFeedback = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    setActionFeedbackType(type);
    setActionFeedback(msg);
    feedbackTimerRef.current = setTimeout(() => {
      setActionFeedback(null);
      feedbackTimerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const refreshChantierData = useCallback(async () => {
    if (!id) {
      setChantier(null);
      setLoading(false);
      return;
    }
    try {
      const [found, globalAffs, allProfs, globalChantiers] = await Promise.all([
        db.chantiers.get(id),
        db.affectations.toArray(),
        db.profiles.toArray(),
        db.chantiers.toArray(),
      ]);

      setAllChantiers(globalChantiers);
      setAllAffectations(globalAffs);

      if (found) {
        const chantierAffs = globalAffs.filter((a) => a.chantier_id === id);
        setChantier(found);
        setAffectations(chantierAffs);
        setAllProfiles(allProfs.filter((p) => p.is_active !== false));

        const dayAffs = chantierAffs.filter((a) => a.date_intervention === targetDate);
        const profileIds = Array.from(new Set(dayAffs.map((a) => a.profile_id)));
        const activeMembers = allProfs.filter((p) => profileIds.includes(p.id));
        setTeamMembers(activeMembers);
      } else {
        setChantier(null);
        setAffectations([]);
        setTeamMembers([]);
      }
    } catch (err) {
      console.error('Erreur chargement chantier:', err);
    } finally {
      setLoading(false);
    }
  }, [id, targetDate]);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      if (isMounted) await refreshChantierData();
    };
    void load();

    const unsub = syncEngine.subscribe(() => {
      if (isMounted) void refreshChantierData();
    });
    return () => {
      isMounted = false;
      unsub();
    };
  }, [refreshChantierData]);

  useEffect(() => {
    if (!id || isDemo) return;
    let isMounted = true;

    const loadDocs = async (opts?: { silent?: boolean; skipIfInFlight?: boolean }) => {
      if (opts?.skipIfInFlight && docsInFlightIdRef.current === id) {
        return;
      }

      const seq = ++docsRequestSeqRef.current;
      docsInFlightIdRef.current = id;

      try {
        const localDocs = await loadLocalChantierDocuments(id, false);
        if (!isMounted || docsRequestSeqRef.current !== seq) return;
        setDocumentsState({ chantierId: id, items: localDocs });
        if (!opts?.silent) {
          setDocumentsError(null);
          setDocumentsRequiresAuth(false);
          setDocumentsLoading(true);
        }

        const res = await fetchChantierDocuments(id, false);
        if (!isMounted || docsRequestSeqRef.current !== seq) return;
        setDocumentsState({ chantierId: id, items: res.documents });
        if (res.requiresAuth) {
          setDocumentsRequiresAuth(true);
          setDocumentsError(null);
        } else if (res.error) {
          setDocumentsRequiresAuth(false);
          setDocumentsError(res.error);
        } else {
          setDocumentsRequiresAuth(false);
          setDocumentsError(null);
        }
      } catch (err) {
        console.error('Erreur chargement documents chantier:', err);
        if (isMounted && docsRequestSeqRef.current === seq) {
          setDocumentsError(
            err instanceof Error ? err.message : 'Erreur lors du chargement des documents.'
          );
        }
      } finally {
        if (docsInFlightIdRef.current === id && docsRequestSeqRef.current === seq) {
          docsInFlightIdRef.current = null;
        }
        if (isMounted && docsRequestSeqRef.current === seq) {
          setDocumentsLoading(false);
        }
      }
    };

    void loadDocs();

    const unsub = syncEngine.subscribe(() => {
      if (!isMounted) return;
      if (!syncEngine.getStatus().isSyncing) {
        void loadDocs({ silent: true, skipIfInFlight: true });
      } else {
        const seqAtStart = docsRequestSeqRef.current;
        void loadLocalChantierDocuments(id, false).then((localDocs) => {
          if (
            isMounted &&
            docsRequestSeqRef.current === seqAtStart &&
            docsInFlightIdRef.current !== id
          ) {
            setDocumentsState({ chantierId: id, items: localDocs });
          }
        });
      }
    });

    return () => {
      isMounted = false;
      unsub();
    };
  }, [id, isDemo, isOnline]);

  const handleStatutChange = async (newStatut: ChantierStatut) => {
    if (!chantier) return;
    const res = await updateChantierStatut(chantier.id, newStatut);
    if (!res.ok) {
      showFeedback(res.error || 'Erreur lors de la mise à jour du statut', 'error');
      return;
    }

    setChantier((prev) => (prev ? { ...prev, statut: newStatut } : null));
    showFeedback('Statut du chantier mis à jour', 'success');
  };

  const handleToggleWorker = async (targetWorkerId: string) => {
    if (!chantier) return;

    const existingAff = affectations.find(
      (a) =>
        a.chantier_id === chantier.id &&
        a.profile_id === targetWorkerId &&
        a.date_intervention === targetDate
    );

    const res = await toggleWorkerAffectation({
      chantierId: chantier.id,
      profileId: targetWorkerId,
      dateIntervention: targetDate,
      existingAff,
    });

    if (!res.ok) {
      showFeedback(res.error || "Erreur lors de la modification de l'affectation", 'error');
      return;
    }

    showFeedback(
      res.data?.action === 'removed'
        ? 'Équipier retiré du chantier'
        : 'Équipier affecté au chantier',
      'success'
    );
    await refreshChantierData();
  };

  const handleApplyBatchAffectations = async (
    payload: BatchAffectationPayload
  ): Promise<boolean> => {
    const res = await applyBatchAffectations(payload);
    if (!res.ok) {
      showFeedback(res.error || "Erreur lors de la mise à jour des affectations", 'error');
      return false;
    }

    const added = res.data?.addedCount ?? 0;
    const removed = res.data?.removedCount ?? 0;
    showFeedback(formatBatchAffectationFeedback(added, removed), 'success');

    await refreshChantierData();
    return true;
  };

  const handleUploadDocument = async (
    file: File,
    customName: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!chantier) return { ok: false, error: 'Chantier introuvable' };
    setUploadingDocument(true);
    try {
      const res = await uploadChantierDocument({
        chantierId: chantier.id,
        file,
        customName,
        isDemo,
      });
      if (!res.ok || !res.data) {
        const errMsg = res.error || "Erreur lors de l'envoi du document";
        showFeedback(errMsg, 'error');
        return { ok: false, error: errMsg };
      }
      const uploaded = res.data;
      setDocumentsState((prev) => ({
        chantierId: chantier.id,
        items: [
          uploaded,
          ...(prev.chantierId === chantier.id ? prev.items.filter((d) => d.id !== uploaded.id) : []),
        ],
      }));
      setDocumentsError(null);
      setDocumentsRequiresAuth(false);
      showFeedback('Document ajouté au chantier', 'success');
      return { ok: true };
    } finally {
      setUploadingDocument(false);
    }
  };

  const handleDeleteDocument = async (doc: ChantierDocument): Promise<void> => {
    setDeletingDocumentId(doc.id);
    try {
      const res = await deleteChantierDocument({
        doc,
        currentUserRole: profile?.role,
        isDemo,
      });
      if (res.data?.dbDeleted || res.ok) {
        setDocumentsState((prev) =>
          prev.chantierId === doc.chantier_id
            ? { chantierId: prev.chantierId, items: prev.items.filter((d) => d.id !== doc.id) }
            : prev
        );
        setDocumentFallbackLinkState((prev) => (prev?.link.docId === doc.id ? null : prev));
      }
      if (!res.ok) {
        showFeedback(res.error || 'Erreur lors de la suppression du document', 'error');
        return;
      }
      showFeedback('Document supprimé', 'success');
    } finally {
      setDeletingDocumentId(null);
    }
  };

  const handleOpenDocument = async (doc: ChantierDocument): Promise<void> => {
    setOpeningDocumentId(doc.id);
    setDocumentFallbackLinkState((prev) => (prev?.link.docId === doc.id ? null : prev));
    try {
      const res = await getChantierDocumentSignedUrl(doc.storage_path, isDemo);
      if (!res.ok || !res.data) {
        showFeedback(res.error || "Impossible d'ouvrir ce document", 'error');
        return;
      }
      const fallback = attemptOpenSignedDocument(doc, res.data);
      setDocumentFallbackLinkState(
        fallback ? { chantierId: doc.chantier_id, link: fallback } : null
      );
    } finally {
      setOpeningDocumentId(null);
    }
  };

  const clearDocumentFallbackLink = useCallback(() => {
    setDocumentFallbackLinkState(null);
  }, []);

  const handleBlockedDocumentAction = useCallback(
    (msg: string) => {
      showFeedback(msg, 'error');
    },
    [showFeedback]
  );

  const assignedWorkerIdsForDate = useMemo(
    () => affectations.filter((a) => a.date_intervention === targetDate).map((a) => a.profile_id),
    [affectations, targetDate]
  );

  const isAssignedWorker = useMemo(() => {
    if (!profile || isSupervisor) return true;
    return affectations.some((a) => a.profile_id === profile.id);
  }, [profile, isSupervisor, affectations]);

  const visibleDocuments = useMemo(
    () => (!id || isDemo || documentsState.chantierId !== id ? [] : documentsState.items),
    [id, isDemo, documentsState]
  );
  const visibleDocumentsLoading = Boolean(id && !isDemo && documentsLoading);
  const visibleDocumentsError = !id || isDemo ? null : documentsError;
  const effectiveDocumentsRequiresAuth = Boolean(isDemo || documentsRequiresAuth);
  const visibleDocumentFallbackLink = useMemo(
    () =>
      !id || isDemo || documentFallbackLinkState?.chantierId !== id
        ? null
        : documentFallbackLinkState.link,
    [id, isDemo, documentFallbackLinkState]
  );

  return {
    chantier,
    allChantiers,
    teamMembers,
    allProfiles,
    allAffectations,
    documents: visibleDocuments,
    documentsLoading: visibleDocumentsLoading,
    documentsError: visibleDocumentsError,
    documentsRequiresAuth: effectiveDocumentsRequiresAuth,
    uploadingDocument,
    deletingDocumentId,
    openingDocumentId,
    documentFallbackLink: visibleDocumentFallbackLink,
    targetDate,
    setTargetDate,
    loading,
    actionFeedback,
    actionFeedbackType,
    isSupervisor,
    isAssignedWorker,
    assignedWorkerIdsForDate,
    handleStatutChange,
    handleToggleWorker,
    handleApplyBatchAffectations,
    handleUploadDocument,
    handleDeleteDocument,
    handleOpenDocument,
    clearDocumentFallbackLink,
    handleBlockedDocumentAction,
  };
}
