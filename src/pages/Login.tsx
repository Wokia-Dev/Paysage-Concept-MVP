import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { resolvePostLoginRedirect } from '../lib/authRedirect';
import { ThemeSelector } from '../components/common/ThemeSelector';
import logoUrl from '../assets/logo.png';
import { Lock, Mail, Loader2, ArrowRight, ShieldAlert } from 'lucide-react';

const DEMO_ENABLED = import.meta.env.VITE_ENABLE_DEMO === 'true';

const DemoQuickAuth = DEMO_ENABLED
  ? lazy(() => import('../components/auth/DemoQuickAuth'))
  : null;

export function Login() {
  const { login, isOnline } = useAuth();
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
      const rawError = res.error || '';
      const friendlyError =
        rawError === 'Email not confirmed'
          ? "Votre compte n'est pas encore confirmé. Contactez votre administrateur."
          : rawError === 'Invalid login credentials'
            ? 'Adresse e-mail ou mot de passe incorrect.'
            : /failed to fetch|networkerror|load failed/i.test(rawError)
              ? 'Connexion réseau impossible. Vérifiez votre accès internet et réessayez.'
              : rawError || 'Identifiants invalides ou problème de connexion.';
      setError(friendlyError);
    }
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
              Suivi des chantiers, planning et pointages
            </p>
          </div>
        </div>

        {/* Message d'erreur */}
        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 dark:bg-rose-950/75 dark:border-rose-700/60 dark:text-rose-200 leading-relaxed space-y-2 animate-in fade-in duration-200">
            <p>{error}</p>
          </div>
        )}

        {/* Formulaire Connexion */}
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
                autoComplete="email"
                placeholder="prenom.nom@entreprise.fr"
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
                autoComplete="current-password"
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
            className="w-full min-h-[48px] py-3 px-4 bg-foret hover:bg-foret/90 dark:bg-[#235852] dark:hover:bg-[#2B6962] active:scale-98 text-sable dark:text-[#EDF2F0] font-bold text-sm rounded-xl flex items-center justify-center gap-2 shadow-md dark:shadow-none transition-all cursor-pointer disabled:opacity-50 mt-1"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin text-sable" />
            ) : (
              <>
                <span>Se connecter</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="p-2.5 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable/70 dark:border-[#304744] flex items-start gap-2 text-[11px] text-foret/75 dark:text-[#B8C7C2] leading-snug">
          <ShieldAlert className="w-4 h-4 text-terracotta dark:text-[#E38D69] shrink-0 mt-0.5" />
          <span>
            Accès réservé à l'équipe : les comptes salariés sont créés uniquement par un administrateur.
          </span>
        </div>

        {/* Accès rapide démo (compilé uniquement si VITE_ENABLE_DEMO=true) */}
        {DemoQuickAuth && (
          <Suspense fallback={null}>
            <DemoQuickAuth
              loading={loading}
              setLoading={setLoading}
              setError={setError}
              postLoginTarget={postLoginTarget}
            />
          </Suspense>
        )}

        {!DEMO_ENABLED && !isOnline && (
          <p className="text-center text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-200 dark:text-amber-300 dark:bg-amber-950/70 dark:border-amber-700/60">
            Connexion réseau requise pour vous authentifier.
          </p>
        )}
      </div>
    </div>
  );
}
