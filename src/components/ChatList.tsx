import { useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  FileText,
  Flame,
  Image as ImageIcon,
  Lock,
  MapPin,
  Mic,
  Search,
  Shield,
  SquarePen,
  Timer,
  Video,
} from 'lucide-react';
import type { Translations } from '../i18n/translations.ts';
import type { Chat, Message } from '../types.ts';
import { Avatar } from './Avatar.tsx';

interface ChatListProps {
  t: Translations;
  chats: Chat[];
  currentUserId: string;
  selectedChatId: string | null;
  typingMap: Record<string, string[]>;
  lockedUnlocked: boolean;
  onRequestUnlockLocked: () => void;
  onSelectChat: (chatId: string) => void;
  onOpenNewChat: () => void;
}

function formatTime(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  if (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  ) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  const diffDays = Math.floor((now.getTime() - date.getTime()) / 86_400_000);
  if (diffDays < 7) return date.toLocaleDateString([], { weekday: 'short' });
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function messagePreviewText(msg: Message | null, t: Translations): string {
  if (!msg) return '';
  if (msg.deletedForAll) return t.deletedMessage;
  if (msg.viewOnce) return t.viewOnce;
  if (msg.kind === 'location') return msg.location?.label || t.location;
  if (msg.kind === 'image') return msg.text || t.photo;
  if (msg.kind === 'video') return msg.text || t.video;
  if (msg.kind === 'voice') return t.voiceNote;
  if (msg.kind === 'document') return msg.attachment?.originalName || t.document;
  if (msg.encrypted && !msg.text) return 'Encrypted message';
  return msg.text;
}

export function ChatList({
  t,
  chats,
  currentUserId,
  selectedChatId,
  typingMap,
  lockedUnlocked,
  onRequestUnlockLocked,
  onSelectChat,
  onOpenNewChat,
}: ChatListProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread' | 'groups' | 'locked'>('all');

  const lockedCount = useMemo(() => chats.filter((c) => c.isLocked).length, [chats]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return chats.filter((chat) => {
      if (filter === 'locked') {
        if (!chat.isLocked) return false;
      } else {
        if (chat.isLocked && !lockedUnlocked) return false;
        if (filter === 'unread' && chat.unreadCount === 0) return false;
        if (filter === 'groups' && chat.type !== 'group') return false;
      }
      if (!q) return true;
      return (
        chat.name.toLowerCase().includes(q) ||
        (chat.peer?.username?.toLowerCase().includes(q) ?? false) ||
        (chat.peer?.phone !== 'Hidden' && (chat.peer?.phone.toLowerCase().includes(q) ?? false)) ||
        (chat.lastMessage?.text.toLowerCase().includes(q) ?? false)
      );
    });
  }, [chats, filter, lockedUnlocked, query]);

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#10161E] border-e border-[#E2E8F0] dark:border-[#1F2937]">
      <div className="px-4 pt-4 pb-3 space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-semibold tracking-tight">{t.chats}</h1>
          <button
            type="button"
            onClick={onOpenNewChat}
            title={t.newChat}
            className="min-h-[38px] px-3 rounded-xl bg-[#0B6E8A]/10 hover:bg-[#0B6E8A]/18 text-[#0B6E8A] dark:bg-[#22A6C9]/15 dark:text-[#5BD2EE] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <SquarePen className="h-4 w-4" />
            <span>{t.newChat}</span>
          </button>
        </div>

        <div className="relative">
          <Search className="h-4 w-4 text-[#64748B] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="text"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full min-h-[40px] rounded-xl bg-[#F1F5F9] dark:bg-[#161F29] ps-9 pe-3 py-2 text-sm placeholder-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#0B6E8A]/30"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F1F5F9] dark:bg-[#0A0F14]">
          {(['all', 'unread', 'groups', 'locked'] as const).map((tabKey) => {
            const active = filter === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                onClick={() => {
                  if (tabKey === 'locked' && !lockedUnlocked) {
                    onRequestUnlockLocked();
                  }
                  setFilter(tabKey);
                }}
                className={`flex-1 min-h-[30px] px-1.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center gap-1 ${
                  active
                    ? 'bg-white dark:bg-[#17222D] text-[#0F172A] dark:text-[#F1F5F9] shadow-sm'
                    : 'text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                {tabKey === 'locked' && <Lock className="h-3 w-3" />}
                <span>{t[tabKey]}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-20 md:pb-3">
        {filter === 'locked' && !lockedUnlocked ? (
          <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
            <Lock className="h-8 w-8 text-[#0B6E8A] dark:text-[#5BD2EE] mb-3" />
            <p className="text-sm font-medium">{t.chatLockPin}</p>
            <p className="text-xs text-[#64748B] mt-1">{lockedCount} {t.locked.toLowerCase()}</p>
            <button
              type="button"
              onClick={onRequestUnlockLocked}
              className="mt-4 min-h-[38px] px-4 rounded-xl bg-[#0B6E8A] text-white text-xs font-semibold cursor-pointer"
            >
              Unlock
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
            <p className="text-sm font-medium text-[#475569] dark:text-[#CBD5E1]">{t.noChats}</p>
            <button
              type="button"
              onClick={onOpenNewChat}
              className="mt-3 text-xs font-semibold text-[#0B6E8A] dark:text-[#5BD2EE] hover:underline cursor-pointer"
            >
              {t.startChat}
            </button>
          </div>
        ) : (
          <div className="space-y-0.5">
            {filtered.map((chat) => {
              const selected = chat.id === selectedChatId;
              const isTyping = (typingMap[chat.id]?.length ?? 0) > 0;
              const last = chat.lastMessage;
              const mine = last?.senderId === currentUserId && last.kind !== 'system';

              return (
                <button
                  key={chat.id}
                  type="button"
                  onClick={() => onSelectChat(chat.id)}
                  className={`w-full min-h-[68px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-start transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#0B6E8A]/10 dark:bg-[#22A6C9]/15'
                      : 'hover:bg-[#F5F7FA] dark:hover:bg-[#161F29]'
                  }`}
                >
                  <Avatar
                    src={chat.avatarUrl}
                    name={chat.name}
                    size="md"
                    isGroup={chat.type === 'group'}
                    online={chat.type === 'direct' ? Boolean(chat.peer?.online) : false}
                    protectedMedia={chat.preventMediaSave}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold truncate">{chat.name}</span>
                      <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums shrink-0">
                        {last ? formatTime(last.createdAt) : ''}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 min-w-0 text-xs text-[#64748B] dark:text-[#94A3B8]">
                        {isTyping ? (
                          <span className="font-medium text-[#0B6E8A] dark:text-[#5BD2EE] truncate">{t.typing}</span>
                        ) : (
                          <>
                            {mine && last && (
                              last.status === 'read' ? (
                                <CheckCheck className="h-3.5 w-3.5 text-[#0B6E8A] dark:text-[#5BD2EE] shrink-0" />
                              ) : last.status === 'delivered' ? (
                                <CheckCheck className="h-3.5 w-3.5 text-[#94A3B8] shrink-0" />
                              ) : (
                                <Check className="h-3.5 w-3.5 text-[#94A3B8] shrink-0" />
                              )
                            )}
                            {last?.viewOnce && <Flame className="h-3.5 w-3.5 text-amber-500 shrink-0" />}
                            {!last?.viewOnce && last?.kind === 'location' && <MapPin className="h-3.5 w-3.5 shrink-0" />}
                            {!last?.viewOnce && last?.kind === 'image' && <ImageIcon className="h-3.5 w-3.5 shrink-0" />}
                            {!last?.viewOnce && last?.kind === 'video' && <Video className="h-3.5 w-3.5 shrink-0" />}
                            {!last?.viewOnce && last?.kind === 'voice' && <Mic className="h-3.5 w-3.5 shrink-0" />}
                            {!last?.viewOnce && last?.kind === 'document' && <FileText className="h-3.5 w-3.5 shrink-0" />}
                            <span className="truncate">{messagePreviewText(last, t)}</span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {chat.isLocked && <Lock className="h-3 w-3 text-[#0B6E8A] dark:text-[#5BD2EE]" />}
                        {chat.preventMediaSave && <Shield className="h-3.5 w-3.5 text-[#64748B]/70" />}
                        {chat.disappearingSeconds > 0 && <Timer className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />}
                        {chat.unreadCount > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#0B6E8A] text-white text-[11px] font-semibold flex items-center justify-center tabular-nums">
                            {chat.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
