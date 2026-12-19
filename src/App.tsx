import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Globe2,
  Lock,
  MessageSquare,
  Moon,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Star,
  Sun,
  Users,
} from 'lucide-react';
import { AppLockScreen } from './components/AppLockScreen.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { Avatar } from './components/Avatar.tsx';
import { CallModal } from './components/CallModal.tsx';
import { ChatInfoDrawer } from './components/ChatInfoDrawer.tsx';
import { ChatList } from './components/ChatList.tsx';
import { ChatView } from './components/ChatView.tsx';
import { ContactsView } from './components/ContactsView.tsx';
import { ForwardModal } from './components/ForwardModal.tsx';
import { NewChatModal } from './components/NewChatModal.tsx';
import { SecureChatLogo } from './components/SecureChatLogo.tsx';
import { SecurityShield } from './components/SecurityShield.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { StarredView } from './components/StarredView.tsx';
import { isRtlLang, TRANSLATIONS, type Language } from './i18n/translations.ts';
import { api, setAuthToken } from './lib/api.ts';
import {
  decryptDirectMessage,
  encryptDirectMessage,
  encryptMediaBlob,
  ensureIdentityKeys,
  stripImageMetadata,
  wipeLocalKeys,
} from './lib/crypto.ts';
import { playMessageChime } from './lib/sound.ts';
import { realtime } from './lib/ws.ts';
import type {
  CallSession,
  Chat,
  LocationPayload,
  Message,
  MessageKind,
  PrivacyControls,
  User,
  UserSettings,
} from './types.ts';

type NavTab = 'chats' | 'contacts' | 'starred' | 'settings';

const DEFAULT_PRIVACY: PrivacyControls = {
  readReceipts: true,
  showOnline: 'everyone',
  showLastSeen: 'everyone',
  showTyping: true,
  showPhoto: 'everyone',
  showAbout: 'everyone',
  whoCanAddToGroups: 'everyone',
  hidePhoneNumber: false,
  globalDisappearingSeconds: 0,
  incognitoKeyboard: true,
  stripImageMetadata: true,
  hideNotificationPreview: false,
  relayCallsViaTurn: false,
  autoLockMinutes: -1,
};

const DEFAULT_SETTINGS: UserSettings = {
  theme: 'light',
  language: 'en',
  strictBlurShield: false,
  watermarkEnabled: true,
  biometricLockEnabled: false,
  privacy: DEFAULT_PRIVACY,
};

const LANG_CYCLE: Language[] = ['en', 'ur', 'ar', 'zh'];

function normalizeSettings(input?: Partial<UserSettings>): UserSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...input,
    privacy: {
      ...DEFAULT_PRIVACY,
      ...(input?.privacy ?? {}),
    },
  };
}

function resolveIsDark(pref: UserSettings['theme']): boolean {
  if (pref === 'dark') return true;
  if (pref === 'light') return false;
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [locked, setLocked] = useState(false);
  const [lockedChatsUnlocked, setLockedChatsUnlocked] = useState(false);
  const [chatLockPromptOpen, setChatLockPromptOpen] = useState(false);

  const [tab, setTab] = useState<NavTab>('chats');
  const [chats, setChats] = useState<Chat[]>([]);
  const [contacts, setContacts] = useState<User[]>([]);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [messagesByChat, setMessagesByChat] = useState<Record<string, Message[]>>({});
  const [typingMap, setTypingMap] = useState<Record<string, string[]>>({});
  const [infoOpen, setInfoOpen] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [callSession, setCallSession] = useState<CallSession | null>(null);
  const [securityBanner, setSecurityBanner] = useState<string | null>(null);

  const selectedChatIdRef = useRef<string | null>(null);
  selectedChatIdRef.current = selectedChatId;
  const userRef = useRef<User | null>(null);
  userRef.current = user;
  const chatsRef = useRef<Chat[]>([]);
  chatsRef.current = chats;
  const typingTimeoutsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const darkMode = useMemo(() => resolveIsDark(settings.theme), [settings.theme]);
  const language: Language = settings.language;
  const t = TRANSLATIONS[language];

  const showSecurityToast = useCallback((text: string) => {
    setSecurityBanner(text);
    setTimeout(() => {
      setSecurityBanner((prev) => (prev === text ? null : prev));
    }, 4500);
  }, []);

  // Sync Tailwind v4 .dark class + HTML dir/lang attributes for en/ur/ar/zh
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', darkMode);
    root.dir = isRtlLang(language) ? 'rtl' : 'ltr';
    root.lang = language;
  }, [darkMode, language]);

  // Secure notification preview title masking
  useEffect(() => {
    const totalUnread = chats.reduce((sum, c) => sum + c.unreadCount, 0);
    if (settings.privacy.hideNotificationPreview || locked || totalUnread === 0) {
      document.title = 'SecureChat';
    } else {
      document.title = `(${totalUnread}) SecureChat`;
    }
  }, [chats, locked, settings.privacy.hideNotificationPreview]);

  // Listen to OS theme preference when theme === 'system'
  useEffect(() => {
    if (settings.theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      document.documentElement.classList.toggle('dark', mq.matches);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [settings.theme]);

  // Auto-lock inactivity timer (when App Lock PIN is set)
  useEffect(() => {
    if (!user?.hasPin || locked) return;
    const minutes = settings.privacy.autoLockMinutes;
    if (minutes < 0) return;

    if (minutes === 0) {
      const onHidden = () => {
        if (document.hidden) setLocked(true);
      };
      document.addEventListener('visibilitychange', onHidden);
      return () => document.removeEventListener('visibilitychange', onHidden);
    }

    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setLocked(true), minutes * 60_000);
    };
    const events = ['pointerdown', 'keydown', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    reset();
    return () => {
      clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, [locked, settings.privacy.autoLockMinutes, user?.hasPin]);

  const decryptMessageForUi = useCallback(
    async (msg: Message, viewerId: string, chatsList: Chat[]): Promise<Message> => {
      if (!msg.encrypted || msg.text || msg.deletedForAll) return msg;
      const chat = chatsList.find((c) => c.id === msg.chatId);
      const senderPub = chat?.participants.find((p) => p.id === msg.senderId)?.publicKeyJwk ?? null;
      const plain = await decryptDirectMessage(viewerId, msg.encrypted, senderPub);
      if (plain !== null) {
        return { ...msg, text: plain };
      }
      return msg;
    },
    []
  );

  const loadWorkspace = useCallback(async (activeUser: User) => {
    const [chatsRes, contactsRes] = await Promise.all([api.getChats(), api.getContacts()]);
    setChats(chatsRes.chats);
    setContacts(contactsRes.contacts);

    const isDesktop = window.innerWidth >= 768;
    const firstUnlocked = chatsRes.chats.find((c) => !c.isLocked);
    if (isDesktop && firstUnlocked && !selectedChatIdRef.current) {
      setSelectedChatId(firstUnlocked.id);
    }

    const keys = await ensureIdentityKeys(activeUser.id);
    if (keys && activeUser.publicKeyJwk?.x !== keys.publicKeyJwk.x) {
      try {
        const updated = await api.updateProfile({ publicKeyJwk: keys.publicKeyJwk });
        setUser(updated.user);
      } catch {
        // Non-blocking
      }
    }
  }, []);

  const clearClientSession = useCallback(() => {
    realtime.disconnect();
    setAuthToken(null);
    setUser(null);
    setChats([]);
    setContacts([]);
    setMessagesByChat({});
    setSelectedChatId(null);
    setInfoOpen(false);
    setLocked(false);
    setLockedChatsUnlocked(false);
    setCallSession(null);
  }, []);

  // Restore session on initial mount
  useEffect(() => {
    let active = true;
    void api
      .me()
      .then(async (res) => {
        if (!active) return;
        if (res.token) setAuthToken(res.token);
        setUser(res.user);
        setSettings(normalizeSettings(res.user.settings));
        if (res.user.hasPin) setLocked(true);
        await loadWorkspace(res.user);
        realtime.connect();
      })
      .catch(() => {
        // Not signed in yet
      })
      .finally(() => {
        if (active) setBooting(false);
      });
    return () => {
      active = false;
      realtime.disconnect();
    };
  }, [loadWorkspace]);

  // Fetch messages when selected chat changes
  useEffect(() => {
    if (!user || !selectedChatId) return;
    let cancelled = false;
    void api
      .getMessages(selectedChatId)
      .then(async (res) => {
        if (cancelled) return;
        const decoded = await Promise.all(
          res.messages.map((m) => decryptMessageForUi(m, user.id, chatsRef.current))
        );
        if (cancelled) return;
        setMessagesByChat((prev) => ({ ...prev, [selectedChatId]: decoded }));
        void api.markRead(selectedChatId).then(() => {
          setChats((prev) =>
            prev.map((c) => (c.id === selectedChatId ? { ...c, unreadCount: 0 } : c))
          );
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [selectedChatId, user?.id, decryptMessageForUi]);

  // Subscribe to real-time WebSocket events
  useEffect(() => {
    if (!user) return;
    const unsub = realtime.subscribe((evt) => {
      const type = String(evt.type ?? '');
      const currentUser = userRef.current;
      if (!currentUser) return;

      if (type === 'session:revoked') {
        clearClientSession();
        showSecurityToast('This device was signed out remotely.');
      } else if (type === 'security:login-alert') {
        showSecurityToast('New sign-in detected on your account. Review Active Devices.');
      } else if (type === 'security:capture-alert') {
        const actor = String(evt.byName ?? 'A participant');
        showSecurityToast(`${actor} attempted a screenshot — content was blocked.`);
      } else if (type === 'presence:update') {
        const uid = String(evt.userId ?? '');
        const online = Boolean(evt.online);
        const lastSeen = Number(evt.lastSeen ?? Date.now());
        setContacts((prev) => prev.map((c) => (c.id === uid ? { ...c, online, lastSeen } : c)));
        setChats((prev) =>
          prev.map((ch) => ({
            ...ch,
            peer: ch.peer && ch.peer.id === uid ? { ...ch.peer, online, lastSeen } : ch.peer,
            participants: ch.participants.map((p) => (p.id === uid ? { ...p, online, lastSeen } : p)),
          }))
        );
      } else if (type === 'user:updated' && evt.user) {
        const updated = evt.user as User;
        setContacts((prev) => {
          const exists = prev.some((c) => c.id === updated.id);
          return exists ? prev.map((c) => (c.id === updated.id ? updated : c)) : [...prev, updated];
        });
        setChats((prev) =>
          prev.map((ch) => ({
            ...ch,
            name: ch.type === 'direct' && ch.peer?.id === updated.id ? updated.displayName : ch.name,
            avatarUrl: ch.type === 'direct' && ch.peer?.id === updated.id ? updated.avatarUrl : ch.avatarUrl,
            peer: ch.peer?.id === updated.id ? updated : ch.peer,
            participants: ch.participants.map((p) => (p.id === updated.id ? updated : p)),
          }))
        );
      } else if (type === 'chat:updated' && evt.chat) {
        const updatedChat = evt.chat as Chat;
        setChats((prev) => {
          const exists = prev.some((c) => c.id === updatedChat.id);
          const next = exists
            ? prev.map((c) => (c.id === updatedChat.id ? updatedChat : c))
            : [updatedChat, ...prev];
          return next.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
        });
      } else if (type === 'message:new' && evt.message) {
        const incoming = evt.message as Message;
        void (async () => {
          const decoded = await decryptMessageForUi(incoming, currentUser.id, chatsRef.current);
          setMessagesByChat((prev) => {
            const existing = prev[decoded.chatId] ?? [];
            if (existing.some((m) => m.id === decoded.id)) return prev;
            return { ...prev, [decoded.chatId]: [...existing, decoded] };
          });
          if (decoded.senderId !== currentUser.id && decoded.kind !== 'system') {
            if (selectedChatIdRef.current === decoded.chatId) {
              void api.markRead(decoded.chatId);
            } else {
              playMessageChime();
            }
          }
        })();
      } else if (type === 'message:updated' && evt.message) {
        const incoming = evt.message as Message;
        void (async () => {
          const decoded = await decryptMessageForUi(incoming, currentUser.id, chatsRef.current);
          setMessagesByChat((prev) => {
            const existing = prev[decoded.chatId];
            if (!existing) return prev;
            return {
              ...prev,
              [decoded.chatId]: existing.map((m) => (m.id === decoded.id ? decoded : m)),
            };
          });
        })();
      } else if (type === 'message:status') {
        const chatId = String(evt.chatId ?? '');
        const ids = new Set(Array.isArray(evt.messageIds) ? (evt.messageIds as string[]) : []);
        const status = evt.status as Message['status'];
        setMessagesByChat((prev) => {
          const list = prev[chatId];
          if (!list) return prev;
          return {
            ...prev,
            [chatId]: list.map((m) => (ids.has(m.id) ? { ...m, status } : m)),
          };
        });
      } else if (type === 'message:deleted') {
        const chatId = String(evt.chatId ?? '');
        const msgId = String(evt.messageId ?? '');
        const reason = evt.reason;
        setMessagesByChat((prev) => {
          const list = prev[chatId];
          if (!list) return prev;
          if (reason === 'expired') {
            return { ...prev, [chatId]: list.filter((m) => m.id !== msgId) };
          }
          return {
            ...prev,
            [chatId]: list.map((m) =>
              m.id === msgId ? { ...m, deletedForAll: true, text: '', attachment: null, encrypted: null } : m
            ),
          };
        });
      } else if (type === 'typing:start' || type === 'typing:stop') {
        const chatId = String(evt.chatId ?? '');
        const uid = String(evt.userId ?? '');
        if (!chatId || !uid || uid === currentUser.id) return;
        const key = `${chatId}:${uid}`;
        const prevTimer = typingTimeoutsRef.current.get(key);
        if (prevTimer) clearTimeout(prevTimer);

        if (type === 'typing:start') {
          setTypingMap((prev) => {
            const list = prev[chatId] ?? [];
            if (list.includes(uid)) return prev;
            return { ...prev, [chatId]: [...list, uid] };
          });
          const timeout = setTimeout(() => {
            setTypingMap((prev) => ({
              ...prev,
              [chatId]: (prev[chatId] ?? []).filter((x) => x !== uid),
            }));
          }, 3500);
          typingTimeoutsRef.current.set(key, timeout);
        } else {
          setTypingMap((prev) => ({
            ...prev,
            [chatId]: (prev[chatId] ?? []).filter((x) => x !== uid),
          }));
        }
      } else if (type === 'call:invite' && evt.fromUser && evt.callId) {
        setCallSession({
          callId: String(evt.callId),
          mode: evt.mode === 'video' ? 'video' : 'audio',
          direction: 'incoming',
          peer: evt.fromUser as User,
          chatId: String(evt.chatId ?? ''),
          state: 'ringing',
        });
      } else if (type === 'call:accept') {
        setCallSession((prev) =>
          prev && prev.callId === evt.callId ? { ...prev, state: 'connecting' } : prev
        );
        setTimeout(() => {
          setCallSession((prev) =>
            prev && prev.callId === evt.callId && prev.state === 'connecting'
              ? { ...prev, state: 'connected' }
              : prev
          );
        }, 600);
      } else if (type === 'call:decline' || type === 'call:end') {
        setCallSession((prev) => (prev && prev.callId === evt.callId ? null : prev));
      }
    });
    return unsub;
  }, [user, clearClientSession, decryptMessageForUi, showSecurityToast]);

  const handleAuthenticated = async (authUser: User, token: string) => {
    setAuthToken(token);
    setUser(authUser);
    setSettings(normalizeSettings(authUser.settings));
    setLocked(false);
    await loadWorkspace(authUser);
    realtime.connect();
  };

  const handleSettingsChange = async (
    patch: Partial<UserSettings> & { privacy?: Partial<PrivacyControls> }
  ) => {
    const next: UserSettings = {
      ...settings,
      ...patch,
      privacy: {
        ...settings.privacy,
        ...(patch.privacy ?? {}),
      },
    };
    setSettings(next);
    if (user) {
      try {
        const res = await api.updateProfile({ settings: patch });
        setUser(res.user);
      } catch {
        // Ignore transient network issue
      }
    }
  };

  const handleLogout = async () => {
    await api.logout().catch(() => undefined);
    clearClientSession();
  };

  const handlePanicWipe = async () => {
    await api.panicWipe().catch(() => undefined);
    await wipeLocalKeys();
    clearClientSession();
    showSecurityToast('Local keys, messages, and sessions wiped.');
  };

  const selectedChat = useMemo(
    () => chats.find((c) => c.id === selectedChatId) ?? null,
    [chats, selectedChatId]
  );

  const isSelectedBlocked = Boolean(
    selectedChat?.type === 'direct' &&
      selectedChat.peer &&
      user?.blockedUserIds?.includes(selectedChat.peer.id)
  );

  const handleStartDirectChat = async (peerId: string) => {
    const res = await api.openDirectChat(peerId);
    setChats((prev) => (prev.some((c) => c.id === res.chat.id) ? prev : [res.chat, ...prev]));
    setSelectedChatId(res.chat.id);
    setTab('chats');
  };

  const handleCreateGroup = async (payload: { name: string; description: string; memberIds: string[] }) => {
    const res = await api.createGroup(payload);
    setChats((prev) => [res.chat, ...prev]);
    setSelectedChatId(res.chat.id);
    setTab('chats');
  };

  const handleJoinInvite = async (code: string) => {
    const res = await api.joinByInvite(code);
    setChats((prev) => (prev.some((c) => c.id === res.chat.id) ? prev : [res.chat, ...prev]));
    setSelectedChatId(res.chat.id);
    setTab('chats');
  };

  const handleSendText = async (text: string, replyTo?: Message | null) => {
    if (!selectedChat || !user) return;
    const clientId = crypto.randomUUID();

    let encrypted = null;
    let payloadText = text;
    if (selectedChat.type === 'direct' && selectedChat.peer?.publicKeyJwk) {
      encrypted = await encryptDirectMessage(user.id, selectedChat.peer.publicKeyJwk, text);
      if (encrypted) payloadText = '';
    }

    const optimistic: Message = {
      id: clientId,
      chatId: selectedChat.id,
      senderId: user.id,
      kind: 'text',
      text,
      encrypted,
      replyToId: replyTo?.id ?? null,
      replyPreview: replyTo ? (replyTo.text || replyTo.attachment?.originalName || replyTo.kind) : null,
      status: 'sent',
      readBy: [user.id],
      deliveredTo: [user.id],
      createdAt: Date.now(),
    };

    setMessagesByChat((prev) => ({
      ...prev,
      [selectedChat.id]: [...(prev[selectedChat.id] ?? []), optimistic],
    }));

    const res = await api.sendMessage(selectedChat.id, {
      clientId,
      kind: 'text',
      text: payloadText,
      encrypted,
      replyToId: optimistic.replyToId,
      replyPreview: optimistic.replyPreview,
    });

    setMessagesByChat((prev) => ({
      ...prev,
      [selectedChat.id]: (prev[selectedChat.id] ?? []).map((m) =>
        m.id === clientId ? { ...res.message, text } : m
      ),
    }));
  };

  const handleSaveEdit = async (msg: Message, newText: string) => {
    if (!selectedChat || !user) return;
    let encrypted = null;
    let payloadText = newText;
    if (selectedChat.type === 'direct' && selectedChat.peer?.publicKeyJwk) {
      encrypted = await encryptDirectMessage(user.id, selectedChat.peer.publicKeyJwk, newText);
      if (encrypted) payloadText = '';
    }
    const res = await api.editMessage(selectedChat.id, msg.id, { text: payloadText, encrypted });
    setMessagesByChat((prev) => ({
      ...prev,
      [selectedChat.id]: (prev[selectedChat.id] ?? []).map((m) =>
        m.id === msg.id ? { ...res.message, text: newText } : m
      ),
    }));
  };

  const handleSendLocation = async (loc: LocationPayload) => {
    if (!selectedChat || !user) return;
    const res = await api.sendMessage(selectedChat.id, {
      kind: 'location',
      text: loc.label || `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}`,
      location: loc,
    });
    setMessagesByChat((prev) => ({
      ...prev,
      [selectedChat.id]: [...(prev[selectedChat.id] ?? []), res.message],
    }));
  };

  const handleSendAttachment = async (
    file: Blob,
    name: string,
    mimeType: string,
    kind: MessageKind,
    durationSec?: number,
    viewOnce?: boolean,
    replyTo?: Message | null
  ) => {
    if (!selectedChat || !user) return;

    // Strip EXIF/GPS metadata from images before encryption/upload
    const sanitizedBlob =
      kind === 'image' && settings.privacy.stripImageMetadata
        ? await stripImageMetadata(file, mimeType)
        : file;

    // Encrypt binary media client-side before upload in direct E2EE chats
    const peerPub = selectedChat.type === 'direct' ? selectedChat.peer?.publicKeyJwk ?? null : null;
    const encryptedMedia = peerPub ? await encryptMediaBlob(user.id, peerPub, sanitizedBlob) : null;

    const uploaded = await api.uploadMedia(
      encryptedMedia ? encryptedMedia.blob : sanitizedBlob,
      name,
      mimeType,
      {
        chatId: selectedChat.id,
        purpose: 'chat',
        encrypted: Boolean(encryptedMedia),
      }
    );

    const res = await api.sendMessage(selectedChat.id, {
      kind,
      text: '',
      viewOnce: Boolean(viewOnce),
      attachment: {
        id: uploaded.id,
        durationSec,
        originalMimeType: mimeType,
        ...(encryptedMedia
          ? {
              mediaIv: encryptedMedia.mediaIv,
              senderPublicKey: encryptedMedia.senderPublicKey,
              peerPublicKey: encryptedMedia.peerPublicKey,
            }
          : {}),
      },
      replyToId: replyTo?.id ?? null,
      replyPreview: replyTo ? (replyTo.text || replyTo.attachment?.originalName || replyTo.kind) : null,
    });
    setMessagesByChat((prev) => {
      const list = prev[selectedChat.id] ?? [];
      if (list.some((m) => m.id === res.message.id)) return prev;
      return { ...prev, [selectedChat.id]: [...list, res.message] };
    });
  };

  const handleStarMessage = async (msg: Message) => {
    if (!selectedChat) return;
    const res = await api.toggleStar(selectedChat.id, msg.id);
    setMessagesByChat((prev) => ({
      ...prev,
      [selectedChat.id]: (prev[selectedChat.id] ?? []).map((m) =>
        m.id === msg.id ? { ...m, starredBy: res.message.starredBy } : m
      ),
    }));
  };

  const handleConsumeViewOnce = async (msg: Message) => {
    const res = await api.consumeViewOnce(msg.chatId, msg.id, true);
    setMessagesByChat((prev) => ({
      ...prev,
      [msg.chatId]: (prev[msg.chatId] ?? []).map((m) => (m.id === msg.id ? res.message : m)),
    }));
  };

  const handleForwardSubmit = async (targetChatId: string) => {
    if (!forwardMsg) return;
    const msg = forwardMsg;
    setForwardMsg(null);
    await api.sendMessage(targetChatId, {
      kind: msg.kind,
      text: msg.text,
      forwardedFrom: msg.senderId,
    });
    setSelectedChatId(targetChatId);
    setTab('chats');
  };

  const startCall = (peer: User, mode: 'audio' | 'video', chatId = '', groupChat?: Chat) => {
    const callId = crypto.randomUUID();
    const isGroup = Boolean(groupChat && groupChat.type === 'group');
    const groupPeers = isGroup && groupChat ? groupChat.participants : undefined;
    setCallSession({
      callId,
      mode,
      direction: 'outgoing',
      peer,
      groupPeers,
      isGroup,
      chatId,
      state: isGroup || peer.isDirectorySample ? 'connected' : 'ringing',
    });
    if (isGroup && groupPeers) {
      const targetUserIds = groupPeers.map((p) => p.id).filter((id) => id !== user?.id);
      if (targetUserIds.length > 0) {
        realtime.send({
          type: 'call:invite',
          targetUserIds,
          callId,
          mode,
          chatId,
        });
      }
    } else if (!peer.isDirectorySample) {
      realtime.send({
        type: 'call:invite',
        targetUserId: peer.id,
        callId,
        mode,
        chatId,
      });
    }
  };

  const acceptIncomingCall = () => {
    if (!callSession) return;
    realtime.send({
      type: 'call:accept',
      targetUserId: callSession.peer.id,
      callId: callSession.callId,
    });
    setCallSession({ ...callSession, state: 'connecting' });
    setTimeout(() => {
      setCallSession((prev) =>
        prev && prev.callId === callSession.callId ? { ...prev, state: 'connected' } : prev
      );
    }, 500);
  };

  const handleRequestUnlockLocked = () => {
    if (user?.hasChatLockPin) {
      setChatLockPromptOpen(true);
    } else {
      setLockedChatsUnlocked(true);
    }
  };

  const cycleLanguage = () => {
    const idx = LANG_CYCLE.indexOf(language);
    const next = LANG_CYCLE[(idx + 1) % LANG_CYCLE.length];
    void handleSettingsChange({ language: next });
  };

  if (booting) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center bg-[#F5F7FA] dark:bg-[#0A0F14] gap-3">
        <SecureChatLogo size={48} />
        <p className="text-sm font-medium text-[#64748B] dark:text-[#94A3B8]">Loading SecureChat...</p>
      </div>
    );
  }

  return (
    <SecurityShield
      t={t}
      strictBlur={settings.strictBlurShield}
      watermarkEnabled={settings.watermarkEnabled}
      userLabel={user ? `${user.username ? `@${user.username}` : user.displayName || user.phone} · SecureChat` : 'SecureChat'}
      forceStrict={Boolean(callSession)}
      onCaptureAttempt={() => {
        if (selectedChatIdRef.current) {
          realtime.send({ type: 'security:capture-attempt', chatId: selectedChatIdRef.current });
        }
      }}
    >
      {securityBanner && (
        <div
          role="alert"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[110] flex items-center gap-2 rounded-xl bg-[#0A0F14] text-white dark:bg-white dark:text-[#0A0F14] px-4 py-2.5 text-xs font-semibold shadow-2xl max-w-[92vw]"
        >
          <ShieldAlert className="h-4 w-4 text-amber-400 dark:text-amber-600 shrink-0" />
          <span>{securityBanner}</span>
        </div>
      )}

      {!user ? (
        <AuthScreen
          t={t}
          language={language}
          darkMode={darkMode}
          onToggleLanguage={(lang) => setSettings((s) => ({ ...s, language: lang }))}
          onToggleTheme={() => setSettings((s) => ({ ...s, theme: darkMode ? 'light' : 'dark' }))}
          onAuthenticated={(u, tok) => void handleAuthenticated(u, tok)}
        />
      ) : locked ? (
        <AppLockScreen
          t={t}
          userName={user.displayName || user.phone}
          biometricEnabled={settings.biometricLockEnabled}
          onUnlock={() => setLocked(false)}
        />
      ) : (
        <div className="h-full w-full flex flex-col md:flex-row bg-[#F5F7FA] dark:bg-[#0A0F14] text-[#0F172A] dark:text-[#F1F5F9] overflow-hidden">
          {/* Desktop Side Navigation Rail */}
          <nav className="hidden md:flex flex-col items-center justify-between w-[68px] shrink-0 py-4 bg-white dark:bg-[#0D131A] border-e border-[#E2E8F0] dark:border-[#1F2937]">
            <div className="flex flex-col items-center gap-4">
              <button
                type="button"
                onClick={() => setTab('chats')}
                title={t.appName}
                className="cursor-pointer"
              >
                <SecureChatLogo size={36} />
              </button>

              <div className="flex flex-col items-center gap-1.5 pt-2">
                {(
                  [
                    { id: 'chats', label: t.chats, Icon: MessageSquare },
                    { id: 'contacts', label: t.contacts, Icon: Users },
                    { id: 'starred', label: t.starred, Icon: Star },
                    { id: 'settings', label: t.settings, Icon: Settings },
                  ] as const
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    title={label}
                    className={`h-11 w-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                      tab === id
                        ? 'bg-[#0B6E8A]/12 text-[#0B6E8A] dark:bg-[#22A6C9]/20 dark:text-[#5BD2EE]'
                        : 'text-[#64748B] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#161F29]'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={cycleLanguage}
                title={`${t.language}: ${language.toUpperCase()}`}
                className="h-10 w-10 rounded-xl flex items-center justify-center text-xs font-semibold text-[#64748B] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#161F29] cursor-pointer"
              >
                <Globe2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void handleSettingsChange({ theme: darkMode ? 'light' : 'dark' })}
                title={t.appearance}
                className="h-10 w-10 rounded-xl flex items-center justify-center text-[#64748B] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#161F29] cursor-pointer"
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              {user.hasPin && (
                <button
                  type="button"
                  onClick={() => setLocked(true)}
                  title={t.lockNow}
                  className="h-10 w-10 rounded-xl flex items-center justify-center text-[#64748B] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#161F29] cursor-pointer"
                >
                  <Lock className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setTab('settings')}
                title={user.displayName}
                className="mt-1 cursor-pointer"
              >
                <Avatar src={user.avatarUrl} name={user.displayName} size="sm" />
              </button>
            </div>
          </nav>

          {/* Main Content Area */}
          <div className="flex-1 flex min-w-0 h-full overflow-hidden">
            {tab === 'contacts' && (
              <div className="flex-1 h-full overflow-hidden">
                <ContactsView
                  t={t}
                  contacts={contacts}
                  onMessage={(c) => void handleStartDirectChat(c.id)}
                  onCall={(c, mode) => startCall(c, mode)}
                />
              </div>
            )}

            {tab === 'starred' && (
              <div className="flex-1 h-full overflow-hidden">
                <StarredView
                  t={t}
                  onJumpToChat={(chatId) => {
                    setSelectedChatId(chatId);
                    setTab('chats');
                  }}
                />
              </div>
            )}

            {tab === 'settings' && (
              <div className="flex-1 h-full overflow-hidden">
                <SettingsView
                  t={t}
                  user={user}
                  settings={settings}
                  onUserUpdated={setUser}
                  onSettingsChange={handleSettingsChange}
                  onChatsCleared={() => {
                    setChats([]);
                    setMessagesByChat({});
                    setSelectedChatId(null);
                  }}
                  onLockNow={() => setLocked(true)}
                  onPanicWipe={handlePanicWipe}
                  onLogout={handleLogout}
                />
              </div>
            )}

            {tab === 'chats' && (
              <>
                <div
                  className={`${
                    selectedChat ? 'hidden md:block' : 'block'
                  } w-full md:w-[320px] lg:w-[350px] shrink-0 h-full`}
                >
                  <ChatList
                    t={t}
                    chats={chats}
                    currentUserId={user.id}
                    selectedChatId={selectedChatId}
                    typingMap={typingMap}
                    lockedUnlocked={lockedChatsUnlocked}
                    onRequestUnlockLocked={handleRequestUnlockLocked}
                    onSelectChat={(id) => {
                      setSelectedChatId(id);
                      setInfoOpen(false);
                    }}
                    onOpenNewChat={() => setNewChatOpen(true)}
                  />
                </div>

                <div
                  className={`${
                    selectedChat ? 'flex' : 'hidden md:flex'
                  } flex-1 min-w-0 h-full flex-col`}
                >
                  {selectedChat ? (
                    <ChatView
                      t={t}
                      language={language}
                      chat={selectedChat}
                      messages={messagesByChat[selectedChat.id] ?? []}
                      currentUserId={user.id}
                      isBlocked={isSelectedBlocked}
                      incognitoKeyboard={settings.privacy.incognitoKeyboard}
                      typingUserIds={typingMap[selectedChat.id] ?? []}
                      onBack={() => {
                        setSelectedChatId(null);
                        setInfoOpen(false);
                      }}
                      onToggleInfo={() => setInfoOpen((v) => !v)}
                      onStartCall={(mode) => {
                        if (selectedChat.type === 'group') {
                          const groupAnchor: User = {
                            ...user,
                            id: selectedChat.id,
                            displayName: selectedChat.name,
                            avatarUrl: selectedChat.avatarUrl,
                          };
                          startCall(groupAnchor, mode, selectedChat.id, selectedChat);
                        } else if (selectedChat.peer) {
                          startCall(selectedChat.peer, mode, selectedChat.id);
                        }
                      }}
                      onSendText={handleSendText}
                      onSaveEdit={handleSaveEdit}
                      onSendLocation={handleSendLocation}
                      onSendAttachment={handleSendAttachment}
                      onStarMessage={(msg) => void handleStarMessage(msg)}
                      onDeleteMessage={(msg) => void api.deleteMessage(selectedChat.id, msg.id)}
                      onForwardMessage={(msg) => setForwardMsg(msg)}
                      onConsumeViewOnce={handleConsumeViewOnce}
                      onTyping={(active) => {
                        if (!settings.privacy.showTyping) return;
                        realtime.send({
                          type: active ? 'typing:start' : 'typing:stop',
                          chatId: selectedChat.id,
                        });
                      }}
                    />
                  ) : (
                    <div className="h-full w-full flex flex-col items-center justify-center px-8 text-center bg-[#F5F7FA] dark:bg-[#0A0F14]">
                      <SecureChatLogo size={56} className="mb-5 opacity-95" />
                      <h2 className="text-xl font-semibold tracking-tight">{t.selectChatPrompt}</h2>
                      <p className="mt-2 max-w-sm text-sm text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                        {t.selectChatDesc}
                      </p>
                      <div className="mt-6 flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                        <ShieldCheck className="h-4 w-4 text-[#0B6E8A] dark:text-[#5BD2EE]" />
                        <span>{t.screenshotsDisabled}</span>
                      </div>
                    </div>
                  )}
                </div>

                {selectedChat && infoOpen && (
                  <div className="fixed inset-0 z-40 md:static md:inset-auto md:z-auto flex justify-end bg-black/40 md:bg-transparent">
                    <ChatInfoDrawer
                      t={t}
                      chat={selectedChat}
                      currentUser={user}
                      allContacts={contacts}
                      onClose={() => setInfoOpen(false)}
                      onChatUpdated={(updated) =>
                        setChats((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
                      }
                      onUserUpdated={setUser}
                    />
                  </div>
                )}
              </>
            )}
          </div>

          {/* Mobile Fixed Bottom Tab Bar */}
          {!(tab === 'chats' && selectedChat) && (
            <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 pb-safe bg-white/95 dark:bg-[#10161E]/95 backdrop-blur-md border-t border-[#E2E8F0] dark:border-[#1F2937] grid grid-cols-4 items-center">
              {(
                [
                  { id: 'chats', label: t.chats, Icon: MessageSquare },
                  { id: 'contacts', label: t.contacts, Icon: Users },
                  { id: 'starred', label: t.starred, Icon: Star },
                  { id: 'settings', label: t.settings, Icon: Settings },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`h-full flex flex-col items-center justify-center gap-1 cursor-pointer ${
                      active
                        ? 'text-[#0B6E8A] dark:text-[#5BD2EE]'
                        : 'text-[#64748B] dark:text-[#94A3B8]'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span className="text-[11px] font-medium">{label}</span>
                  </button>
                );
              })}
            </nav>
          )}
        </div>
      )}

      {/* Separate Chat Lock PIN Prompt */}
      {chatLockPromptOpen && user && (
        <AppLockScreen
          t={t}
          mode="chat"
          userName={user.displayName || user.phone}
          biometricEnabled={settings.biometricLockEnabled}
          onCancel={() => setChatLockPromptOpen(false)}
          onUnlock={() => {
            setLockedChatsUnlocked(true);
            setChatLockPromptOpen(false);
          }}
        />
      )}

      {newChatOpen && user && (
        <NewChatModal
          t={t}
          contacts={contacts}
          onClose={() => setNewChatOpen(false)}
          onStartDirect={handleStartDirectChat}
          onCreateGroup={handleCreateGroup}
          onJoinInvite={handleJoinInvite}
        />
      )}

      {forwardMsg && (
        <ForwardModal
          t={t}
          message={forwardMsg}
          chats={chats}
          onClose={() => setForwardMsg(null)}
          onSelectTarget={(id) => void handleForwardSubmit(id)}
        />
      )}

      {callSession && user && (
        <CallModal
          t={t}
          session={callSession}
          currentUser={user}
          defaultRelayTurn={settings.privacy.relayCallsViaTurn}
          onAcceptIncoming={acceptIncomingCall}
          onClose={() => setCallSession(null)}
        />
      )}
    </SecurityShield>
  );
}
