import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Download,
  Edit3,
  FileText,
  FolderOpen,
  MapPin,
  Plus,
  Search,
} from 'lucide-react';
import {
  createChantier,
  updateChantier,
  updateChantierStatut,
  type ChantierFormInput,
} from '../../lib/chantiersService';
import { buildChantierHoursReport } from '../../lib/adminHours';
import { downloadCsvFile, exportChantiersCsv } from '../../lib/adminCsv';
import { getTodayDateString } from '../../lib/dates';
import { getMapsUrl, getStatusBadge } from '../../lib/formatters';
import { formatHours } from '../../lib/hours';
import { AdminChantierFormModal } from '../../components/admin/AdminChantierFormModal';
import { AdminChantierDrawer } from '../../components/admin/AdminChantierDrawer';
import type { Affectation, Chantier, ChantierDocument, ChantierStatut, PointageLocal, Profile } from '../../types/database';

interface AdminChantiersPageProps {
  chantiers: Chantier[];
  profiles: Profile[];
  affectations: Affectation[];
  pointages: PointageLocal[];
  documents: ChantierDocument[];
  onRefresh: () => Promise<void>;
}

function emptyChantierForm(): ChantierFormInput {
  return {
    nom_client: '',
    adresse: '',
    statut: 'en_cours',
    date_debut: getTodayDateString(0),
    date_fin: getTodayDateString(7),
    contact_client: '',
    telephone_client: '',
    consignes_securite: '',
    description: '',
  };
}

export function AdminChantiersPage({
  chantiers,
  profiles,
  affectations,
  pointages,
  documents,
  onRefresh,
}: AdminChantiersPageProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'tous' | ChantierStatut>('tous');
  const [drawerChantierId, setDrawerChantierId] = useState<string | null>(null);

  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<ChantierFormInput>(emptyChantierForm);
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const todayStr = getTodayDateString(0);

  const docsCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const doc of documents) {
      map.set(doc.chantier_id, (map.get(doc.chantier_id) ?? 0) + 1);
    }
    return map;
  }, [documents]);

  const hoursMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const pt of pointages) {
      if (!pt.chantier_id) continue;
      map.set(pt.chantier_id, (map.get(pt.chantier_id) ?? 0) + (Number(pt.heures_totales) || 0));
    }
    return map;
  }, [pointages]);

  const todayWorkersMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const aff of affectations) {
      if (aff.date_intervention !== todayStr) continue;
      const set = map.get(aff.chantier_id) ?? new Set<string>();
      set.add(aff.profile_id);
      map.set(aff.chantier_id, set);
    }
    return map;
  }, [affectations, todayStr]);

  const filteredChantiers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chantiers.filter((c) => {
      if (statusFilter !== 'tous' && c.statut !== statusFilter) return false;
      if (!q) return true;
      return (
        c.nom_client.toLowerCase().includes(q) ||
        c.adresse.toLowerCase().includes(q) ||
        Boolean(c.contact_client?.toLowerCase().includes(q)) ||
        Boolean(c.description?.toLowerCase().includes(q))
      );
    });
  }, [chantiers, search, statusFilter]);

  const openCreate = () => {
    setFormState(emptyChantierForm());
    setEditingId(null);
    setFormError(null);
    setFormMode('create');
  };

  const openEdit = (ch: Chantier) => {
    setFormState({
      nom_client: ch.nom_client,
      adresse: ch.adresse,
      statut: ch.statut,
      date_debut: ch.date_debut || '',
      date_fin: ch.date_fin || '',
      contact_client: ch.contact_client || '',
      telephone_client: ch.telephone_client || '',
      consignes_securite: ch.consignes_securite || '',
      description: ch.description || '',
    });
    setEditingId(ch.id);
    setFormError(null);
    setFormMode('edit');
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingForm) return;
    setFormError(null);
    if (!formState.nom_client.trim() || !formState.adresse.trim()) {
      setFormError('Le nom du client et l’adresse sont obligatoires.');
      return;
    }
    if (formState.date_debut && formState.date_fin && formState.date_debut > formState.date_fin) {
      setFormError('La date de fin doit être postérieure ou égale à la date de début.');
      return;
    }

    setSavingForm(true);
    try {
      const res =
        formMode === 'create'
          ? await createChantier(formState)
          : editingId
            ? await updateChantier(editingId, formState)
            : { ok: false, error: 'Chantier introuvable' };

      if (!res.ok) {
        setFormError(res.error || 'Erreur lors de l’enregistrement.');
        return;
      }

      setFeedback({
        text: formMode === 'create' ? 'Chantier créé avec succès.' : 'Chantier mis à jour.',
        type: 'success',
      });
      setFormMode(null);
      setEditingId(null);
      setFormError(null);
      await onRefresh();
    } finally {
      setSavingForm(false);
    }
  };

  const handleQuickStatut = async (chantierId: string, statut: ChantierStatut) => {
    const res = await updateChantierStatut(chantierId, statut);
    if (!res.ok) {
      setFeedback({ text: res.error || 'Erreur changement de statut.', type: 'error' });
      return;
    }
    setFeedback({ text: 'Statut mis à jour.', type: 'success' });
    await onRefresh();
  };

  const handleExportCsv = () => {
    const filteredIds = new Set(filteredChantiers.map((c) => c.id));
    const relevantPt = pointages.filter((p) => p.chantier_id && filteredIds.has(p.chantier_id));
    const report = buildChantierHoursReport(relevantPt, filteredChantiers);
    const existingIds = new Set(report.map((r) => r.chantierId));
    for (const ch of filteredChantiers) {
      if (!existingIds.has(ch.id)) {
        report.push({
          chantier: ch,
          chantierId: ch.id,
          nomClient: ch.nom_client,
          statut: ch.statut,
          totalHours: 0,
          normalHours: 0,
          declaredOvertimeHours: 0,
          totalPause: 0,
          workersCount: 0,
          daysCount: 0,
          pointagesCount: 0,
        });
      }
    }
    const csv = exportChantiersCsv(report);
    downloadCsvFile(`chantiers-${todayStr}.csv`, csv);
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
              placeholder="Rechercher un client, une adresse, un contact..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-craie dark:bg-[#1E2E2C] border border-sable dark:border-[#304744] text-xs"
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            {(
              [
                { key: 'tous', label: 'Tous' },
                { key: 'en_cours', label: 'En cours' },
                { key: 'en_attente', label: 'En attente' },
                { key: 'termine', label: 'Terminés' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`px-3 py-2 rounded-xl font-bold border cursor-pointer transition-all ${
                  statusFilter === tab.key
                    ? 'bg-foret text-white border-foret dark:bg-[#235852] dark:border-[#235852]'
                    : 'bg-craie dark:bg-[#1E2E2C] border-sable dark:border-[#304744] text-foret/75 dark:text-[#B8C7C2]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-4 py-2.5 rounded-xl bg-craie hover:bg-sable/60 dark:bg-[#1E2E2C] dark:hover:bg-[#263A37] border border-sable dark:border-[#304744] text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl bg-terracotta hover:bg-terracotta/90 text-white text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Nouveau chantier</span>
          </button>
        </div>
      </div>

      {/* Tableau chantiers */}
      <div className="bg-white dark:bg-[#172322] rounded-3xl border border-sable/80 dark:border-[#2A3F3C] shadow-soft overflow-hidden">
        {filteredChantiers.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Briefcase className="w-8 h-8 mx-auto text-sauge/60" />
            <p className="text-sm font-bold">Aucun chantier trouvé</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-craie dark:bg-[#1E2E2C] border-b border-sable dark:border-[#2A3F3C] text-[11px] uppercase text-sauge dark:text-[#9BB89B]">
                <th className="p-4">Client / Chantier</th>
                <th className="p-4">Statut</th>
                <th className="p-4">Période</th>
                <th className="p-4">Aujourd'hui</th>
                <th className="p-4">Docs</th>
                <th className="p-4">Heures pointées</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredChantiers.map((ch) => {
                const badge = getStatusBadge(ch.statut);
                const docsCount = docsCountMap.get(ch.id) ?? 0;
                const hoursTotal = hoursMap.get(ch.id) ?? 0;
                const workersToday = todayWorkersMap.get(ch.id)?.size ?? 0;

                return (
                  <tr
                    key={ch.id}
                    className="border-b border-sable/50 dark:border-[#2A3F3C]/50 hover:bg-craie/60 dark:hover:bg-[#1E2E2C]/60 transition-colors"
                  >
                    <td className="p-4 max-w-xs">
                      <button
                        type="button"
                        onClick={() => setDrawerChantierId(ch.id)}
                        className="font-extrabold text-sm text-foret dark:text-[#EDF2F0] hover:underline text-left cursor-pointer block truncate"
                      >
                        {ch.nom_client}
                      </button>
                      <a
                        href={getMapsUrl(ch.adresse)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-sauge dark:text-[#9BB89B] hover:underline flex items-center gap-1 mt-0.5 truncate"
                      >
                        <MapPin className="w-3 h-3 text-terracotta shrink-0" />
                        <span className="truncate">{ch.adresse}</span>
                      </a>
                    </td>

                    <td className="p-4">
                      <select
                        value={ch.statut}
                        onChange={(e) => void handleQuickStatut(ch.id, e.target.value as ChantierStatut)}
                        aria-label={`Statut de ${ch.nom_client}`}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-full border cursor-pointer ${badge.className}`}
                      >
                        <option value="en_attente">En attente</option>
                        <option value="en_cours">En cours</option>
                        <option value="termine">Terminé</option>
                      </select>
                    </td>

                    <td className="p-4 whitespace-nowrap text-foret/80 dark:text-[#B8C7C2]">
                      {ch.date_debut || '—'} &rarr; {ch.date_fin || '—'}
                    </td>

                    <td className="p-4 font-bold">{workersToday} équipier(s)</td>

                    <td className="p-4">
                      <span className="inline-flex items-center gap-1 font-bold text-foret/80 dark:text-[#B8C7C2]">
                        <FileText className="w-3.5 h-3.5 text-sauge" />
                        {docsCount}
                      </span>
                    </td>

                    <td className="p-4 font-extrabold">{formatHours(hoursTotal)}</td>

                    <td className="p-4 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(ch)}
                        className="px-3 py-1.5 rounded-xl bg-craie hover:bg-sable/60 dark:bg-[#1E2E2C] dark:hover:bg-[#263A37] border border-sable dark:border-[#304744] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Modifier</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDrawerChantierId(ch.id)}
                        className="px-3 py-1.5 rounded-xl bg-foret hover:bg-foret/90 dark:bg-[#235852] dark:hover:bg-[#2B6962] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Détails & Docs</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {formMode && (
        <AdminChantierFormModal
          mode={formMode}
          form={formState}
          saving={savingForm}
          error={formError}
          onChange={setFormState}
          onClose={() => {
            if (savingForm) return;
            setFormMode(null);
            setEditingId(null);
            setFormError(null);
          }}
          onSubmit={handleSubmitForm}
        />
      )}

      {drawerChantierId && (
        <AdminChantierDrawer
          chantierId={drawerChantierId}
          pointages={pointages}
          allProfiles={profiles}
          onEditChantier={(ch) => {
            setDrawerChantierId(null);
            openEdit(ch);
          }}
          onClose={() => setDrawerChantierId(null)}
          onDataChanged={onRefresh}
        />
      )}
    </div>
  );
}
