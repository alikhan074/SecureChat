import { useEffect, useState } from 'react';
import {
  Ban,
  Copy,
  FileText,
  Flag,
  Link2,
  Lock,
  RefreshCw,
  Shield,
  Timer,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { formatPhoneDisplay } from '../data/countries.ts';
import type { Translations } from '../i18n/translations.ts';
import { api } from '../lib/api.ts';
import { computeSafetyNumber } from '../lib/crypto.ts';
import type { Chat, User } from '../types.ts';
import { Avatar } from './Avatar.tsx';
import { SafetyQrCode } from './SafetyQrCode.tsx';

interface ChatInfoDrawerProps {
  t: Translations;
  chat: Chat;
  currentUser: User;
  allContacts: User[];
  onClose: () => void;
  onChatUpdated: (chat: Chat) => void;
  onUserUpdated: (user: User) => void;
}

const DISAPPEARING_OPTIONS = [
  { seconds: 0, label: 'Off' },
  { seconds: 3600, label: '1h' },
  { seconds: 86400, label: '24h' },
  { seconds: 604800, label: '7d' },
  { seconds: 2592000, label: '30d' },
];

export function ChatInfoDrawer({
  t,
  chat,
  currentUser,
  allContacts,
  onClose,
  onChatUpdated,
  onUserUpdated,
}: ChatInfoDrawerProps) {
  const [safetyNumber, setSafetyNumber] = useState('...');
  const [mediaItems, setMediaItems] = useState<
    Array<{
      messageId: string;
      kind: string;
      attachment: { id: string; mimeType: string; originalName: string; size: number; encryptedBlob?: boolean };
    }>
  >([]);
  const [saving, setSaving] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const peerId = chat.peer?.id ?? chat.id;
    void computeSafetyNumber(currentUser.id, peerId, currentUser.publicKeyJwk, chat.peer?.publicKeyJwk).then(
      setSafetyNumber
    );
    void api
      .getChatMedia(chat.id)
      .then((res) => setMediaItems(res.items))
      .catch(() => setMediaItems([]));
  }, [chat.id, chat.peer?.id, chat.peer?.publicKeyJwk, currentUser.id, currentUser.publicKeyJwk]);

  const isAdmin = chat.admins.includes(currentUser.id);
  const isPeerBlocked = Boolean(chat.peer && currentUser.blockedUserIds?.includes(chat.peer.id));

  const patchSetting = async (patch: Parameters<typeof api.updateChatSettings>[1]) => {
    setSaving(true);
    try {
      const res = await api.updateChatSettings(chat.id, patch);
      onChatUpdated(res.chat);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBlock = async () => {
    if (!chat.peer) return;
    setSaving(true);
    try {
      const res = await api.blockUser(chat.peer.id, !isPeerBlocked);
      onUserUpdated({ ...currentUser, blockedUserIds: res.blockedUserIds });
      setNotice(!isPeerBlocked ? 'User blocked.' : 'User unblocked.');
    } finally {
      setSaving(false);
    }
  };

  const handleReport = async () => {
    if (!chat.peer) return;
    setSaving(true);
    try {
      await api.reportUser(chat.peer.id, 'Reported from chat details', chat.id);
      setNotice('Report submitted.');
    } finally {
      setSaving(false);
    }
  };

  const availableToAdd = allContacts.filter((c) => !chat.members.includes(c.id));

  return (
    <aside className="h-full w-full md:w-[330px] xl:w-[350px] shrink-0 flex flex-col bg-white dark:bg-[#10161E] border-s border-[#E2E8F0] dark:border-[#1F2937] overflow-y-auto">
      <div className="h-16 px-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#1F2937] shrink-0">
        <h3 className="text-sm font-semibold">{t.chatInfo}</h3>
        <button
          type="button"
          onClick={onClose}
          className="h-9 w-9 rounded-xl flex items-center justify-center text-[#64748B] hover:bg-[#F1F5F9] dark:hover:bg-[#17222D] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="px-6 py-5 flex flex-col items-center text-center border-b border-[#E2E8F0] dark:border-[#1F2937]">
        <Avatar src={chat.avatarUrl} name={chat.name} size="xl" isGroup={chat.type === 'group'} protectedMedia={chat.preventMediaSave} />
        <h4 className="mt-3 text-base font-semibold">{chat.name}</h4>
        {chat.type === 'direct' && chat.peer && (
          <>
            <p className="mt-0.5 text-xs font-mono-nums text-[#64748B]" dir="ltr">
              {chat.peer.username ? `@${chat.peer.username}` : chat.peer.phone === 'Hidden' ? 'Phone hidden' : formatPhoneDisplay(chat.peer.phone)}
            </p>
            {chat.peer.about && (
              <p className="mt-2 text-xs text-[#475569] dark:text-[#CBD5E1] max-w-[240px]">{chat.peer.about}</p>
            )}
          </>
        )}
        {chat.type === 'group' && (
          <p className="mt-1.5 text-xs text-[#64748B] max-w-[240px]">
            {chat.description || `${chat.participants.length} ${t.members.toLowerCase()}`}
          </p>
        )}
      </div>

      <div className="p-4 space-y-5">
        {notice && <p className="text-xs text-[#0B6E8A] dark:text-[#5BD2EE] text-center">{notice}</p>}

        {/* Toggle rows */}
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Shield className="h-4 w-4 text-[#0B6E8A] dark:text-[#5BD2EE] mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold">{t.mediaProtection}</p>
                <p className="text-[11px] text-[#64748B] mt-0.5">{t.mediaProtectionDesc}</p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={chat.preventMediaSave}
              disabled={saving}
              onClick={() => void patchSetting({ preventMediaSave: !chat.preventMediaSave })}
              className={`relative h-6 w-11 rounded-full transition-colors shrink-0 cursor-pointer ${
                chat.preventMediaSave ? 'bg-[#0B6E8A]' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span className={`absolute top-0.5 start-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${chat.preventMediaSave ? 'translate-x-5 rtl:-translate-x-5' : ''}`} />
            </button>
          </div>

          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Copy className="h-4 w-4 text-[#0B6E8A] dark:text-[#5BD2EE] mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold">{t.disableCopy}</p>
                <p className="text-[11px] text-[#64748B] mt-0.5">{t.disableCopyDesc}</p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={chat.disableCopy}
              disabled={saving}
              onClick={() => void patchSetting({ disableCopy: !chat.disableCopy })}
              className={`relative h-6 w-11 rounded-full transition-colors shrink-0 cursor-pointer ${
                chat.disableCopy ? 'bg-[#0B6E8A]' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span className={`absolute top-0.5 start-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${chat.disableCopy ? 'translate-x-5 rtl:-translate-x-5' : ''}`} />
            </button>
          </div>

          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Lock className="h-4 w-4 text-[#0B6E8A] dark:text-[#5BD2EE] mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold">{t.lockThisChat}</p>
                <p className="text-[11px] text-[#64748B] mt-0.5">{t.lockThisChatDesc}</p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={chat.isLocked}
              disabled={saving}
              onClick={() => void patchSetting({ isLocked: !chat.isLocked })}
              className={`relative h-6 w-11 rounded-full transition-colors shrink-0 cursor-pointer ${
                chat.isLocked ? 'bg-[#0B6E8A]' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span className={`absolute top-0.5 start-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${chat.isLocked ? 'translate-x-5 rtl:-translate-x-5' : ''}`} />
            </button>
          </div>
        </div>

        {/* Disappearing messages */}
        <div className="space-y-2 pt-4 border-t border-[#E2E8F0] dark:border-[#1F2937]">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Timer className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <span>{t.disappearingMessages}</span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {DISAPPEARING_OPTIONS.map((opt) => (
              <button
                key={opt.seconds}
                type="button"
                disabled={saving}
                onClick={() => void patchSetting({ disappearingSeconds: opt.seconds })}
                className={`min-h-[34px] rounded-lg text-[11px] font-medium cursor-pointer ${
                  chat.disappearingSeconds === opt.seconds
                    ? 'bg-[#0B6E8A] text-white'
                    : 'bg-[#F1F5F9] dark:bg-[#161F29] text-[#475569] dark:text-[#CBD5E1]'
                }`}
              >
                {opt.seconds === 0 ? t.disappearingOff : opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Safety number & QR Code */}
        <div className="space-y-2.5 pt-4 border-t border-[#E2E8F0] dark:border-[#1F2937] flex flex-col items-center text-center">
          <p className="text-xs font-semibold flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-[#0B6E8A] dark:text-[#5BD2EE]" />
            <span>{t.safetyNumber}</span>
          </p>
          <SafetyQrCode value={safetyNumber} size={136} />
          <p className="font-mono-nums text-[11px] tracking-wider text-[#0F172A] dark:text-[#E2E8F0]" dir="ltr">
            {safetyNumber}
          </p>
          <p className="text-[11px] text-[#64748B] leading-relaxed">{t.verifySafetyDesc}</p>
        </div>

        {/* Group Invite Code + Admin controls */}
        {chat.type === 'group' && (
          <div className="space-y-3 pt-4 border-t border-[#E2E8F0] dark:border-[#1F2937]">
            {isAdmin && (
              <div className="rounded-xl bg-[#F5F7FA] dark:bg-[#0D131A] p-3 border border-[#E2E8F0] dark:border-[#1F2937] space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="flex items-center gap-1.5">
                    <Link2 className="h-3.5 w-3.5 text-[#0B6E8A] dark:text-[#5BD2EE]" />
                    <span>{t.inviteLink}</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await api.manageInvite(chat.id, false);
                        onChatUpdated(res.chat);
                      }}
                      title={t.regenerateInvite}
                      className="p-1 text-[#64748B] hover:text-[#0B6E8A] cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await api.manageInvite(chat.id, true);
                        onChatUpdated(res.chat);
                      }}
                      title={t.revokeInvite}
                      className="p-1 text-[#64748B] hover:text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="font-mono-nums text-xs text-[#0B6E8A] dark:text-[#5BD2EE] select-all" dir="ltr">
                  {chat.inviteCode || 'Revoked'}
                </p>
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">
                {t.members} ({chat.participants.length})
              </span>
              {isAdmin && availableToAdd.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAddMember((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B6E8A] dark:text-[#5BD2EE] cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>{t.addMember}</span>
                </button>
              )}
            </div>

            {showAddMember && (
              <div className="rounded-xl bg-[#F5F7FA] dark:bg-[#0D131A] p-2 space-y-1 border border-[#E2E8F0] dark:border-[#1F2937]">
                {availableToAdd.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={async () => {
                      const res = await api.addGroupMember(chat.id, c.id);
                      onChatUpdated(res.chat);
                      setShowAddMember(false);
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs hover:bg-white dark:hover:bg-[#161F29] cursor-pointer"
                  >
                    <Avatar src={c.avatarUrl} name={c.displayName} size="xs" />
                    <span className="truncate flex-1 text-start">{c.displayName}</span>
                    <span>+</span>
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-2">
              {chat.participants.map((m) => {
                const mIsAdmin = chat.admins.includes(m.id);
                return (
                  <div key={m.id} className="flex items-center gap-2.5">
                    <Avatar src={m.avatarUrl} name={m.displayName} size="sm" online={m.online} />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium truncate">
                        {m.id === currentUser.id ? `${m.displayName} (You)` : m.displayName}
                      </p>
                      <p className="text-[10px] text-[#64748B] truncate">
                        {mIsAdmin ? t.admin : m.username ? `@${m.username}` : ''}
                      </p>
                    </div>
                    {isAdmin && m.id !== currentUser.id && (
                      <div className="flex items-center gap-1 text-[10px]">
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await api.updateMemberRole(chat.id, m.id, mIsAdmin ? 'member' : 'admin');
                            onChatUpdated(res.chat);
                          }}
                          className="text-[#0B6E8A] dark:text-[#5BD2EE] hover:underline cursor-pointer"
                        >
                          {mIsAdmin ? 'Demote' : t.makeAdmin}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await api.removeGroupMember(chat.id, m.id);
                            onChatUpdated(res.chat);
                          }}
                          className="text-[#DC2626] dark:text-red-400 hover:underline cursor-pointer ms-1"
                        >
                          {t.removeMember}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Shared media */}
        <div className="space-y-2 pt-4 border-t border-[#E2E8F0] dark:border-[#1F2937]">
          <p className="text-xs font-semibold">{t.sharedMedia}</p>
          {mediaItems.length === 0 ? (
            <p className="text-[11px] text-[#64748B]">{t.noSharedMedia}</p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {mediaItems.slice(0, 9).map((item) => (
                <div
                  key={item.messageId}
                  className="aspect-square rounded-lg bg-[#F1F5F9] dark:bg-[#161F29] flex flex-col items-center justify-center p-1.5 text-center"
                >
                  <FileText className="h-5 w-5 text-[#0B6E8A] dark:text-[#5BD2EE]" />
                  <span className="mt-1 text-[9px] truncate w-full">{item.attachment.originalName}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Block & report */}
        {chat.type === 'direct' && chat.peer && (
          <div className="pt-4 border-t border-[#E2E8F0] dark:border-[#1F2937] space-y-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleToggleBlock()}
              className="w-full min-h-[38px] rounded-xl flex items-center justify-center gap-2 text-xs font-semibold text-[#DC2626] dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
            >
              <Ban className="h-4 w-4" />
              <span>{isPeerBlocked ? t.unblockUser : t.blockUser}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleReport()}
              className="w-full min-h-[38px] rounded-xl flex items-center justify-center gap-2 text-xs font-medium text-[#64748B] hover:bg-[#F1F5F9] dark:hover:bg-[#161F29] cursor-pointer"
            >
              <Flag className="h-4 w-4" />
              <span>{t.reportUser}</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
