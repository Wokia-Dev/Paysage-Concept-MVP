import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Copy, Laptop, Maximize2, MonitorOff, Smartphone, X } from 'lucide-react';
import {
  ADMIN_HARD_MIN_VIEWPORT_WIDTH,
  ADMIN_MIN_VIEWPORT_WIDTH,
  evaluateDesktopAccess,
  readBrowserDesktopSnapshot,
  type DesktopAccessDecision,
} from '../../lib/desktopGuard';

interface AdminDesktopGateProps {
  children: ReactNode;
}

export function AdminDesktopGate({ children }: AdminDesktopGateProps) {
  const navigate = useNavigate();
  const [decision, setDecision] = useState<DesktopAccessDecision>(() =>
    evaluateDesktopAccess(readBrowserDesktopSnapshot())
  );
  const [copied, setCopied] = useState(false);
  const [dismissedNarrowBanner, setDismissedNarrowBanner] = useState(false);

  useEffect(() => {
    const updateDecision = () => {
      setDecision(evaluateDesktopAccess(readBrowserDesktopSnapshot()));
    };

    updateDecision();
    window.addEventListener('resize', updateDecision);

    const queries = [
      '(display-mode: standalone)',
      '(pointer: fine)',
      '(any-pointer: fine)',
      '(pointer: coarse)',
    ];
    const mediaLists =
      typeof window.matchMedia === 'function' ? queries.map((q) => window.matchMedia(q)) : [];

    mediaLists.forEach((ml) => {
      if (typeof ml.addEventListener === 'function') {
        ml.addEventListener('change', updateDecision);
      }
    });

    return () => {
      window.removeEventListener('resize', updateDecision);
      mediaLists.forEach((ml) => {
        if (typeof ml.removeEventListener === 'function') {
          ml.removeEventListener('change', updateDecision);
        }
      });
    };
  }, []);

  if (decision.allowed) {
    return (
      <>
        {decision.isNarrowWindow && !dismissedNarrowBanner && (
          <div className="no-print bg-amber-50 dark:bg-amber-950/80 border-b border-amber-300 dark:border-amber-700/60 px-4 py-2 text-xs text-amber-950 dark:text-amber-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Maximize2 className="w-3.5 h-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
              <span className="truncate">
                Fenêtre PC étroite ({decision.viewportWidth} px) : élargissez votre navigateur (&ge; {ADMIN_MIN_VIEWPORT_WIDTH} px) ou dézoomez pour un confort optimal.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDismissedNarrowBanner(true)}
              aria-label="Masquer l'avertissement"
              className="p-1 rounded-lg hover:bg-amber-200/60 dark:hover:bg-amber-900/60 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {children}
      </>
    );
  }

  const handleCopyUrl = async () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore si clipboard refusé
    }
  };

  const title =
    decision.reason === 'pwa_standalone'
      ? 'Portail PC non disponible en application installée'
      : decision.reason === 'touch_only_device'
        ? 'Portail réservé aux ordinateurs avec souris ou trackpad'
        : 'Écran trop étroit pour le portail PC';

  const explanation =
    decision.reason === 'pwa_standalone'
      ? "Vous avez ouvert l'application en mode PWA installée. Pour garantir une ergonomie complète (tableaux, planning matriciel, exports CSV et fiches de paie), le portail de gestion est accessible uniquement depuis un navigateur web sur ordinateur."
      : decision.reason === 'touch_only_device'
        ? "Cet appareil semble purement tactile (sans souris ni trackpad détecté). Ouvrez cette adresse depuis un PC portable ou fixe (y compris PC tactile muni d'un trackpad/souris)."
        : `La largeur actuelle de votre fenêtre est de ${decision.viewportWidth} px. Le portail de gestion PC nécessite un navigateur ordinateur avec au moins ${ADMIN_HARD_MIN_VIEWPORT_WIDTH} px de large (${ADMIN_MIN_VIEWPORT_WIDTH} px recommandé).`;

  return (
    <div className="min-h-dvh bg-craie dark:bg-[#0F1716] text-foret dark:text-[#EDF2F0] flex items-center justify-center p-6">
      <div className="w-full max-w-lg bg-white dark:bg-[#172322] rounded-3xl border border-sable/80 dark:border-[#2A3F3C] shadow-xl p-7 space-y-5">
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 rounded-2xl bg-terracotta/15 dark:bg-terracotta/25 text-terracotta dark:text-[#E38D69] flex items-center justify-center shrink-0">
            {decision.reason === 'pwa_standalone' ? (
              <Smartphone className="w-7 h-7" />
            ) : (
              <MonitorOff className="w-7 h-7" />
            )}
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-sauge dark:text-[#9BB89B]">
              Portail Gestion PC • Accès restreint
            </span>
            <h1 className="text-lg font-extrabold text-foret dark:text-[#EDF2F0] leading-snug">
              {title}
            </h1>
          </div>
        </div>

        <p className="text-sm text-foret/80 dark:text-[#B8C7C2] leading-relaxed">{explanation}</p>

        <div className="p-4 rounded-2xl bg-craie dark:bg-[#1E2E2C] border border-sable/70 dark:border-[#304744] space-y-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-foret dark:text-[#EDF2F0]">
            <Laptop className="w-4 h-4 text-foret dark:text-[#9BB89B]" />
            <span>Comment y accéder ?</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-foret/75 dark:text-[#B8C7C2]">
            <li>Ouvrez un navigateur sur votre PC (Chrome, Edge, Firefox, Safari).</li>
            <li>Agrandissez la fenêtre à au moins {ADMIN_MIN_VIEWPORT_WIDTH} px de large.</li>
            <li>Connectez-vous avec votre compte habituel (Chef d'équipe ou Administrateur).</li>
          </ul>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => void handleCopyUrl()}
            className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-craie hover:bg-sable/50 dark:bg-[#1E2E2C] dark:hover:bg-[#263A37] border border-sable dark:border-[#304744] text-foret dark:text-[#EDF2F0] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Lien copié</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Copier le lien PC</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => navigate('/', { replace: true })}
            className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-foret hover:bg-foret/90 dark:bg-[#235852] dark:hover:bg-[#2B6962] text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Retour à l'espace terrain</span>
          </button>
        </div>
      </div>
    </div>
  );
}
