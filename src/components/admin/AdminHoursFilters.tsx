import React from 'react';
import { Filter, RotateCcw } from 'lucide-react';
import type {
  AccountFilterMode,
  AdminHoursFilter,
  AdminPeriodPreset,
  HoursCalculationMode,
} from '../../lib/adminHours';
import { getAdminRoleLabel } from '../../lib/adminUtils';
import type { Chantier, Profile, UserRole } from '../../types/database';

interface AdminHoursFiltersProps {
  preset: AdminPeriodPreset;
  filter: AdminHoursFilter;
  calcMode: HoursCalculationMode;
  profiles: Profile[];
  chantiers: Chantier[];
  onSelectPreset: (preset: AdminPeriodPreset) => void;
  onChangeFilter: (next: AdminHoursFilter) => void;
  onChangeCalcMode: (mode: HoursCalculationMode) => void;
  onReset: () => void;
}

const ROLE_OPTIONS: UserRole[] = ['ouvrier', 'apprenti', 'stagiaire', 'chef_equipe', 'admin'];

export const AdminHoursFilters: React.FC<AdminHoursFiltersProps> = ({
  preset,
  filter,
  calcMode,
  profiles,
  chantiers,
  onSelectPreset,
  onChangeFilter,
  onChangeCalcMode,
  onReset,
}) => {
  const toggleRole = (role: UserRole) => {
    const exists = filter.roles.includes(role);
    const roles = exists ? filter.roles.filter((r) => r !== role) : [...filter.roles, role];
    onChangeFilter({ ...filter, roles });
  };

  const toggleProfile = (id: string) => {
    const exists = filter.profileIds.includes(id);
    const profileIds = exists
      ? filter.profileIds.filter((pid) => pid !== id)
      : [...filter.profileIds, id];
    onChangeFilter({ ...filter, profileIds });
  };

  const toggleChantier = (id: string) => {
    const exists = filter.chantierIds.includes(id);
    const chantierIds = exists
      ? filter.chantierIds.filter((cid) => cid !== id)
      : [...filter.chantierIds, id];
    onChangeFilter({ ...filter, chantierIds });
  };

  return (
    <div className="bg-white dark:bg-[#172322] rounded-3xl p-5 border border-sable/80 dark:border-[#2A3F3C] shadow-soft space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-terracotta dark:text-[#E38D69]" />
          <h2 className="text-sm font-extrabold text-foret dark:text-[#EDF2F0]">
            Filtres dynamiques (Groupes, Période & Mode de calcul)
          </h2>
        </div>

        <div className="flex items-center gap-2">
          {/* Bascule calcul Déclaratif vs Contrat Hebdo */}
          <div className="bg-sable/60 dark:bg-[#1E2E2C] p-1 rounded-xl border border-sable/70 dark:border-[#304744] flex text-xs font-bold">
            <button
              type="button"
              onClick={() => onChangeCalcMode('declared')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
                calcMode === 'declared'
                  ? 'bg-white text-foret shadow-xs dark:bg-[#2A423F] dark:text-[#EDF2F0]'
                  : 'text-foret/70 dark:text-[#B8C7C2]'
              }`}
            >
              Cumul déclaratif exact
            </button>
            <button
              type="button"
              onClick={() => onChangeCalcMode('contract_weekly')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
                calcMode === 'contract_weekly'
                  ? 'bg-white text-foret shadow-xs dark:bg-[#2A423F] dark:text-[#EDF2F0]'
                  : 'text-foret/70 dark:text-[#B8C7C2]'
              }`}
            >
              Contrat hebdo (+25% / +50%)
            </button>
          </div>

          <button
            type="button"
            onClick={onReset}
            className="px-3 py-2 rounded-xl bg-craie hover:bg-sable/50 dark:bg-[#1E2E2C] dark:hover:bg-[#263A37] border border-sable dark:border-[#304744] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Réinitialiser</span>
          </button>
        </div>
      </div>

      {/* Ligne 1 : Période & Statut compte */}
      <div className="flex flex-wrap items-end gap-3 text-xs">
        <div className="space-y-1">
          <span className="font-bold text-sauge dark:text-[#9BB89B] block">Période rapide</span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: 'this_week', label: 'Cette semaine' },
                { key: 'last_week', label: 'Semaine dernière' },
                { key: 'this_month', label: 'Ce mois' },
                { key: 'last_month', label: 'Mois dernier' },
              ] as const
            ).map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => onSelectPreset(p.key)}
                className={`px-3 py-2 rounded-xl font-bold border cursor-pointer transition-all ${
                  preset === p.key
                    ? 'bg-foret text-white border-foret dark:bg-[#235852] dark:border-[#235852]'
                    : 'bg-craie dark:bg-[#1E2E2C] border-sable dark:border-[#304744] text-foret/80 dark:text-[#B8C7C2]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <label className="font-bold text-sauge dark:text-[#9BB89B] block">Du</label>
          <input
            type="date"
            value={filter.startDate}
            onChange={(e) => onChangeFilter({ ...filter, startDate: e.target.value })}
            className="h-9 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-semibold"
          />
        </div>

        <div className="space-y-1">
          <label className="font-bold text-sauge dark:text-[#9BB89B] block">Au</label>
          <input
            type="date"
            value={filter.endDate}
            onChange={(e) => onChangeFilter({ ...filter, endDate: e.target.value })}
            className="h-9 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-semibold"
          />
        </div>

        <div className="space-y-1">
          <label className="font-bold text-sauge dark:text-[#9BB89B] block">Comptes</label>
          <select
            value={filter.accountStatus}
            onChange={(e) =>
              onChangeFilter({ ...filter, accountStatus: e.target.value as AccountFilterMode })
            }
            className="h-9 px-3 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] font-semibold"
          >
            <option value="all">Tous (actifs + archivés)</option>
            <option value="active">Actifs uniquement</option>
            <option value="archived">Archivés uniquement</option>
          </select>
        </div>
      </div>

      {/* Ligne 2 : Groupe par Rôle */}
      <div className="space-y-1.5 text-xs">
        <span className="font-bold text-sauge dark:text-[#9BB89B] block">
          Filtrer par rôle {filter.roles.length === 0 && '(Tous)'}
        </span>
        <div className="flex flex-wrap gap-1.5">
          {ROLE_OPTIONS.map((role) => {
            const active = filter.roles.includes(role);
            return (
              <button
                key={role}
                type="button"
                onClick={() => toggleRole(role)}
                className={`px-3 py-1.5 rounded-full font-bold border cursor-pointer transition-all ${
                  active
                    ? 'bg-terracotta text-white border-terracotta'
                    : 'bg-craie dark:bg-[#1E2E2C] border-sable dark:border-[#304744] text-foret/75 dark:text-[#B8C7C2]'
                }`}
              >
                {getAdminRoleLabel(role)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Ligne 3 : Sélection multi-salariés & multi-chantiers */}
      <div className="grid grid-cols-2 gap-4 text-xs">
        <div className="space-y-1.5">
          <span className="font-bold text-sauge dark:text-[#9BB89B] block">
            Sélection multi-salariés ({filter.profileIds.length || 'Tous'})
          </span>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 rounded-2xl bg-craie dark:bg-[#1E2E2C] border border-sable/70 dark:border-[#304744]">
            {profiles.map((p) => {
              const selected = filter.profileIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggleProfile(p.id)}
                  className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer transition-all ${
                    selected
                      ? 'bg-foret text-white border-foret dark:bg-[#235852] dark:border-[#235852]'
                      : 'bg-white dark:bg-[#172322] border-sable/80 dark:border-[#304744] text-foret/80 dark:text-[#B8C7C2]'
                  }`}
                >
                  {p.prenom} {p.nom.charAt(0)}.{p.is_active === false ? ' (Arch.)' : ''}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="font-bold text-sauge dark:text-[#9BB89B] block">
            Filtrer par chantiers ({filter.chantierIds.length || 'Tous'})
          </span>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 rounded-2xl bg-craie dark:bg-[#1E2E2C] border border-sable/70 dark:border-[#304744]">
            {chantiers.map((c) => {
              const selected = filter.chantierIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleChantier(c.id)}
                  className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer transition-all truncate max-w-[220px] ${
                    selected
                      ? 'bg-foret text-white border-foret dark:bg-[#235852] dark:border-[#235852]'
                      : 'bg-white dark:bg-[#172322] border-sable/80 dark:border-[#304744] text-foret/80 dark:text-[#B8C7C2]'
                  }`}
                >
                  {c.nom_client}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
