import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { resolvePostLoginRedirect } from '../lib/authRedirect';
import type { UserRole } from '../types/database';
import { DemoAccountsPanel, type QuickAuthMode } from '../components/auth/DemoAccountsPanel';
import { ThemeSelector } from '../components/common/ThemeSelector';
import logoUrl from '../assets/logo.png';
import { Lock, Mail, Loader2, ArrowRight, ShieldAlert } from 'lucide-react';

export function Login() {
  const { login, loginDemo, isOnline } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const postLoginTarget = resolvePostLoginRedirect(location);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quickAuthMode, setQuickAuthMode] = useState<QuickAuthMode>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'demo' : 'supabase'
  );
  const [demoFallbackCandidate, setDemoFallbackCandidate] = useState<{
    roleToUse: UserRole;
    specificProfileId?: string;
    label: string;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email || !password) {
      setError('Veuillez renseigner votre email et mot de passe.');
      return;
    }

    setLoading(true);
    const res = await login(email, password);
    if (!isMountedRef.current) return;
    setLoading(false);

    if (res.success) {
      navigate(postLoginTarget, { replace: true });
    } else {
      setError(
        res.error === 'Email not confirmed'
          ? "Votre compte Supabase existe mais n'est pas encore confirmé. Confirmez-le dans Supabase (Auth > Users) ou via le lien reçu."
          : res.error || 'Identifiants invalides ou problème de connexion.'
      );
    }
  };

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
      setError(
        'Connexion réseau indisponible pour authentifier ce compte Supabase.'
      );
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
      `Échec de connexion Supabase pour ${label} : ${res.error || 'identifiants ou réseau invalides'}.`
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
    <div className="min-h-dvh bg-craie dark:bg-[#0F1716] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm flex justify-end mb-2">
        <ThemeSelector compact />
      </div>
      <div className="w-full max-w-sm bg-white dark:bg-[#172322] rounded-3xl p-6 shadow-xl border border-sable/70 dark:border-[#2A3F3C] space-y-5">
        {/* Branding Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-16 h-16 rounded-2xl overflow-hidden shadow-md flex items-center justify-center bg-black">
            <img
              src={logoUrl}
              alt="Paysage Concept"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-foret dark:text-[#EDF2F0] tracking-tight">
              PAYSAGE CONCEPT
            </h1>
            <p className="text-xs text-sauge dark:text-[#9BB89B] font-medium">
              Espace terrain ouvriers, chefs d'équipe & gestion PC
            </p>
          </div>
        </div>

        {/* Message d'erreur */}
        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 dark:bg-rose-950/75 dark:border-rose-700/60 dark:text-rose-200 leading-relaxed space-y-2 animate-in fade-in duration-200">
            <p>{error}</p>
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
          </div>
        )}

        {/* Formulaire Connexion Supabase */}
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-foret/80 dark:text-[#B8C7C2] block" htmlFor="email-input">
              Adresse e-mail
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-foret/40 dark:text-[#8FA5A0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="email-input"
                type="email"
                placeholder="votre.nom@paysageconcept.fr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
                className="w-full pl-10 pr-3 py-2.5 bg-craie dark:bg-[#1E2E2C] rounded-xl border border-sable/90 dark:border-[#304744] text-sm text-foret dark:text-[#EDF2F0] placeholder:text-foret/40 dark:placeholder:text-[#8FA5A0] focus:outline-none focus:ring-2 focus:ring-foret/20 dark:focus:ring-sauge/40 focus:border-foret dark:focus:border-[#4EB0A2] transition-all"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-foret/80 dark:text-[#B8C7C2] block" htmlFor="password-input">
              Mot de passe
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-foret/40 dark:text-[#8FA5A0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="password-input"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={loading}
                className="w-full pl-10 pr-3 py-2.5 bg-craie dark:bg-[#1E2E2C] rounded-xl border border-sable/90 dark:border-[#304744] text-sm text-foret dark:text-[#EDF2F0] placeholder:text-foret/40 dark:placeholder:text-[#8FA5A0] focus:outline-none focus:ring-2 focus:ring-foret/20 dark:focus:ring-sauge/40 focus:border-foret dark:focus:border-[#4EB0A2] transition-all"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 px-4 bg-foret hover:bg-foret/90 dark:bg-[#235852] dark:hover:bg-[#2B6962] active:scale-98 text-sable dark:text-[#EDF2F0] font-bold text-sm rounded-xl flex items-center justify-center gap-2 shadow-md dark:shadow-none transition-all cursor-pointer disabled:opacity-50 mt-1"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin text-sable" />
            ) : (
              <>
                <span>Se connecter à Supabase</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="p-2.5 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable/70 dark:border-[#304744] flex items-start gap-2 text-[11px] text-foret/75 dark:text-[#B8C7C2] leading-snug">
          <ShieldAlert className="w-4 h-4 text-terracotta dark:text-[#E38D69] shrink-0 mt-0.5" />
          <span>
            Accès sur invitation : les comptes salariés sont créés uniquement par un administrateur depuis le portail PC.
          </span>
        </div>

        {/* Comptes accès rapide */}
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
      </div>
    </div>
  );
}
