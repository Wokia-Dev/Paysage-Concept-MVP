import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ExternalLink, MapPin, Sparkles, Users, X } from 'lucide-react';
import { formatFrenchWeekdayDate } from '../../lib/dates';
import { getInitials, getMapsUrl, getStatusBadge } from '../../lib/formatters';
import type { ChantierColorTheme, PlanningMission } from '../../lib/planningUtils';

interface MonthMissionQuickModalProps {
  mission: PlanningMission;
  dateStr: string;
  color: ChantierColorTheme;
  currentUserId?: string;
  onClose: () => void;
  onSwitchToDayView: () => void;
}

export const MonthMissionQuickModal: React.FC<MonthMissionQuickModalProps> = ({
  mission,
  dateStr,
  color,
  currentUserId,
  onClose,
  onSwitchToDayView,
}) => {
  const { chantier, assignedMembers, isUserAssigned } = mission;
  const statusBadge = getStatusBadge(chantier.statut);
  const dateLabel = formatFrenchWeekdayDate(dateStr);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 bg-foret/60 dark:bg-black/75 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="month-mission-modal-title"
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#172322] rounded-t-3xl sm:rounded-3xl p-5 border border-sable/80 dark:border-[#2A3F3C] shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-1 bg-sable dark:bg-[#354F4C] rounded-full mx-auto sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              className={`w-3 h-3 rounded-full mt-1.5 shrink-0 ${color.dotClass}`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sauge dark:text-[#9BB89B] block capitalize">
                {dateLabel}
              </span>
              <h3
                id="month-mission-modal-title"
                className="text-base font-extrabold text-foret dark:text-[#EDF2F0] leading-snug mt-0.5"
              >
                {chantier.nom_client}
              </h3>
              <div className="flex items-center flex-wrap gap-1.5 mt-1.5">
                <span
                  className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${statusBadge.className}`}
                >
                  {statusBadge.label}
                </span>
                {isUserAssigned && (
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-sable text-foret dark:bg-[#263A37] dark:text-[#D5E6DC]">
                    Votre mission
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[48px] min-h-[48px] rounded-xl hover:bg-craie dark:hover:bg-[#263A37] text-foret/60 hover:text-foret dark:text-[#B8C7C2] dark:hover:text-[#EDF2F0] flex items-center justify-center transition-all cursor-pointer shrink-0"
            title="Fermer"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <a
          href={getMapsUrl(chantier.adresse)}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[48px] flex items-center gap-2.5 text-xs text-foret/80 hover:text-foret dark:text-[#B8C7C2] dark:hover:text-[#EDF2F0] bg-craie dark:bg-[#1E2E2C] p-3 rounded-2xl border border-sable/60 dark:border-[#304744] active:scale-[0.99] transition-all group"
          title="Ouvrir l'adresse dans Google Maps"
        >
          <div className="w-8 h-8 rounded-xl bg-white dark:bg-[#172322] border border-sable dark:border-[#304744] flex items-center justify-center shrink-0 shadow-2xs">
            <MapPin className="w-4 h-4 text-foret dark:text-[#9BB89B]" />
          </div>
          <span className="truncate font-medium text-foret dark:text-[#EDF2F0] flex-1">
            {chantier.adresse}
          </span>
          <ExternalLink className="w-4 h-4 text-foret/40 group-hover:text-foret dark:text-[#8FA5A0] dark:group-hover:text-[#EDF2F0] shrink-0" />
        </a>

        {chantier.description && (
          <p className="text-xs text-foret/75 dark:text-[#B8C7C2] leading-relaxed line-clamp-3 bg-craie/60 dark:bg-[#1E2E2C]/60 p-3 rounded-2xl border border-sable/40 dark:border-[#2A3F3C]">
            {chantier.description}
          </p>
        )}

        <div className="space-y-2 pt-1 border-t border-sable/50 dark:border-[#2A3F3C]">
          <span className="text-[11px] font-bold text-sauge dark:text-[#9BB89B] uppercase tracking-wider flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-foret dark:text-[#9BB89B]" />
            Équipe ce jour ({assignedMembers.length})
          </span>

          {assignedMembers.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {assignedMembers.map((member) => {
                const isSelf = member.id === currentUserId;
                return (
                  <span
                    key={member.id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold border ${
                      isSelf
                        ? 'bg-foret text-white border-foret dark:bg-[#235852] dark:border-[#397A75]'
                        : 'bg-craie text-foret border-sable/70 dark:bg-[#1E2E2C] dark:text-[#EDF2F0] dark:border-[#304744]'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full text-[9px] font-black flex items-center justify-center shrink-0 ${
                        isSelf
                          ? 'bg-sable text-foret dark:bg-[#172322] dark:text-[#D5E6DC]'
                          : 'bg-foret/15 text-foret dark:bg-[#263A37] dark:text-[#D5E6DC]'
                      }`}
                    >
                      {getInitials(member.prenom, member.nom)}
                    </span>
                    <span>
                      {member.prenom} {isSelf && '(Vous)'}
                    </span>
                  </span>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-foret/50 dark:text-[#8FA5A0] italic">
              Aucun équipier spécifiquement affecté ce jour.
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              onClose();
              onSwitchToDayView();
            }}
            className="min-h-[48px] px-3 py-2.5 rounded-2xl bg-craie hover:bg-sable/60 text-foret border border-sable/80 font-bold text-xs flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer dark:bg-[#1E2E2C] dark:hover:bg-[#263A37] dark:text-[#EDF2F0] dark:border-[#304744]"
          >
            <Sparkles className="w-3.5 h-3.5 text-sauge dark:text-[#9BB89B]" />
            <span>Voir le déroulé</span>
          </button>

          <Link
            to={`/chantier/${chantier.id}`}
            onClick={onClose}
            className="min-h-[48px] px-3 py-2.5 rounded-2xl bg-foret hover:bg-foret/90 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 dark:bg-[#235852] dark:hover:bg-[#2B6962]"
          >
            <span>Fiche chantier</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
};
