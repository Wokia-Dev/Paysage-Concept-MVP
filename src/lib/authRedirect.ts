export interface RedirectLocationLike {
  pathname?: string;
  search?: string;
  hash?: string;
  state?: unknown;
}

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;

/**
 * Vérifie qu'une cible de redirection reste strictement interne à l'application
 * (bloque les URLs externes, protocoles relatifs `//`, backslashes, caractères de contrôle et boucles `/login`).
 */
export function isSafeInternalRedirectPath(candidate: unknown): candidate is string {
  if (typeof candidate !== 'string' || candidate.length === 0) {
    return false;
  }
  if (CONTROL_CHARS_RE.test(candidate) || /^\s/.test(candidate)) {
    return false;
  }
  if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.startsWith('/\\')) {
    return false;
  }

  const lowerCandidate = candidate.toLowerCase();
  if (
    lowerCandidate === '/login' ||
    lowerCandidate.startsWith('/login?') ||
    lowerCandidate.startsWith('/login#') ||
    lowerCandidate.startsWith('/login/')
  ) {
    return false;
  }

  try {
    const parsed = new URL(candidate, 'https://app.local');
    const lowerPathname = parsed.pathname.toLowerCase();
    return (
      parsed.origin === 'https://app.local' &&
      lowerPathname !== '/login' &&
      !lowerPathname.startsWith('/login/')
    );
  } catch {
    return false;
  }
}

/**
 * Construit le chemin demandé à préserver lors de la redirection vers `/login`.
 */
export function buildRequestedRedirectPath(
  location: Pick<RedirectLocationLike, 'pathname' | 'search' | 'hash'>
): string | undefined {
  const path = `${location.pathname || '/'}${location.search || ''}${location.hash || ''}`;
  if (path === '/' || !isSafeInternalRedirectPath(path)) {
    return undefined;
  }
  return path;
}

/**
 * Résout la route cible post-connexion depuis `location.state.from` ou `?redirect=...`,
 * avec repli sécurisé sur `/`.
 */
export function resolvePostLoginRedirect(
  location: RedirectLocationLike | null | undefined
): string {
  if (!location) {
    return '/';
  }

  const state = location.state;
  if (state && typeof state === 'object' && 'from' in state) {
    const from = (state as { from?: unknown }).from;
    if (isSafeInternalRedirectPath(from)) {
      return from;
    }
    if (from && typeof from === 'object') {
      const fromLoc = from as RedirectLocationLike;
      const assembled = `${fromLoc.pathname || ''}${fromLoc.search || ''}${fromLoc.hash || ''}`;
      if (isSafeInternalRedirectPath(assembled)) {
        return assembled;
      }
    }
  }

  if (typeof location.search === 'string' && location.search.length > 0) {
    const redirectParam = new URLSearchParams(location.search).get('redirect');
    if (isSafeInternalRedirectPath(redirectParam)) {
      return redirectParam;
    }
  }

  return '/';
}
