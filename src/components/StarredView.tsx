import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import type { Translations } from '../i18n/translations.ts';
import { api } from '../lib/api.ts';
import type { Message } from '../types.ts';

interface StarredViewProps {
  t: Translations;
  onJumpToChat: (chatId: string) => void;
}

export function StarredView({ t, onJumpToChat }: StarredViewProps) {
  const [items, setItems] = useState<Array<Message & { chatName: string }>>([]);

  useEffect(() => {
    void api
      .getStarredMessages()
      .then((res) => setItems(res.messages))
      .catch(() => setItems([]));
  }, []);

  return (
    <div className="h-full overflow-y-auto bg-[#F5F7FA] dark:bg-[#0A0F14] pb-24 md:pb-10">
      <div className="max-w-2xl mx-auto px-4 sm:px-8 py-6 space-y-5">
        <h1 className="text-2xl font-semibold tracking-tight">{t.starred}</h1>
        {items.length === 0 ? (
          <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] py-16 text-center">
            <Star className="h-7 w-7 text-[#94A3B8] mx-auto mb-2" />
            <p className="text-sm text-[#64748B]">{t.noStarred}</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map((msg) => (
              <button
                key={msg.id}
                type="button"
                onClick={() => onJumpToChat(msg.chatId)}
                className="w-full rounded-2xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] p-4 text-start hover:border-[#0B6E8A]/40 cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs text-[#64748B] mb-1">
                  <span className="font-semibold text-[#0B6E8A] dark:text-[#5BD2EE]">{msg.chatName}</span>
                  <span className="tabular-nums">{new Date(msg.createdAt).toLocaleString()}</span>
                </div>
                <p className="text-sm text-[#0F172A] dark:text-[#F1F5F9] line-clamp-3">
                  {msg.text || msg.attachment?.originalName || msg.kind}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
