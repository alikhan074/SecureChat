import { X } from 'lucide-react';
import type { Translations } from '../i18n/translations.ts';
import type { Chat, Message } from '../types.ts';
import { Avatar } from './Avatar.tsx';

interface ForwardModalProps {
  t: Translations;
  message: Message;
  chats: Chat[];
  onClose: () => void;
  onSelectTarget: (targetChatId: string) => void;
}

export function ForwardModal({ t, message, chats, onClose, onSelectTarget }: ForwardModalProps) {
  const allowedChats = chats.filter((c) => !c.preventMediaSave && c.id !== message.chatId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-sm rounded-2xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] shadow-2xl overflow-hidden">
        <div className="px-4 py-3.5 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#1F2937]">
          <h3 className="text-sm font-semibold">{t.forward}</h3>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#F1F5F9] dark:hover:bg-[#17222D] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto p-2 space-y-0.5">
          {allowedChats.map((chat) => (
            <button
              key={chat.id}
              type="button"
              onClick={() => onSelectTarget(chat.id)}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F5F7FA] dark:hover:bg-[#161F29] text-start cursor-pointer"
            >
              <Avatar src={chat.avatarUrl} name={chat.name} size="sm" isGroup={chat.type === 'group'} />
              <span className="text-sm font-medium truncate">{chat.name}</span>
            </button>
          ))}
          {allowedChats.length === 0 && (
            <p className="py-8 px-4 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
              {t.saveDisabled}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
