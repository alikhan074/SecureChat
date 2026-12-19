import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Info,
  Lock,
  Phone,
  Shield,
  ShieldAlert,
  Timer,
  Video,
  X,
} from 'lucide-react';
import { isRtlLang, type Language, type Translations } from '../i18n/translations.ts';
import { checkPeerKeyChanged, acknowledgePeerKey } from '../lib/crypto.ts';
import type { Chat, LocationPayload, Message, MessageKind, User } from '../types.ts';
import { Avatar } from './Avatar.tsx';
import { MessageBubble } from './MessageBubble.tsx';
import { MessageComposer } from './MessageComposer.tsx';

interface ChatViewProps {
  t: Translations;
  language: Language;
  chat: Chat;
  messages: Message[];
  currentUserId: string;
  isBlocked: boolean;
  incognitoKeyboard: boolean;
  typingUserIds: string[];
  onBack: () => void;
  onToggleInfo: () => void;
  onStartCall: (mode: 'audio' | 'video') => void;
  onSendText: (text: string, replyTo?: Message | null) => Promise<void>;
  onSaveEdit: (msg: Message, newText: string) => Promise<void>;
  onSendLocation: (loc: LocationPayload) => Promise<void>;
  onSendAttachment: (
    file: Blob,
    name: string,
    mimeType: string,
    kind: MessageKind,
    durationSec?: number,
    viewOnce?: boolean,
    replyTo?: Message | null
  ) => Promise<void>;
  onStarMessage: (message: Message) => void;
  onDeleteMessage: (message: Message) => void;
  onForwardMessage: (message: Message) => void;
  onConsumeViewOnce: (message: Message) => Promise<void>;
  onTyping: (active: boolean) => void;
}

function formatLastSeen(ts: number, t: Translations): string {
  const diffMin = Math.floor((Date.now() - ts) / 60_000);
  if (diffMin < 1) return t.online;
  if (diffMin < 60) return `${t.lastSeen} ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${t.lastSeen} ${diffHr}h ago`;
  return `${t.lastSeen} ${new Date(ts).toLocaleDateString()}`;
}

export function ChatView({
  t,
  language,
  chat,
  messages,
  currentUserId,
  isBlocked,
  incognitoKeyboard,
  typingUserIds,
  onBack,
  onToggleInfo,
  onStartCall,
  onSendText,
  onSaveEdit,
  onSendLocation,
  onSendAttachment,
  onStarMessage,
  onDeleteMessage,
  onForwardMessage,
  onConsumeViewOnce,
  onTyping,
}: ChatViewProps) {
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [lightbox, setLightbox] = useState<{ msg: Message; url: string } | null>(null);
  const [keyChanged, setKeyChanged] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, chat.id]);

  useEffect(() => {
    if (chat.type === 'direct' && chat.peer?.id) {
      void checkPeerKeyChanged(chat.peer.id, chat.peer.publicKeyJwk).then(setKeyChanged);
    } else {
      setKeyChanged(false);
    }
  }, [chat.id, chat.peer?.id, chat.peer?.publicKeyJwk?.x]);

  const userMap = useMemo(() => {
    const map = new Map<string, User>();
    for (const p of chat.participants) map.set(p.id, p);
    return map;
  }, [chat.participants]);

  const subtitle = useMemo(() => {
    if (typingUserIds.length > 0) {
      if (chat.type === 'group') {
        const names = typingUserIds.map((id) => userMap.get(id)?.displayName).filter(Boolean).join(', ');
        return names ? `${names} ${t.typing}` : t.typing;
      }
      return t.typing;
    }
    if (chat.type === 'group') return `${chat.participants.length} ${t.members.toLowerCase()}`;
    if (chat.peer?.online) return t.online;
    if (chat.peer?.lastSeen) return formatLastSeen(chat.peer.lastSeen, t);
    return t.e2eeNotice;
  }, [chat, typingUserIds, userMap, t]);

  const groupedMessages = useMemo(() => {
    const groups: Array<{ label: string; items: Message[] }> = [];
    for (const msg of messages) {
      const dateStr = new Date(msg.createdAt).toLocaleDateString([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
      const last = groups[groups.length - 1];
      if (!last || last.label !== dateStr) groups.push({ label: dateStr, items: [msg] });
      else last.items.push(msg);
    }
    return groups;
  }, [messages]);

  const closeLightbox = () => {
    if (lightbox?.msg.viewOnce) {
      void onConsumeViewOnce(lightbox.msg);
    }
    setLightbox(null);
  };

  return (
    <div className="flex flex-col h-full bg-[#F5F7FA] dark:bg-[#0A0F14] relative">
      <header className="shrink-0 h-16 flex items-center justify-between gap-3 px-3 sm:px-5 border-b border-[#E2E8F0] dark:border-[#1F2937] bg-white/95 dark:bg-[#10161E]/95 backdrop-blur-md">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="md:hidden min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
          >
            <ArrowLeft className={`h-5 w-5 ${isRtlLang(language) ? 'rotate-180' : ''}`} />
          </button>

          <button type="button" onClick={onToggleInfo} className="flex items-center gap-3 min-w-0 text-start cursor-pointer">
            <Avatar
              src={chat.avatarUrl}
              name={chat.name}
              size="sm"
              isGroup={chat.type === 'group'}
              online={chat.type === 'direct' ? Boolean(chat.peer?.online) : false}
              protectedMedia={chat.preventMediaSave}
            />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold truncate flex items-center gap-1.5">
                <span className="truncate">{chat.name}</span>
                {chat.isLocked && <Lock className="h-3 w-3 text-[#0B6E8A] dark:text-[#5BD2EE] shrink-0" />}
              </h2>
              <p className={`text-xs truncate ${typingUserIds.length > 0 ? 'text-[#0B6E8A] dark:text-[#5BD2EE] font-medium' : 'text-[#64748B]'}`}>
                {subtitle}
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onStartCall('audio')}
            title={chat.type === 'group' ? t.groupCall : t.voiceCall}
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:text-[#0B6E8A] hover:bg-[#0B6E8A]/10 cursor-pointer"
          >
            <Phone className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => onStartCall('video')}
            title={chat.type === 'group' ? t.groupCall : t.videoCall}
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:text-[#0B6E8A] hover:bg-[#0B6E8A]/10 cursor-pointer"
          >
            <Video className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={onToggleInfo}
            title={t.chatInfo}
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#17222D] cursor-pointer"
          >
            <Info className="h-[18px] w-[18px]" />
          </button>
        </div>
      </header>

      {/* Quiet protection notice strip */}
      <div className="shrink-0 flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 px-4 py-1.5 text-[11px] text-[#475569] dark:text-[#94A3B8] bg-[#EBF3F6] dark:bg-[#111A22] border-b border-[#E2E8F0]/70 dark:border-[#1F2937]">
        <span className="inline-flex items-center gap-1.5">
          <ShieldAlert className="h-3.5 w-3.5 text-[#0B6E8A] dark:text-[#5BD2EE]" />
          <span>{t.screenshotsDisabled}</span>
        </span>
        {chat.preventMediaSave && (
          <span className="hidden sm:inline-flex items-center gap-1">
            <span aria-hidden="true">·</span>
            <Shield className="h-3 w-3" />
            <span>{t.saveDisabled}</span>
          </span>
        )}
        {chat.disappearingSeconds > 0 && (
          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
            <span aria-hidden="true">·</span>
            <Timer className="h-3 w-3" />
            <span>{t.disappearingMessages}</span>
          </span>
        )}
      </div>

      {keyChanged && chat.peer && (
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{t.keyChangedWarning}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              if (chat.peer) void acknowledgePeerKey(chat.peer.id, chat.peer.publicKeyJwk);
              setKeyChanged(false);
            }}
            className="text-[11px] font-semibold underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      <div
        className="flex-1 overflow-y-auto py-4"
        onContextMenu={chat.preventMediaSave || chat.disableCopy ? (e) => e.preventDefault() : undefined}
      >
        {groupedMessages.map((group) => (
          <div key={group.label}>
            <div className="flex justify-center my-3">
              <span className="text-[11px] font-medium text-[#64748B] bg-white/90 dark:bg-[#10161E] px-3 py-1 rounded-full border border-[#E2E8F0] dark:border-[#1F2937]">
                {group.label}
              </span>
            </div>
            {group.items.map((msg) => (
              <MessageBubble
                key={msg.id}
                t={t}
                message={msg}
                currentUserId={currentUserId}
                isMine={msg.senderId === currentUserId}
                showSenderName={chat.type === 'group' && msg.senderId !== currentUserId}
                sender={userMap.get(msg.senderId)}
                preventMediaSave={chat.preventMediaSave}
                disableCopy={chat.disableCopy}
                onReply={(m) => {
                  setEditingMsg(null);
                  setReplyTo(m);
                }}
                onEdit={(m) => {
                  setReplyTo(null);
                  setEditingMsg(m);
                }}
                onStar={onStarMessage}
                onForward={onForwardMessage}
                onDelete={onDeleteMessage}
                onOpenMedia={(m, url) => setLightbox({ msg: m, url })}
              />
            ))}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {isBlocked && (
        <div className="px-4 py-2 text-center text-xs bg-red-50 dark:bg-red-950/35 text-[#DC2626] dark:text-red-400 border-t border-red-200 dark:border-red-900">
          {t.blockedBanner}
        </div>
      )}

      <MessageComposer
        t={t}
        replyTo={replyTo}
        editingMsg={editingMsg}
        incognitoKeyboard={incognitoKeyboard}
        disabled={isBlocked}
        onCancelReply={() => setReplyTo(null)}
        onCancelEdit={() => setEditingMsg(null)}
        onSendText={async (txt) => {
          const r = replyTo;
          setReplyTo(null);
          await onSendText(txt, r);
        }}
        onSaveEdit={async (msg, newTxt) => {
          setEditingMsg(null);
          await onSaveEdit(msg, newTxt);
        }}
        onSendLocation={onSendLocation}
        onSendAttachment={async (file, name, mime, kind, dur, vo) => {
          const r = replyTo;
          setReplyTo(null);
          await onSendAttachment(file, name, mime, kind, dur, vo, r);
        }}
        onTyping={onTyping}
      />

      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/94 flex flex-col items-center justify-center p-4"
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="w-full max-w-4xl flex items-center justify-between text-white mb-3">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Lock className="h-3.5 w-3.5 text-[#5BD2EE]" />
              <span>{lightbox.msg.viewOnce ? t.viewOnce : t.screenshotsDisabled}</span>
            </div>
            <button
              type="button"
              onClick={closeLightbox}
              className="h-10 w-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          {lightbox.msg.kind === 'video' ? (
            <video src={lightbox.url} controls autoPlay playsInline className="max-h-[82vh] max-w-full rounded-xl protected-media" />
          ) : lightbox.msg.kind === 'voice' ? (
            <audio src={lightbox.url} controls autoPlay className="w-full max-w-md" />
          ) : (
            <img
              src={lightbox.url}
              alt="Protected media"
              referrerPolicy="no-referrer"
              draggable={false}
              className="max-h-[82vh] max-w-full rounded-xl object-contain protected-media"
            />
          )}
        </div>
      )}
    </div>
  );
}
