import type { UserRole } from '../types/database';

/**
 * Vérifie strictement si l'utilisateur dispose du rôle Administrateur.
 * Contrairement à isSupervisorRole, retourne false pour chef_equipe.
 */
export function isAdminRole(role?: UserRole | string | null): boolean {
  return role === 'admin';
}

/**
 * Libellés dédiés au portail PC (/admin/*) permettant de distinguer
 * Administrateur et Chef d'équipe.
 */
export function getAdminRoleLabel(
  role?: UserRole | string | null,
  variant: 'full' | 'short' = 'full'
): string {
  if (variant === 'short') {
    switch (role) {
      case 'admin':
        return 'Admin';
      case 'chef_equipe':
        return 'Chef';
      case 'apprenti':
        return 'Apprenti';
      case 'stagiaire':
        return 'Stagiaire';
      default:
        return 'Ouvrier';
    }
  }

  switch (role) {
    case 'admin':
      return 'Administrateur';
    case 'chef_equipe':
      return "Chef d'équipe";
    case 'apprenti':
      return 'Apprenti';
    case 'stagiaire':
      return 'Stagiaire';
    default:
      return 'Ouvrier paysagiste';
  }
}

export function getAdminRoleBadgeClass(role?: UserRole | string | null): string {
  switch (role) {
    case 'admin':
      return 'bg-terracotta/15 text-terracotta border-terracotta/40 dark:bg-terracotta/25 dark:text-[#F4A688] dark:border-terracotta/50';
    case 'chef_equipe':
      return 'bg-amber-100/90 text-amber-950 border-amber-300 dark:bg-amber-950/75 dark:text-amber-300 dark:border-amber-700/60';
    case 'apprenti':
      return 'bg-sky-100/90 text-sky-950 border-sky-300 dark:bg-sky-950/75 dark:text-sky-300 dark:border-sky-700/60';
    case 'stagiaire':
      return 'bg-violet-100/90 text-violet-950 border-violet-300 dark:bg-violet-950/75 dark:text-violet-300 dark:border-violet-700/60';
    default:
      return 'bg-emerald-100/90 text-emerald-950 border-emerald-300 dark:bg-emerald-950/75 dark:text-emerald-300 dark:border-emerald-700/60';
  }
}

export function getDefaultContractHours(heuresContratHebdo?: number | null): number {
  const num = Number(heuresContratHebdo);
  if (Number.isFinite(num) && num >= 1 && num <= 60) {
    return Math.round(num * 100) / 100;
  }
  return 35;
}

/**
 * Génère un mot de passe temporaire robuste de 12 caractères.
 */
export function generateTemporaryPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%';
  const all = upper + lower + digits + symbols;

  const pick = (pool: string) => {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      return pool[arr[0] % pool.length];
    }
    return pool[Math.floor(Math.random() * pool.length)];
  };

  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  for (let i = chars.length; i < Math.max(8, length); i++) {
    chars.push(pick(all));
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j =
      typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
        ? crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1)
        : Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
}
