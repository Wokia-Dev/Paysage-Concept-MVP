import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import type { UserRole } from '../../types/database';
import { DemoAccountsPanel, type QuickAuthMode } from './DemoAccountsPanel';

interface DemoQuickAuthProps {
  loading: boolean;
  setLoading: (next: boolean) => void;
  setError: (msg: string | null) => void;
  postLoginTarget: string;
}

export default function DemoQuickAuth({
  loading,
  setLoading,
  setError,
  postLoginTarget,
}: DemoQuickAuthProps) {
  const { login, loginDemo, isOnline } = useAuth();
  const navigate = useNavigate();
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const [quickAuthMode, setQuickAuthMode] = useState<QuickAuthMode>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'demo' : 'supabase'
  );
  const [demoFallbackCandidate, setDemoFallbackCandidate] = useState<{
    roleToUse: UserRole;
    specificProfileId?: string;
    label: string;
  } | null>(null);

  const handleDemoClick = async (
    roleToUse: UserRole,
    specificProfileId?: string,
    specificEmail?: string,
    displayName?: string
  ) => {
    setLoading(true);
    setError(null);
    setDemoFallbackCandidate(null);

    if (quickAuthMode === 'demo') {
      await loginDemo(roleToUse, specificProfileId);
      if (!isMountedRef.current) return;
      setLoading(false);
      navigate(postLoginTarget, { replace: true });
      return;
    }

    const label =
      displayName ||
      (roleToUse === 'admin'
        ? 'Claire Martin'
        : roleToUse === 'chef_equipe'
          ? 'Marc Vasseur'
          : 'Jean Dupont');
    const currentlyOnline = typeof navigator !== 'undefined' ? navigator.onLine : isOnline;

    if (!currentlyOnline) {
      setError('Connexion réseau indisponible pour authentifier ce compte.');
      setDemoFallbackCandidate({ roleToUse, specificProfileId, label });
      setLoading(false);
      return;
    }

    const demoEmail =
      specificEmail ||
      (roleToUse === 'ouvrier'
        ? 'jean.dupont@paysageconcept.fr'
        : roleToUse === 'admin'
          ? 'claire.martin@paysageconcept.fr'
          : 'marc.vasseur@paysageconcept.fr');
    const demoPassword = 'Paysage2026!';

    const res = await login(demoEmail, demoPassword);
    if (!isMountedRef.current) return;
    setLoading(false);

    if (res.success) {
      navigate(postLoginTarget, { replace: true });
      return;
    }

    setError(
      `Échec de connexion pour ${label} : ${res.error || 'identifiants ou réseau invalides'}.`
    );
    setDemoFallbackCandidate({ roleToUse, specificProfileId, label });
  };

  const handleConfirmDemoFallback = async () => {
    if (!demoFallbackCandidate) return;
    setLoading(true);
    setError(null);
    await loginDemo(demoFallbackCandidate.roleToUse, demoFallbackCandidate.specificProfileId);
    if (!isMountedRef.current) return;
    setLoading(false);
    navigate(postLoginTarget, { replace: true });
  };

  return (
    <>
      {demoFallbackCandidate && (
        <button
          type="button"
          disabled={loading}
          onClick={() => void handleConfirmDemoFallback()}
          className="w-full min-h-[48px] px-3 py-2 rounded-xl bg-white dark:bg-[#172322] border border-red-300 dark:border-rose-700/60 text-foret dark:text-[#EDF2F0] font-bold text-xs hover:bg-craie dark:hover:bg-[#1E2E2C] transition-all cursor-pointer"
        >
          Continuer en Démo locale ({demoFallbackCandidate.label})
        </button>
      )}

      <DemoAccountsPanel
        loading={loading}
        isOnline={isOnline}
        quickAuthMode={quickAuthMode}
        onChangeQuickAuthMode={(nextMode) => {
          setQuickAuthMode(nextMode);
          setError(null);
          setDemoFallbackCandidate(null);
        }}
        onDemoClick={handleDemoClick}
      />

      {!isOnline && (
        <p className="text-center text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-200 dark:text-amber-300 dark:bg-amber-950/70 dark:border-amber-700/60">
          Mode hors-ligne détecté. Les comptes démo restent utilisables sans connexion !
        </p>
      )}
    </>
  );
}
