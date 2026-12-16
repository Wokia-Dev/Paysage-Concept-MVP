import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Edit3,
  Phone,
  Printer,
  Search,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import {
  createEmployeeAccount,
  setEmployeeActiveStatus,
  updateEmployeeProfile,
} from '../../lib/adminUsersService';
import {
  getAdminRoleBadgeClass,
  getAdminRoleLabel,
  getDefaultContractHours,
  isAdminRole,
} from '../../lib/adminUtils';
import { AdminEmployeeModal } from '../../components/admin/AdminEmployeeModal';
import { AdminPayrollSheetModal } from '../../components/admin/AdminPayrollSheetModal';
import type { Affectation, Chantier, PointageLocal, Profile } from '../../types/database';

interface AdminEmployeesPageProps {
  currentUser: Profile | null;
  profiles: Profile[];
  chantiers: Chantier[];
  affectations: Affectation[];
  pointages: PointageLocal[];
  isDemo: boolean;
  onChangeDateRange?: (start: string, end: string) => void | Promise<void>;
  onEnsureDateRange?: (start: string, end: string) => void | Promise<void>;
  onRefresh: () => Promise<void>;
}

export function AdminEmployeesPage({
  currentUser,
  profiles,
  chantiers,
  affectations,
  pointages,
  isDemo,
  onChangeDateRange,
  onEnsureDateRange,
  onRefresh,
}: AdminEmployeesPageProps) {
  const canManage = isAdminRole(currentUser?.role);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [modalState, setModalState] = useState<{
    mode: 'create' | 'edit';
    profile?: Profile | null;
  } | null>(null);
  const [payrollProfile, setPayrollProfile] = useState<Profile | null>(null);
  const [busyProfileId, setBusyProfileId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles
      .filter((p) => {
        if (statusFilter === 'active' && p.is_active === false) return false;
        if (statusFilter === 'archived' && p.is_active !== false) return false;
        if (!q) return true;
        return (
          `${p.prenom} ${p.nom}`.toLowerCase().includes(q) ||
          Boolean(p.email?.toLowerCase().includes(q)) ||
          Boolean(p.telephone?.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => a.nom.localeCompare(b.nom));
  }, [profiles, search, statusFilter]);

  if (!canManage) {
    return (
      <div className="bg-white dark:bg-[#172322] rounded-3xl p-10 border border-sable/80 dark:border-[#2A3F3C] shadow-soft max-w-xl mx-auto text-center space-y-3">
        <ShieldAlert className="w-10 h-10 mx-auto text-terracotta dark:text-[#E38D69]" />
        <h2 className="text-lg font-extrabold">Accès réservé à l'administrateur</h2>
        <p className="text-xs text-foret/80 dark:text-[#B8C7C2] leading-relaxed">
          En tant que Chef d'équipe, vous gérez les chantiers, documents, affectations, heures et
          exports CSV. La création de comptes salariés, le changement de rôle et l'archivage sont
          réservés aux comptes Administrateur.
        </p>
      </div>
    );
  }

  const handleToggleArchive = async (target: Profile) => {
    if (busyProfileId) return;
    setBusyProfileId(target.id);
    try {
      const nextActive = target.is_active === false;
      const res = await setEmployeeActiveStatus(target.id, nextActive, currentUser?.id, isDemo);
      if (!res.ok) {
        setFeedback({ text: res.error || 'Erreur modification statut compte.', type: 'error' });
        return;
      }
      setFeedback({
        text: nextActive
          ? `Le compte de ${target.prenom} ${target.nom} a été réactivé.`
          : `Le compte de ${target.prenom} ${target.nom} a été archivé (connexion bloquée, historique conservé).`,
        type: 'success',
      });
      await onRefresh();
    } finally {
      setBusyProfileId(null);
    }
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-bold border ${
            feedback.type === 'error'
              ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/70 dark:text-rose-200 dark:border-rose-700/60'
              : 'bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700/60'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Barre outils */}
      <div className="bg-white dark:bg-[#172322] rounded-3xl p-4 border border-sable/80 dark:border-[#2A3F3C] shadow-soft flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1 min-w-[280px]">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-sauge absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Rechercher par nom, email, téléphone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] text-xs"
            />
          </div>

          <div className="flex gap-1.5 text-xs">
            {(
              [
                { key: 'active', label: 'Actifs' },
                { key: 'archived', label: 'Archivés' },
                { key: 'all', label: 'Tous' },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setStatusFilter(t.key)}
                className={`px-3 py-2 rounded-xl font-bold border cursor-pointer ${
                  statusFilter === t.key
                    ? 'bg-foret text-white border-foret dark:bg-[#235852]'
                    : 'bg-craie dark:bg-[#1E2E2C] border-sable dark:border-[#304744] text-foret/75 dark:text-[#B8C7C2]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setModalState({ mode: 'create', profile: null })}
          className="px-4 py-2.5 rounded-xl bg-terracotta hover:bg-terracotta/90 text-white text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
        >
          <UserPlus className="w-4 h-4" />
          <span>Créer un compte salarié</span>
        </button>
      </div>

      {/* Tableau salariés */}
      <div className="bg-white dark:bg-[#172322] rounded-3xl border border-sable/80 dark:border-[#2A3F3C] shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-craie dark:bg-[#1E2E2C] border-b border-sable dark:border-[#2A3F3C] text-[11px] uppercase text-sauge dark:text-[#9BB89B]">
              <th className="p-4">Salarié</th>
              <th className="p-4">Email & Téléphone</th>
              <th className="p-4">Rôle</th>
              <th className="p-4">Contrat hebdo</th>
              <th className="p-4">Statut</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredProfiles.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-10 text-center text-xs font-bold text-sauge dark:text-[#9BB89B]">
                  Aucun salarié trouvé pour ce filtre.
                </td>
              </tr>
            ) : (
              filteredProfiles.map((prof) => {
              const isArchived = prof.is_active === false;
              const isSelf = prof.id === currentUser?.id;
              return (
                <tr
                  key={prof.id}
                  className="border-b border-sable/50 dark:border-[#2A3F3C]/50 hover:bg-craie/60 dark:hover:bg-[#1E2E2C]/60"
                >
                  <td className="p-4 font-extrabold text-sm">
                    {prof.prenom} {prof.nom}
                    {isSelf && (
                      <span className="ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-sable/70 dark:bg-[#263A37]">
                        Vous
                      </span>
                    )}
                  </td>
                  <td className="p-4 space-y-0.5">
                    <p className="font-medium">{prof.email || '—'}</p>
                    {prof.telephone && (
                      <p className="text-[11px] text-sauge dark:text-[#9BB89B] flex items-center gap-1">
                        <Phone className="w-3 h-3" />
                        <span>{prof.telephone}</span>
                      </p>
                    )}
                  </td>
                  <td className="p-4">
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${getAdminRoleBadgeClass(
                        prof.role
                      )}`}
                    >
                      {getAdminRoleLabel(prof.role)}
                    </span>
                  </td>
                  <td className="p-4 font-bold">
                    {getDefaultContractHours(prof.heures_contrat_hebdo)}h / sem
                  </td>
                  <td className="p-4">
                    {isArchived ? (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        Archivé
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300">
                        Actif
                      </span>
                    )}
                  </td>
                  <td className="p-4 text-right whitespace-nowrap space-x-1.5">
                    <button
                      type="button"
                      onClick={() => setPayrollProfile(prof)}
                      className="px-3 py-1.5 rounded-xl bg-craie hover:bg-sable/60 dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Paie</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalState({ mode: 'edit', profile: prof })}
                      className="px-3 py-1.5 rounded-xl bg-craie hover:bg-sable/60 dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Modifier</span>
                    </button>
                    {!isSelf && (
                      <button
                        type="button"
                        disabled={busyProfileId === prof.id}
                        onClick={() => void handleToggleArchive(prof)}
                        className={`px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1 cursor-pointer border disabled:opacity-50 ${
                          isArchived
                            ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700/60'
                            : 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700/60'
                        }`}
                      >
                        {isArchived ? (
                          <>
                            <ArchiveRestore className="w-3.5 h-3.5" />
                            <span>Réactiver</span>
                          </>
                        ) : (
                          <>
                            <Archive className="w-3.5 h-3.5" />
                            <span>Archiver</span>
                          </>
                        )}
                      </button>
                    )}
                  </td>
                </tr>
              );
              })
            )}
          </tbody>
        </table>
        </div>
      </div>

      {modalState && (
        <AdminEmployeeModal
          mode={modalState.mode}
          initialProfile={modalState.profile}
          onCreate={async (input) => {
            const res = await createEmployeeAccount(input, isDemo);
            if (res.ok) {
              setFeedback({
                text: `Compte créé pour ${input.prenom} ${input.nom}.`,
                type: 'success',
              });
              await onRefresh();
            }
            return res;
          }}
          onUpdate={async (id, input) => {
            const res = await updateEmployeeProfile(id, input, isDemo);
            if (res.ok) {
              setFeedback({ text: 'Fiche salarié mise à jour.', type: 'success' });
              await onRefresh();
            }
            return res;
          }}
          onClose={() => setModalState(null)}
        />
      )}

      {payrollProfile && (
        <AdminPayrollSheetModal
          profile={payrollProfile}
          pointages={pointages}
          chantiers={chantiers}
          affectations={affectations}
          onEnsureMonthLoaded={onEnsureDateRange ?? onChangeDateRange}
          onClose={() => setPayrollProfile(null)}
        />
      )}
    </div>
  );
}
