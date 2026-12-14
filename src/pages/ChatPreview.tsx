import { useState } from 'react';
import type { ChatConversation } from '../types/chat';
import { useChat } from '../hooks/useChat';
import { ChatRoomView } from '../components/modules/ChatRoomView';
import {
  MessageSquare,
  Trees,
  Briefcase,
  Clock,
  Loader2,
  Archive,
  ChevronDown,
  Lock,
} from 'lucide-react';

function ChannelCard({
  channel,
  onSelect,
}: {
  channel: ChatConversation;
  onSelect: (id: string) => void;
}) {
  const isEquipe = channel.category === 'equipe';
  const isArchived = Boolean(channel.isArchived);

  return (
    <button
      type="button"
      onClick={() => onSelect(channel.id)}
      className={`w-full text-left min-h-[56px] p-4 rounded-2xl sm:rounded-3xl border shadow-soft hover:border-sauge dark:hover:border-[#4A6B66] transition-all cursor-pointer active:scale-[0.99] flex items-center justify-between gap-3 group ${
        isArchived
          ? 'bg-white/80 dark:bg-[#172322]/85 border-sable/70 dark:border-[#2A3F3C]/80'
          : 'bg-white dark:bg-[#172322] border-sable/80 dark:border-[#2A3F3C]'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div
          className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border group-hover:scale-105 transition-transform ${
            isArchived
              ? 'bg-sable/45 dark:bg-[#1E2E2C]/80 text-foret/70 dark:text-[#8FA5A0] border-sable/40 dark:border-[#304744]/80'
              : 'bg-sable/60 dark:bg-[#1E2E2C] text-foret dark:text-[#EDF2F0] border-sable/50 dark:border-[#304744]'
          }`}
        >
          {isEquipe ? (
            <Trees className="w-5 h-5 text-foret dark:text-[#9BB89B]" />
          ) : isArchived ? (
            <Archive className="w-5 h-5 text-foret/65 dark:text-[#9BB89B]" />
          ) : (
            <Briefcase className="w-5 h-5 text-terracotta dark:text-[#E38D69]" />
          )}
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2
              className={`text-xs sm:text-sm font-extrabold truncate ${
                isArchived
                  ? 'text-foret/85 dark:text-[#D5E0DC]'
                  : 'text-foret dark:text-[#EDF2F0]'
              }`}
            >
              {channel.title}
            </h2>
            {isArchived && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-sable/70 dark:bg-[#1E2E2C] text-foret/75 dark:text-[#B8C7C2] border border-sable dark:border-[#304744] text-[10px] font-bold shrink-0">
                <Lock className="w-2.5 h-2.5" />
                Archivé
              </span>
            )}
            {channel.hasPendingMessages && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/75 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-700/60 text-[10px] font-bold shrink-0">
                <Clock className="w-2.5 h-2.5" />
                En attente
              </span>
            )}
          </div>
          <p className="text-xs text-foret/70 dark:text-[#B8C7C2] truncate mt-0.5">
            {channel.subtitle}
          </p>
        </div>
      </div>

      <div className="text-right shrink-0 flex flex-col items-end justify-center">
        {channel.time && (
          <span className="text-[11px] text-sauge dark:text-[#9BB89B] font-medium block">
            {channel.time}
          </span>
        )}
        {channel.unreadCount > 0 ? (
          <span className="bg-terracotta text-white text-[11px] font-bold px-2 py-0.5 rounded-full inline-block mt-1 shadow-xs animate-in zoom-in duration-200">
            {channel.unreadCount}
          </span>
        ) : (
          <Clock className="w-3.5 h-3.5 text-foret/30 dark:text-[#8FA5A0] inline-block mt-1" />
        )}
      </div>
    </button>
  );
}

export function ChatPreview() {
  const {
    equipeChannels,
    chantierChannels,
    archivedChantierChannels,
    activeConversation,
    loading,
    isDemo,
    isOnline,
    sendError,
    handleSelectConversation,
    handleBackFromRoom,
    handleSendMessage,
    handleRetrySync,
    handleDiscardMessage,
  } = useChat();
  const [isArchivedExpanded, setIsArchivedExpanded] = useState(false);

  const archivedUnreadCount = archivedChantierChannels.reduce(
    (sum, ch) => sum + (ch.unreadCount > 0 ? ch.unreadCount : 0),
    0
  );

  if (activeConversation) {
    return (
      <ChatRoomView
        conversation={activeConversation}
        onBack={handleBackFromRoom}
        onSendMessage={handleSendMessage}
        isDemo={isDemo}
        isOnline={isOnline}
        sendError={sendError}
        onRetrySync={handleRetrySync}
        onDiscardMessage={handleDiscardMessage}
      />
    );
  }

  return (
    <div className="space-y-4 max-w-md mx-auto pb-6">
      {/* 1. En-tête Biophilique */}
      <div className="bg-white dark:bg-[#172322] rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-sable/80 dark:border-[#2A3F3C] shadow-soft">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-extrabold text-foret dark:text-[#EDF2F0] tracking-tight">
              Messagerie d'équipe
            </h1>
            <p className="text-xs text-sauge dark:text-[#9BB89B] font-medium mt-0.5">
              Canal principal & discussions par chantier
            </p>
          </div>
          <div className="w-10 h-10 rounded-2xl bg-sable/60 dark:bg-[#1E2E2C] text-foret dark:text-[#EDF2F0] flex items-center justify-center shrink-0">
            <MessageSquare className="w-5 h-5 text-terracotta dark:text-[#E38D69]" />
          </div>
        </div>
      </div>

      {loading &&
      equipeChannels.length === 0 &&
      chantierChannels.length === 0 &&
      archivedChantierChannels.length === 0 ? (
        <div className="bg-white dark:bg-[#172322] rounded-2xl sm:rounded-3xl p-8 border border-sable/80 dark:border-[#2A3F3C] text-center space-y-2 shadow-soft">
          <Loader2 className="w-6 h-6 mx-auto animate-spin text-terracotta dark:text-[#E38D69]" />
          <p className="text-xs font-bold text-foret dark:text-[#EDF2F0]">
            Chargement des canaux...
          </p>
        </div>
      ) : (
        <>
          {/* 2. Canal Principal (toujours tout en haut en premier) */}
          {equipeChannels.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-sauge dark:text-[#9BB89B] px-1">
                Canal principal
              </h2>
              <div className="space-y-2.5">
                {equipeChannels.map((ch) => (
                  <ChannelCard
                    key={ch.id}
                    channel={ch}
                    onSelect={handleSelectConversation}
                  />
                ))}
              </div>
            </section>
          )}

          {/* 3. Liste des Canaux par Chantier actifs */}
          <section className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-sauge dark:text-[#9BB89B]">
                Canaux par chantier
              </h2>
              <span className="text-[11px] font-bold text-foret/50 dark:text-[#8FA5A0]">
                {chantierChannels.length}
              </span>
            </div>

            {chantierChannels.length === 0 ? (
              <div className="bg-white dark:bg-[#172322] rounded-2xl sm:rounded-3xl p-6 border border-sable/80 dark:border-[#2A3F3C] text-center space-y-1.5 shadow-soft">
                <Briefcase className="w-7 h-7 mx-auto text-sauge/50 dark:text-[#9BB89B]/60" />
                <p className="text-xs font-bold text-foret dark:text-[#EDF2F0]">
                  {archivedChantierChannels.length > 0
                    ? 'Aucun chantier actif en cours'
                    : 'Aucun canal chantier disponible'}
                </p>
                <p className="text-[11px] text-foret/60 dark:text-[#B8C7C2]">
                  {archivedChantierChannels.length > 0
                    ? 'Les discussions de vos chantiers terminés sont disponibles dans la section archivée ci-dessous.'
                    : "Vos discussions de chantier apparaissent ici dès qu'un chantier vous est affecté."}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {chantierChannels.map((ch) => (
                  <ChannelCard
                    key={ch.id}
                    channel={ch}
                    onSelect={handleSelectConversation}
                  />
                ))}
              </div>
            )}
          </section>

          {/* 4. Chantiers terminés / archivés (section repliable tout en bas) */}
          {archivedChantierChannels.length > 0 && (
            <section className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => setIsArchivedExpanded((prev) => !prev)}
                aria-expanded={isArchivedExpanded}
                aria-controls="archived-chantiers-list"
                className="w-full min-h-[48px] px-3.5 py-2.5 rounded-2xl bg-sable/45 hover:bg-sable/65 dark:bg-[#172322] dark:hover:bg-[#1E2E2C] border border-sable/80 dark:border-[#2A3F3C] flex items-center justify-between gap-2 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Archive className="w-4 h-4 text-foret/70 dark:text-[#9BB89B] shrink-0" />
                  <span className="text-[11px] font-bold uppercase tracking-wider text-foret/80 dark:text-[#B8C7C2] truncate">
                    Chantiers terminés / archivés
                  </span>
                  <span className="text-[11px] font-bold text-foret/60 dark:text-[#8FA5A0] bg-white/80 dark:bg-[#1E2E2C] px-2 py-0.5 rounded-full border border-sable/60 dark:border-[#304744]">
                    {archivedChantierChannels.length}
                  </span>
                  {!isArchivedExpanded && archivedUnreadCount > 0 && (
                    <span className="bg-terracotta text-white text-[11px] font-bold px-2 py-0.5 rounded-full">
                      {archivedUnreadCount}
                    </span>
                  )}
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-foret/60 dark:text-[#9BB89B] shrink-0 transition-transform duration-200 ${
                    isArchivedExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isArchivedExpanded && (
                <div id="archived-chantiers-list" className="space-y-2.5">
                  {archivedChantierChannels.map((ch) => (
                    <ChannelCard
                      key={ch.id}
                      channel={ch}
                      onSelect={handleSelectConversation}
                    />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
