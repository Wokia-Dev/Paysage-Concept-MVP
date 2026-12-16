export type DesktopAccessReason =
  | 'ok'
  | 'pwa_standalone'
  | 'viewport_too_small'
  | 'touch_only_device';

export interface DesktopEnvironmentSnapshot {
  viewportWidth: number;
  screenWidth?: number;
  isStandalone: boolean;
  hasFinePointer: boolean;
  hasAnyFinePointer: boolean;
  isCoarsePointer: boolean;
  hasPointerCapabilities: boolean;
  isMobileUserAgent?: boolean;
}

export interface DesktopAccessDecision {
  allowed: boolean;
  reason: DesktopAccessReason;
  isNarrowWindow: boolean;
  minWidth: number;
  viewportWidth: number;
}

export const ADMIN_MIN_VIEWPORT_WIDTH = 1024;
export const ADMIN_MIN_DESKTOP_SCREEN_WIDTH = 900;
export const ADMIN_HARD_MIN_VIEWPORT_WIDTH = 480;

/**
 * Évalue purement si l'environnement courant correspond à un navigateur PC :
 * - Bloque strictement la PWA installée (mode standalone), les appareils mobiles/tactiles
 *   sans souris/trackpad, et les fenêtres trop étroites (< 480px) ou écrans mobiles (< 900px).
 * - Autorise les navigateurs PC (pointeur souris/trackpad + écran PC) même en demi-écran
 *   ou avec zoom/volet latéral (< 1024px, ex: 603px), en signalant `isNarrowWindow: true`.
 */
export function evaluateDesktopAccess(
  snapshot: DesktopEnvironmentSnapshot
): DesktopAccessDecision {
  const viewportWidth = Number.isFinite(snapshot.viewportWidth)
    ? Math.max(0, Math.round(snapshot.viewportWidth))
    : 0;
  const effectiveScreenWidth =
    snapshot.screenWidth !== undefined && Number.isFinite(snapshot.screenWidth)
      ? Math.max(0, Math.round(snapshot.screenWidth))
      : viewportWidth;

  if (snapshot.isStandalone) {
    return {
      allowed: false,
      reason: 'pwa_standalone',
      isNarrowWindow: false,
      minWidth: ADMIN_MIN_VIEWPORT_WIDTH,
      viewportWidth,
    };
  }

  if (snapshot.isMobileUserAgent) {
    return {
      allowed: false,
      reason: 'touch_only_device',
      isNarrowWindow: false,
      minWidth: ADMIN_MIN_VIEWPORT_WIDTH,
      viewportWidth,
    };
  }

  // Autorise les PC portables tactiles grâce à la présence d'un pointeur fin (souris / trackpad).
  // Bloque uniquement les appareils purement tactiles (ex: iPad / tablette / téléphone).
  if (
    snapshot.hasPointerCapabilities &&
    snapshot.isCoarsePointer &&
    !snapshot.hasFinePointer &&
    !snapshot.hasAnyFinePointer
  ) {
    return {
      allowed: false,
      reason: 'touch_only_device',
      isNarrowWindow: false,
      minWidth: ADMIN_MIN_VIEWPORT_WIDTH,
      viewportWidth,
    };
  }

  const hasDesktopPointer = snapshot.hasFinePointer || snapshot.hasAnyFinePointer;
  const isDesktopScreen = effectiveScreenWidth >= ADMIN_MIN_DESKTOP_SCREEN_WIDTH;

  if (viewportWidth < ADMIN_MIN_VIEWPORT_WIDTH) {
    if (hasDesktopPointer && isDesktopScreen && viewportWidth >= ADMIN_HARD_MIN_VIEWPORT_WIDTH) {
      return {
        allowed: true,
        reason: 'ok',
        isNarrowWindow: true,
        minWidth: ADMIN_MIN_VIEWPORT_WIDTH,
        viewportWidth,
      };
    }

    return {
      allowed: false,
      reason: 'viewport_too_small',
      isNarrowWindow: false,
      minWidth: ADMIN_MIN_VIEWPORT_WIDTH,
      viewportWidth,
    };
  }

  return {
    allowed: true,
    reason: 'ok',
    isNarrowWindow: false,
    minWidth: ADMIN_MIN_VIEWPORT_WIDTH,
    viewportWidth,
  };
}

/**
 * Lit l'état courant du navigateur pour le portail PC (/admin/*).
 */
export function readBrowserDesktopSnapshot(): DesktopEnvironmentSnapshot {
  if (typeof window === 'undefined') {
    return {
      viewportWidth: ADMIN_MIN_VIEWPORT_WIDTH,
      screenWidth: ADMIN_MIN_VIEWPORT_WIDTH,
      isStandalone: false,
      hasFinePointer: true,
      hasAnyFinePointer: true,
      isCoarsePointer: false,
      hasPointerCapabilities: true,
      isMobileUserAgent: false,
    };
  }

  const mm = typeof window.matchMedia === 'function' ? window.matchMedia.bind(window) : null;
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { standalone?: boolean }) : null;
  const ua = nav?.userAgent || '';

  const isStandalone = Boolean(
    nav?.standalone === true ||
      mm?.('(display-mode: standalone)').matches ||
      mm?.('(display-mode: fullscreen)').matches ||
      mm?.('(display-mode: minimal-ui)').matches
  );

  const hasFinePointer = Boolean(mm?.('(pointer: fine)').matches);
  const hasAnyFinePointer = Boolean(mm?.('(any-pointer: fine)').matches);
  const isCoarsePointer = Boolean(mm?.('(pointer: coarse)').matches);
  const hasPointerCapabilities = Boolean(mm && (hasFinePointer || hasAnyFinePointer || isCoarsePointer));
  const isMobileUserAgent = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const screenWidth =
    typeof window.screen?.width === 'number' && Number.isFinite(window.screen.width)
      ? window.screen.width
      : window.innerWidth || 0;

  return {
    viewportWidth: window.innerWidth || 0,
    screenWidth,
    isStandalone,
    hasFinePointer,
    hasAnyFinePointer,
    isCoarsePointer,
    hasPointerCapabilities,
    isMobileUserAgent,
  };
}
