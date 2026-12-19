import { useMemo, useState } from 'react';
import { Check, Link2, Search, Users, X } from 'lucide-react';
import { formatPhoneDisplay } from '../data/countries.ts';
import type { Translations } from '../i18n/translations.ts';
import type { User } from '../types.ts';
import { Avatar } from './Avatar.tsx';

interface NewChatModalProps {
  t: Translations;
  contacts: User[];
  onClose: () => void;
  onStartDirect: (peerId: string) => Promise<void>;
  onCreateGroup: (payload: { name: string; description: string; memberIds: string[] }) => Promise<void>;
  onJoinInvite: (code: string) => Promise<void>;
}

export function NewChatModal({
  t,
  contacts,
  onClose,
  onStartDirect,
  onCreateGroup,
  onJoinInvite,
}: NewChatModalProps) {
  const [mode, setMode] = useState<'direct' | 'group' | 'invite'>('direct');
  const [query, setQuery] = useState('');
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.displayName.toLowerCase().includes(q) ||
        (c.username?.toLowerCase().includes(q) ?? false) ||
        (c.phone !== 'Hidden' && c.phone.toLowerCase().includes(q))
    );
  }, [contacts, query]);

  const handleGroupSubmit = async () => {
    setError(null);
    if (groupName.trim().length < 2) {
      setError('Enter a group name (2+ characters).');
      return;
    }
    if (selectedIds.length === 0) {
      setError('Select at least one member.');
      return;
    }
    setBusy(true);
    try {
      await onCreateGroup({ name: groupName.trim(), description: groupDesc.trim(), memberIds: selectedIds });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create group.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async () => {
    setError(null);
    if (inviteCode.trim().length < 4) {
      setError('Enter a valid invite code.');
      return;
    }
    setBusy(true);
    try {
      await onJoinInvite(inviteCode.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid invite code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#1F2937]">
          <h3 className="text-base font-semibold">
            {mode === 'direct' ? t.newChat : mode === 'group' ? t.newGroup : t.joinByInvite}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#F1F5F9] dark:hover:bg-[#17222D] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 pt-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F1F5F9] dark:bg-[#0A0F14]">
            {(['direct', 'group', 'invite'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setError(null);
                }}
                className={`flex-1 min-h-[34px] rounded-lg text-xs font-medium cursor-pointer flex items-center justify-center gap-1 ${
                  mode === m ? 'bg-white dark:bg-[#17222D] shadow-sm' : 'text-[#64748B]'
                }`}
              >
                {m === 'group' && <Users className="h-3.5 w-3.5" />}
                {m === 'invite' && <Link2 className="h-3.5 w-3.5" />}
                <span>{m === 'direct' ? t.newChat : m === 'group' ? t.groups : 'Invite'}</span>
              </button>
            ))}
          </div>
        </div>

        {mode === 'invite' ? (
          <div className="p-5 space-y-4">
            <input
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder={t.inviteCode}
              dir="ltr"
              className="w-full min-h-[44px] rounded-xl border border-[#E2E8F0] dark:border-[#1F2937] bg-[#F5F7FA] dark:bg-[#161F29] px-3.5 text-sm font-mono-nums focus:outline-none focus:ring-2 focus:ring-[#0B6E8A]/30"
            />
            {error && <p className="text-xs text-[#DC2626] dark:text-red-400">{error}</p>}
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleJoin()}
              className="w-full min-h-[44px] rounded-xl bg-[#0B6E8A] hover:bg-[#095A71] text-white text-sm font-semibold cursor-pointer"
            >
              {t.joinGroup}
            </button>
          </div>
        ) : (
          <>
            <div className="px-5 pt-3 space-y-2.5">
              {mode === 'group' && (
                <div className="space-y-2">
                  <input
                    type="text"
                    maxLength={60}
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder={t.groupName}
                    className="w-full min-h-[42px] rounded-xl border border-[#E2E8F0] dark:border-[#1F2937] bg-[#F5F7FA] dark:bg-[#161F29] px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E8A]/30"
                  />
                  <input
                    type="text"
                    maxLength={180}
                    value={groupDesc}
                    onChange={(e) => setGroupDesc(e.target.value)}
                    placeholder={t.groupDescription}
                    className="w-full min-h-[40px] rounded-xl border border-[#E2E8F0] dark:border-[#1F2937] bg-[#F5F7FA] dark:bg-[#161F29] px-3.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#0B6E8A]/30"
                  />
                </div>
              )}

              <div className="relative">
                <Search className="h-4 w-4 text-[#64748B] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-full min-h-[40px] rounded-xl bg-[#F1F5F9] dark:bg-[#161F29] ps-9 pe-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E8A]/30"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
              {filtered.map((contact) => {
                const checked = selectedIds.includes(contact.id);
                return (
                  <button
                    key={contact.id}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (mode === 'direct') {
                        setBusy(true);
                        void onStartDirect(contact.id).finally(() => {
                          setBusy(false);
                          onClose();
                        });
                      } else {
                        setSelectedIds((prev) =>
                          prev.includes(contact.id) ? prev.filter((x) => x !== contact.id) : [...prev, contact.id]
                        );
                      }
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F5F7FA] dark:hover:bg-[#161F29] text-start cursor-pointer"
                  >
                    <Avatar src={contact.avatarUrl} name={contact.displayName} size="sm" online={contact.online} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{contact.displayName}</p>
                      <p className="text-xs font-mono-nums text-[#64748B] truncate" dir="ltr">
                        {contact.username ? `@${contact.username}` : contact.phone === 'Hidden' ? 'Phone hidden' : formatPhoneDisplay(contact.phone)}
                      </p>
                    </div>
                    {mode === 'group' && (
                      <span
                        className={`h-5 w-5 rounded-md border flex items-center justify-center shrink-0 ${
                          checked ? 'bg-[#0B6E8A] border-[#0B6E8A] text-white' : 'border-[#CBD5E1] dark:border-[#334155]'
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {error && <p className="px-5 pb-2 text-xs text-[#DC2626] dark:text-red-400">{error}</p>}

            {mode === 'group' && (
              <div className="px-5 py-3.5 border-t border-[#E2E8F0] dark:border-[#1F2937]">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGroupSubmit()}
                  className="w-full min-h-[44px] rounded-xl bg-[#0B6E8A] hover:bg-[#095A71] text-white text-sm font-semibold cursor-pointer"
                >
                  {t.createGroup} ({selectedIds.length})
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
