import { useState, useRef, useEffect } from 'react';
import type { ChatConversation, ChatMessage } from '../../types/chat';
import { formatDaySeparatorLabel } from '../../lib/chatUtils';

const DEMO_ENABLED = import.meta.env.VITE_ENABLE_DEMO === 'true';
import {
  AlertCircle, Archive, ArrowLeft, Briefcase, CheckCheck, Clock,
  Lock, Radio, RefreshCw, Send, Trash2, Trees, Users, WifiOff,
} from 'lucide-react';

interface ChatRoomViewProps {
  conversation: ChatConversation;
  onBack: () => void;
  onSendMessage: (conversationId: string, content: string) => void | Promise<void>;
  isDemo?: boolean;
  isOnline?: boolean;
  sendError?: string | null;
  onRetrySync?: () => void | Promise<void>;
  onDiscardMessage?: (messageId: string) => void | Promise<void>;
}

export function ChatRoomView({
  conversation, onBack, onSendMessage, isDemo = false, isOnline = true,
  sendError = null, onRetrySync, onDiscardMessage,
}: ChatRoomViewProps) {
  const [inputText, setInputText] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isArchived = Boolean(conversation.isArchived);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation.messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isArchived) return;
    const trimmed = inputText.trim();
    if (!trimmed) return;
    void onSendMessage(conversation.id, trimmed);
    setInputText('');
  };

  const categoryIcon = isArchived ? (
    <Archive className="w-4 h-4 text-foret/70 dark:text-[#9BB89B]" />
  ) : conversation.category === 'equipe' ? (
    <Trees className="w-4 h-4 text-foret dark:text-[#9BB89B]" />
  ) : (
    <Briefcase className="w-4 h-4 text-terracotta dark:text-[#E38D69]" />
  );

  const categoryLabel = isArchived
    ? 'Chantier terminé • Archivé'
    : conversation.category === 'equipe'
      ? "Canal d'équipe"
      : 'Canal de chantier';

  const renderStatusPill = () => {
    if (isArchived) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sable/70 dark:bg-[#1E2E2C] text-foret/80 dark:text-[#B8C7C2] text-[10px] font-bold border border-sable dark:border-[#304744]">
          <Lock className="w-3 h-3" />
          Lecture seule
        </span>
      );
    }
    if (DEMO_ENABLED && isDemo) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sable/70 dark:bg-[#1E2E2C] text-foret dark:text-[#D5E6DC] text-[10px] font-bold border border-sable dark:border-[#304744]">
          Démo
        </span>
      );
    }
    if (!isOnline) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/75 text-amber-800 dark:text-amber-300 text-[10px] font-bold border border-amber-200 dark:border-amber-700/60">
          <WifiOff className="w-3 h-3" />
          Hors-ligne
        </span>
      );
    }
    if (conversation.hasPendingMessages) {
      return (
        <button
          type="button"
          onClick={() => onRetrySync && void onRetrySync()}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-terracotta/10 dark:bg-terracotta/20 text-terracotta dark:text-[#F0A07E] text-[10px] font-bold border border-terracotta/30 dark:border-terracotta/40 cursor-pointer active:scale-95 transition-transform"
          title="Synchroniser les messages en attente"
        >
          <Clock className="w-3 h-3" />
          En attente
        </button>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/75 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold border border-emerald-200 dark:border-emerald-700/60">
        <Radio className="w-3 h-3" />
        En ligne
      </span>
    );
  };

  let lastDayLabel = '';

  return (
    <div className="flex flex-col h-[calc(100dvh-12rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] min-h-[320px] max-w-md mx-auto">
      {/* 1. Header de la conversation */}
      <header className="bg-white dark:bg-[#172322] rounded-2xl border border-sable/80 dark:border-[#2A3F3C] shadow-soft p-2.5 flex items-center justify-between gap-2 shrink-0 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Retour à la liste des canaux"
            className="min-w-[48px] min-h-[48px] w-12 h-12 rounded-2xl flex items-center justify-center text-foret dark:text-[#EDF2F0] hover:bg-sable/50 dark:hover:bg-[#263A37] active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5 text-foret dark:text-[#EDF2F0]" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="p-1 rounded-lg bg-sable/60 dark:bg-[#1E2E2C] shrink-0">{categoryIcon}</span>
              <h1 className="text-sm font-extrabold text-foret dark:text-[#EDF2F0] truncate">
                {conversation.title}
              </h1>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-foret/60 dark:text-[#B8C7C2] mt-0.5">
              <span>{categoryLabel}</span>
              {conversation.participantsCount !== undefined && conversation.participantsCount > 0 && (
                <>
                  <span>•</span>
                  <span className="flex items-center gap-1">
                    <Users className="w-3 h-3 text-sauge dark:text-[#9BB89B]" />
                    {conversation.participantsCount} membres
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="shrink-0">{renderStatusPill()}</div>
      </header>

      {sendError && (
        <div className="mb-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/75 border border-rose-200 dark:border-rose-700/60 text-rose-800 dark:text-rose-200 text-xs flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span className="truncate font-medium">{sendError}</span>
          </div>
          {onRetrySync && isOnline && !isDemo && !isArchived && (
            <button
              type="button"
              onClick={() => void onRetrySync()}
              className="min-h-[48px] px-3 py-1.5 rounded-lg bg-rose-100 dark:bg-rose-900/70 text-rose-900 dark:text-rose-100 font-bold text-[11px] flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              Réessayer
            </button>
          )}
        </div>
      )}

      {/* 2. Zone de messages avec défilement */}
      <div className="flex-1 overflow-y-auto px-1 space-y-3 pb-2 no-scrollbar">
        {conversation.messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-sable/60 dark:bg-[#1E2E2C] flex items-center justify-center text-sauge dark:text-[#9BB89B]">
              {categoryIcon}
            </div>
            <p className="text-xs font-bold text-foret dark:text-[#EDF2F0]">
              Aucun message dans ce canal
            </p>
            <p className="text-[11px] text-foret/60 dark:text-[#B8C7C2] max-w-[240px]">
              {isArchived
                ? "Ce chantier est terminé. Aucun message n'a été échangé dans ce canal."
                : "Démarrez la discussion avec l'équipe. Vos messages restent disponibles même hors-ligne."}
            </p>
          </div>
        ) : (
          conversation.messages.map((msg: ChatMessage) => {
            const dayLabel = formatDaySeparatorLabel(msg.createdAt);
            const showDaySeparator = dayLabel !== lastDayLabel;
            if (showDaySeparator) lastDayLabel = dayLabel;
            const isPending = msg.synced === false;

            return (
              <div key={msg.id} className="space-y-3">
                {showDaySeparator && (
                  <div className="flex items-center justify-center my-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-sauge dark:text-[#9BB89B] bg-sable/50 dark:bg-[#1E2E2C] border border-sable/60 dark:border-[#304744] px-3 py-1 rounded-full">
                      {dayLabel}
                    </span>
                  </div>
                )}

                {msg.isOutgoing ? (
                  <div className="flex flex-col items-end space-y-1 animate-in fade-in slide-in-from-bottom-2 duration-200">
                    <div className="bg-foret text-blanc rounded-2xl rounded-tr-xs shadow-xs dark:bg-[#235852] dark:text-[#F2F7F5] dark:border dark:border-[#397A75]/50 px-4 py-3 max-w-[85%] text-xs leading-relaxed">
                      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-foret/60 dark:text-[#B8C7C2] pr-1">
                      <span>{msg.timestamp}</span>
                      {isPending ? (
                        <span className="inline-flex items-center gap-0.5 text-terracotta dark:text-[#F0A07E] font-semibold">
                          <Clock className="w-3 h-3" />
                          <span>{msg.error ? 'Échec synchro' : 'En attente'}</span>
                        </span>
                      ) : (
                        <CheckCheck className="w-3.5 h-3.5 text-sauge dark:text-[#9BB89B]" />
                      )}
                      {isPending && msg.error && onDiscardMessage && (
                        <button
                          type="button"
                          onClick={() => void onDiscardMessage(msg.id)}
                          aria-label="Retirer ce message non envoyé"
                          className="min-h-[48px] px-2 inline-flex items-center gap-1 text-rose-700 dark:text-rose-300 font-bold hover:underline cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Retirer</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 max-w-[88%] animate-in fade-in slide-in-from-bottom-2 duration-200">
                    <div className="w-8 h-8 rounded-xl bg-sauge dark:bg-[#263A37] text-foret dark:text-[#D5E6DC] font-extrabold text-xs flex items-center justify-center shrink-0 mt-1 shadow-xs border border-sable dark:border-[#38524E]">
                      {msg.senderName.split(' ').map((n) => n[0]).slice(0, 2).join('')}
                    </div>
                    <div className="flex flex-col items-start space-y-1 min-w-0">
                      <span className="text-[11px] font-bold text-foret/80 dark:text-[#B8C7C2] pl-1">
                        {msg.senderName}
                      </span>
                      <div className="bg-sable/80 text-foret rounded-2xl rounded-tl-xs border border-sable dark:bg-[#1E2E2C] dark:text-[#EDF2F0] dark:border-[#304744] px-4 py-3 shadow-xs text-xs leading-relaxed">
                        <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                      </div>
                      <span className="text-[10px] text-foret/60 dark:text-[#8FA5A0] pl-1">
                        {msg.timestamp}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* 3. Zone de saisie ou bandeau lecture seule pour chantier terminé */}
      <footer className="pt-2 shrink-0">
        {isArchived ? (
          <div
            role="status"
            className="bg-sable/50 dark:bg-[#172322] rounded-2xl border border-sable dark:border-[#2A3F3C] px-4 py-3 flex items-center gap-3 text-foret/80 dark:text-[#B8C7C2]"
          >
            <div className="w-9 h-9 rounded-xl bg-white/80 dark:bg-[#1E2E2C] border border-sable/80 dark:border-[#304744] flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4 text-foret/70 dark:text-[#9BB89B]" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-foret dark:text-[#EDF2F0]">
                Chantier terminé — Discussion archivée
              </p>
              <p className="text-[11px] text-foret/70 dark:text-[#B8C7C2]">
                Ce fil est en lecture seule. L'historique reste consultable.
              </p>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="bg-white dark:bg-[#172322] rounded-2xl border border-sable/80 dark:border-[#2A3F3C] shadow-soft p-1.5 flex items-center gap-2"
          >
            <input
              type="text"
              value={inputText}
              maxLength={4000}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={
                !isDemo && !isOnline
                  ? 'Hors-ligne : le message sera synchronisé...'
                  : "Écrire un message à l'équipe..."
              }
              className="flex-1 min-h-[48px] px-4 bg-craie dark:bg-[#1E2E2C] rounded-xl text-xs text-foret dark:text-[#EDF2F0] placeholder:text-foret/40 dark:placeholder:text-[#8FA5A0] border border-sable/50 dark:border-[#304744] focus:outline-none focus:ring-2 focus:ring-foret/20 dark:focus:ring-sauge/40"
            />
            <button
              type="submit"
              disabled={!inputText.trim()}
              aria-label="Envoyer le message"
              className="min-w-[48px] min-h-[48px] w-12 h-12 rounded-xl bg-foret hover:bg-foret/90 dark:bg-[#235852] dark:hover:bg-[#2B6962] text-sable dark:text-[#EDF2F0] font-bold flex items-center justify-center shadow-md dark:shadow-none active:scale-95 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              <Send className="w-4 h-4 text-sable dark:text-[#EDF2F0]" />
            </button>
          </form>
        )}
      </footer>
    </div>
  );
}
