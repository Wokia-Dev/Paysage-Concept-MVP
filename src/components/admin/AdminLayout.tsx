import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Briefcase,
  CalendarRange,
  Clock,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  Smartphone,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { ThemeSelector } from '../common/ThemeSelector';
import { getAdminRoleBadgeClass, getAdminRoleLabel, isAdminRole } from '../../lib/adminUtils';
import { getInitials } from '../../lib/formatters';
import logoUrl from '../../assets/logo.png';

const DEMO_ENABLED = import.meta.env.VITE_ENABLE_DEMO === 'true';

interface AdminLayoutProps {
  anomaliesCount: number;
  syncing: boolean;
  onSyncNow: () => void;
}

const ROUTE_TITLES: Record<string, { title: string; subtitle: string }> = {
  '/admin': {
    title: "Vue d'ensemble",
    subtitle: "Pilotage quotidien des chantiers, équipes et pointages",
  },
  '/admin/chantiers': {
    title: 'Gestion des chantiers & documents',
    subtitle: 'Création, édition complète, plans/PDF et affectations terrain',
  },
  '/admin/planning': {
    title: 'Planning matriciel PC',
    subtitle: 'Grille hebdomadaire Équipe × Jours et Chantiers × Jours',
  },
  '/admin/heures': {
    title: 'Heures, Heures Sup, Paie & Exports CSV',
    subtitle: 'Analyse multi-critères, tranches +25%/+50%, graphiques et fiches de paie',
  },
  '/admin/anomalies': {
    title: "Centre d'anomalies & oublis",
    subtitle: 'Détection proactive et correction en 1 clic des écarts de pointage',
  },
  '/admin/equipe': {
    title: 'Comptes employés & contrats',
    subtitle: 'Création de comptes, rôles, téléphones, contrats hebdo et archivage',
  },
};

export function AdminLayout({ anomaliesCount, syncing, onSyncNow }: AdminLayoutProps) {
  const { profile, isDemo, isOnline, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const canManageAccounts = isAdminRole(profile?.role);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const normalizedPath = location.pathname.replace(/\/+$/, '') || '/admin';
  const meta = ROUTE_TITLES[normalizedPath] ?? ROUTE_TITLES['/admin'];

  const navItems = [
    { to: '/admin', label: "Vue d'ensemble", icon: LayoutDashboard, end: true },
    { to: '/admin/chantiers', label: 'Chantiers & Docs', icon: Briefcase, end: false },
    { to: '/admin/planning', label: 'Planning matriciel', icon: CalendarRange, end: false },
    { to: '/admin/heures', label: 'Heures & Exports', icon: Clock, end: false },
    {
      to: '/admin/anomalies',
      label: 'Anomalies',
      icon: AlertTriangle,
      end: false,
      badge: anomaliesCount,
    },
    ...(canManageAccounts
      ? [{ to: '/admin/equipe', label: 'Comptes & Salariés', icon: Users, end: false }]
      : []),
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-craie dark:bg-[#0F1716] text-foret dark:text-[#EDF2F0] flex select-text">
      {/* Backdrop tiroir sur fenêtre PC étroite (< 1024px) */}
      {mobileMenuOpen && (
        <button
          type="button"
          aria-label="Fermer le menu"
          onClick={() => setMobileMenuOpen(false)}
          className="no-print fixed inset-0 z-30 bg-black/50 lg:hidden cursor-pointer"
        />
      )}

      {/* Sidebar PC (fixe en >= 1024px, tiroir repliable sur fenêtre PC étroite) */}
      <aside
        className={`no-print w-68 shrink-0 bg-foret text-blanc dark:bg-[#0F1D1C] border-r border-sauge/20 dark:border-[#2A3F3C] flex flex-col justify-between h-screen z-40 transition-transform duration-200 ${
          mobileMenuOpen
            ? 'fixed inset-y-0 left-0 translate-x-0 shadow-2xl'
            : 'fixed inset-y-0 left-0 -translate-x-full lg:sticky lg:top-0 lg:translate-x-0'
        }`}
      >
        <div className="p-5 space-y-6 overflow-y-auto">
          {/* Branding */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl overflow-hidden bg-black border border-sauge/30 shrink-0 flex items-center justify-center">
                <img src={logoUrl} alt="Paysage Concept" className="w-full h-full object-contain" />
              </div>
              <div className="min-w-0">
                <span className="text-sm font-extrabold tracking-tight text-white block leading-tight">
                  PAYSAGE CONCEPT
                </span>
                <span className="text-[11px] font-semibold text-sauge dark:text-[#9BB89B] block">
                  Portail Gestion PC
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Fermer la navigation"
              className="lg:hidden p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-sable cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Carte profil actif */}
          <div className="p-3.5 rounded-2xl bg-white/8 dark:bg-[#172322] border border-white/10 dark:border-[#2A3F3C] space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-sable/20 text-sable font-extrabold text-xs flex items-center justify-center border border-sauge/40 shrink-0">
                {getInitials(profile?.prenom, profile?.nom)}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {profile?.prenom} {profile?.nom}
                </p>
                <span
                  className={`inline-block mt-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full border ${getAdminRoleBadgeClass(
                    profile?.role
                  )}`}
                >
                  {getAdminRoleLabel(profile?.role)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/10">
              <span className="flex items-center gap-1.5 text-sable/90">
                {isOnline ? (
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                )}
                <span>{DEMO_ENABLED && isDemo ? 'Démo locale' : isOnline ? 'En ligne' : 'Hors-ligne'}</span>
              </span>
              <button
                type="button"
                onClick={onSyncNow}
                disabled={syncing || !isOnline}
                title="Actualiser et synchroniser"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-sable disabled:opacity-40 cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Navigation */}
          <nav className="space-y-1.5" aria-label="Navigation portail PC">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all ${
                      isActive
                        ? 'bg-terracotta text-white shadow-sm'
                        : 'text-sable/85 hover:bg-white/10 hover:text-white'
                    }`
                  }
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-400 text-foret">
                      {item.badge}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Pied de Sidebar */}
        <div className="p-4 border-t border-white/10 dark:border-[#2A3F3C] space-y-2.5">
          <div className="bg-white/10 dark:bg-[#172322] rounded-xl p-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-sable/90 pl-2">Thème</span>
            <ThemeSelector compact />
          </div>

          <Link
            to="/"
            className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-sable text-xs font-bold flex items-center gap-2 transition-colors"
          >
            <Smartphone className="w-4 h-4 text-sauge" />
            <span>Vue terrain mobile</span>
          </Link>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full py-2.5 px-3 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 border border-rose-700/40 text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Déconnexion</span>
          </button>
        </div>
      </aside>

      {/* Zone de contenu principale */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print sticky top-0 z-20 bg-white/90 dark:bg-[#172322]/90 backdrop-blur-md border-b border-sable/80 dark:border-[#2A3F3C] px-4 lg:px-8 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Ouvrir le menu"
              className="lg:hidden p-2 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] text-foret dark:text-[#EDF2F0] cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg lg:text-xl font-extrabold text-foret dark:text-[#EDF2F0] tracking-tight truncate">
                {meta.title}
              </h1>
              <p className="text-xs text-sauge dark:text-[#9BB89B] font-medium mt-0.5 truncate">
                {meta.subtitle}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onSyncNow}
              disabled={syncing || !isOnline}
              className="px-3.5 py-2 rounded-xl bg-craie hover:bg-sable/50 dark:bg-[#1E2E2C] dark:hover:bg-[#263A37] border border-sable dark:border-[#304744] text-xs font-bold text-foret dark:text-[#EDF2F0] flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-all"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{syncing ? 'Synchronisation...' : 'Actualiser'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto overflow-x-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
