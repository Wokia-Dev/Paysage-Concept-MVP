import React, { useMemo, useState } from 'react';
import {
  Clock,
  Edit3,
  FileText,
  MapPin,
  Phone,
  ShieldAlert,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { useChantierDetail } from '../../hooks/useChantierDetail';
import { getMapsUrl, getStatusBadge } from '../../lib/formatters';
import { formatHours } from '../../lib/hours';
import { ChantierDocumentsSection } from '../chantiers/ChantierDocumentsSection';
import { ChantierAffectationManager } from '../chantiers/ChantierAffectationManager';
import type { Chantier, ChantierStatut, PointageLocal, Profile } from '../../types/database';

interface AdminChantierDrawerProps {
  chantierId: string;
  pointages: PointageLocal[];
  allProfiles: Profile[];
  onEditChantier: (chantier: Chantier) => void;
  onClose: () => void;
  onDataChanged: () => Promise<void>;
}

export const AdminChantierDrawer: React.FC<AdminChantierDrawerProps> = ({
  chantierId,
  pointages,
  allProfiles,
  onEditChantier,
  onClose,
  onDataChanged,
}) => {
  const { profile, isDemo, isOnline } = useAuth();
  const [tab, setTab] = useState<'infos' | 'documents' | 'affectations' | 'heures'>('infos');

  const detail = useChantierDetail(chantierId, profile, { isDemo, isOnline });
  const chantier = detail.chantier;

  const chantierHoursByWorker = useMemo(() => {
    const profileMap = new Map(allProfiles.map((p) => [p.id, p]));
    const byWorker = new Map<string, { total: number; sup: number; days: number }>();
    let grandTotal = 0;

    for (const pt of pointages) {
      if (pt.chantier_id !== chantierId) continue;
      const tot = Number(pt.heures_totales) || 0;
      const sup = Number(pt.heures_sup) || 0;
      grandTotal += tot;
      const cur = byWorker.get(pt.profile_id) ?? { total: 0, sup: 0, days: 0 };
      cur.total += tot;
      cur.sup += sup;
      if (tot > 0) cur.days += 1;
      byWorker.set(pt.profile_id, cur);
    }

    const rows = Array.from(byWorker.entries())
      .map(([pid, stats]) => ({
        profile: profileMap.get(pid),
        profileId: pid,
        ...stats,
      }))
      .sort((a, b) => b.total - a.total);

    return { rows, grandTotal };
  }, [allProfiles, chantierId, pointages]);

  if (!chantier) {
    if (detail.loading) {
      return (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/55 dark:bg-black/75 backdrop-blur-xs flex justify-end"
        >
          <div className="w-full max-w-3xl bg-white dark:bg-[#172322] h-full p-8 shadow-2xl border-l border-sable dark:border-[#2A3F3C] flex items-center justify-center text-xs font-bold text-sauge dark:text-[#9BB89B]">
            Chargement du chantier...
          </div>
        </div>
      );
    }
    return null;
  }

  const badge = getStatusBadge(chantier.statut);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/55 dark:bg-black/75 backdrop-blur-xs flex justify-end"
    >
      <div className="w-full max-w-3xl bg-white dark:bg-[#172322] h-full overflow-y-auto shadow-2xl border-l border-sable dark:border-[#2A3F3C] flex flex-col">
        {/* En-tête */}
        <div className="sticky top-0 z-10 bg-white/95 dark:bg-[#172322]/95 backdrop-blur-md border-b border-sable dark:border-[#2A3F3C] px-6 py-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${badge.className}`}>
                {badge.label}
              </span>
              <span className="text-[11px] text-sauge dark:text-[#9BB89B] font-semibold">
                {chantier.date_debut || '—'} → {chantier.date_fin || '—'}
              </span>
            </div>
            <h2 className="text-lg font-extrabold text-foret dark:text-[#EDF2F0] mt-1 truncate">
              {chantier.nom_client}
            </h2>
            <a
              href={getMapsUrl(chantier.adresse)}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-sauge dark:text-[#9BB89B] hover:underline flex items-center gap-1 mt-0.5"
            >
              <MapPin className="w-3.5 h-3.5 text-terracotta dark:text-[#E38D69]" />
              <span>{chantier.adresse}</span>
            </a>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onEditChantier(chantier)}
              className="px-3.5 py-2 rounded-xl bg-craie hover:bg-sable/50 dark:bg-[#1E2E2C] dark:hover:bg-[#263A37] border border-sable dark:border-[#304744] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Modifier</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le panneau"
              className="w-10 h-10 rounded-xl hover:bg-craie dark:hover:bg-[#263A37] flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Onglets */}
        <div className="px-6 pt-4 border-b border-sable/60 dark:border-[#2A3F3C] flex gap-2">
          {[
            { key: 'infos', label: 'Fiche & Statut', icon: UserCheck },
            {
              key: 'documents',
              label: `Documents (${detail.documents.length})`,
              icon: FileText,
            },
            { key: 'affectations', label: 'Affectations', icon: Users },
            {
              key: 'heures',
              label: `Heures (${formatHours(chantierHoursByWorker.grandTotal)})`,
              icon: Clock,
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key as typeof tab)}
                className={`px-4 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-terracotta text-foret dark:text-[#EDF2F0] bg-craie dark:bg-[#1E2E2C]'
                    : 'border-transparent text-foret/65 dark:text-[#9BB89B] hover:text-foret'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-6 space-y-5 flex-1">
          {detail.actionFeedback && (
            <div
              className={`p-3 rounded-xl text-xs font-bold border ${
                detail.actionFeedbackType === 'error'
                  ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/70 dark:text-rose-200 dark:border-rose-700/60'
                  : 'bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700/60'
              }`}
            >
              {detail.actionFeedback}
            </div>
          )}

          {tab === 'infos' && (
            <div className="space-y-4 text-xs">
              <div className="p-4 rounded-2xl bg-craie dark:bg-[#1E2E2C] border border-sable/80 dark:border-[#304744] space-y-2">
                <label className="block font-bold text-foret dark:text-[#EDF2F0]">
                  Changer rapidement le statut
                </label>
                <div className="flex gap-2">
                  {(['en_attente', 'en_cours', 'termine'] as ChantierStatut[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={async () => {
                        await detail.handleStatutChange(st);
                        await onDataChanged();
                      }}
                      className={`px-4 py-2 rounded-xl font-bold border cursor-pointer transition-all ${
                        chantier.statut === st
                          ? 'bg-foret text-white border-foret dark:bg-[#235852] dark:border-[#235852]'
                          : 'bg-white dark:bg-[#172322] border-sable dark:border-[#304744] text-foret/75 dark:text-[#B8C7C2]'
                      }`}
                    >
                      {getStatusBadge(st).label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-craie dark:bg-[#1E2E2C] border border-sable/80 dark:border-[#304744] space-y-1">
                  <span className="text-[11px] font-bold uppercase text-sauge dark:text-[#9BB89B]">
                    Contact client
                  </span>
                  <p className="font-bold text-foret dark:text-[#EDF2F0]">
                    {chantier.contact_client || 'Non renseigné'}
                  </p>
                  {chantier.telephone_client && (
                    <p className="flex items-center gap-1.5 text-foret/80 dark:text-[#B8C7C2]">
                      <Phone className="w-3.5 h-3.5" />
                      <span>{chantier.telephone_client}</span>
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-2xl bg-craie dark:bg-[#1E2E2C] border border-sable/80 dark:border-[#304744] space-y-1">
                  <span className="text-[11px] font-bold uppercase text-sauge dark:text-[#9BB89B] flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5 text-terracotta" />
                    Consignes sécurité / accès
                  </span>
                  <p className="text-foret/85 dark:text-[#EDF2F0]">
                    {chantier.consignes_securite || 'Aucune consigne spécifique'}
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-craie dark:bg-[#1E2E2C] border border-sable/80 dark:border-[#304744] space-y-1">
                <span className="text-[11px] font-bold uppercase text-sauge dark:text-[#9BB89B]">
                  Description des travaux
                </span>
                <p className="leading-relaxed text-foret/90 dark:text-[#EDF2F0]">
                  {chantier.description || 'Aucune description renseignée.'}
                </p>
              </div>
            </div>
          )}

          {tab === 'documents' && (
            <ChantierDocumentsSection
              documents={detail.documents}
              loading={detail.documentsLoading}
              documentsError={detail.documentsError}
              requiresAuth={detail.documentsRequiresAuth}
              isDemo={isDemo}
              isOnline={isOnline}
              currentUserId={profile?.id}
              currentUserRole={profile?.role}
              uploading={detail.uploadingDocument}
              deletingId={detail.deletingDocumentId}
              openingId={detail.openingDocumentId}
              fallbackLink={detail.documentFallbackLink}
              onUpload={async (file, customName) => {
                const res = await detail.handleUploadDocument(file, customName);
                if (res.ok) await onDataChanged();
                return res;
              }}
              onDelete={async (doc) => {
                await detail.handleDeleteDocument(doc);
                await onDataChanged();
              }}
              onOpen={detail.handleOpenDocument}
              onClearFallbackLink={detail.clearDocumentFallbackLink}
              onBlockedAction={detail.handleBlockedDocumentAction}
            />
          )}

          {tab === 'affectations' && (
            <ChantierAffectationManager
              chantier={chantier}
              allChantiers={detail.allChantiers}
              profiles={detail.allProfiles}
              allAffectations={detail.allAffectations}
              activeDate={detail.targetDate}
              onChangeActiveDate={detail.setTargetDate}
              onToggleWorker={async (workerId) => {
                await detail.handleToggleWorker(workerId);
                await onDataChanged();
              }}
              onApplyBatch={async (payload) => {
                const ok = await detail.handleApplyBatchAffectations(payload);
                if (ok) await onDataChanged();
                return ok;
              }}
            />
          )}

          {tab === 'heures' && (
            <div className="space-y-3 text-xs">
              <div className="p-4 rounded-2xl bg-craie dark:bg-[#1E2E2C] border border-sable/80 dark:border-[#304744] flex items-center justify-between">
                <span className="font-bold">Total des heures pointées sur ce chantier</span>
                <span className="text-lg font-extrabold text-foret dark:text-[#EDF2F0]">
                  {formatHours(chantierHoursByWorker.grandTotal)}
                </span>
              </div>

              {chantierHoursByWorker.rows.length === 0 ? (
                <p className="text-center py-8 text-sauge dark:text-[#9BB89B]">
                  Aucun pointage enregistré pour ce chantier.
                </p>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-sable dark:border-[#2A3F3C] text-[11px] uppercase text-sauge dark:text-[#9BB89B]">
                      <th className="py-2">Salarié</th>
                      <th className="py-2">Jours</th>
                      <th className="py-2">Heures sup</th>
                      <th className="py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {chantierHoursByWorker.rows.map((r) => (
                      <tr
                        key={r.profileId}
                        className="border-b border-sable/50 dark:border-[#2A3F3C]/60"
                      >
                        <td className="py-2.5 font-bold">
                          {r.profile ? `${r.profile.prenom} ${r.profile.nom}` : 'Salarié'}
                        </td>
                        <td className="py-2.5">{r.days} j</td>
                        <td className="py-2.5 text-terracotta dark:text-[#E38D69] font-semibold">
                          {formatHours(r.sup)}
                        </td>
                        <td className="py-2.5 text-right font-extrabold">{formatHours(r.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
