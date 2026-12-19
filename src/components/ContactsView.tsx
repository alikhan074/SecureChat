import { useMemo, useState } from 'react';
import { MessageSquare, Phone, Search, Video } from 'lucide-react';
import { formatPhoneDisplay, getCountryByIso } from '../data/countries.ts';
import type { Translations } from '../i18n/translations.ts';
import type { User } from '../types.ts';
import { Avatar } from './Avatar.tsx';

interface ContactsViewProps {
  t: Translations;
  contacts: User[];
  onMessage: (user: User) => void;
  onCall: (user: User, mode: 'audio' | 'video') => void;
}

export function ContactsView({ t, contacts, onMessage, onCall }: ContactsViewProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.displayName.toLowerCase().includes(q) ||
        (c.username?.toLowerCase().includes(q) ?? false) ||
        (c.phone !== 'Hidden' && c.phone.toLowerCase().includes(q)) ||
        c.countryIso.toLowerCase().includes(q)
    );
  }, [contacts, query]);

  return (
    <div className="h-full overflow-y-auto bg-[#F5F7FA] dark:bg-[#0A0F14] pb-24 md:pb-10">
      <div className="max-w-2xl mx-auto px-4 sm:px-8 py-6 space-y-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.contacts}</h1>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">{t.globalCountriesCount}</p>
        </div>

        <div className="relative">
          <Search className="h-4 w-4 text-[#64748B] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
          <input
            type="text"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full min-h-[44px] rounded-xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] ps-10 pe-4 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E8A]/30"
          />
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] divide-y divide-[#F1F5F9] dark:divide-[#1F2937]">
          {filtered.map((contact) => {
            const country = getCountryByIso(contact.countryIso);
            const subtitle = contact.username
              ? `@${contact.username}`
              : contact.phone === 'Hidden'
                ? 'Phone hidden'
                : formatPhoneDisplay(contact.phone);
            return (
              <div key={contact.id} className="flex items-center gap-3.5 px-4 py-3.5">
                <Avatar src={contact.avatarUrl} name={contact.displayName} size="md" online={contact.online} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-semibold truncate">{contact.displayName}</p>
                    <span className="text-xs" aria-hidden="true">{country.flag}</span>
                  </div>
                  <p className="text-xs font-mono-nums text-[#64748B] dark:text-[#94A3B8]" dir="ltr">
                    {subtitle}
                  </p>
                  {contact.about && (
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8] truncate mt-0.5">{contact.about}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onMessage(contact)}
                    title={t.startChat}
                    className="h-9 w-9 rounded-xl flex items-center justify-center text-[#0B6E8A] dark:text-[#5BD2EE] hover:bg-[#0B6E8A]/10 cursor-pointer"
                  >
                    <MessageSquare className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onCall(contact, 'audio')}
                    title={t.voiceCall}
                    className="h-9 w-9 rounded-xl flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#17222D] cursor-pointer"
                  >
                    <Phone className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onCall(contact, 'video')}
                    title={t.videoCall}
                    className="h-9 w-9 rounded-xl flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#17222D] cursor-pointer"
                  >
                    <Video className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <p className="py-12 text-center text-sm text-[#64748B] dark:text-[#94A3B8]">{t.noContactsFound}</p>
          )}
        </div>
      </div>
    </div>
  );
}
