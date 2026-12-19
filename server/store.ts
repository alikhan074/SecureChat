import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ChatRecord,
  MessageRecord,
  PrivacyControls,
  PublicUser,
  StoreSchema,
  UserRecord,
  UserSettings,
} from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

export const SAMPLE_IDS = {
  amina: 'sample-amina-pk',
  tariq: 'sample-tariq-sa',
  mei: 'sample-mei-cn',
} as const;

export const DEFAULT_PRIVACY: PrivacyControls = {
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
  hideNotificationPreview: true,
  relayCallsViaTurn: false,
  autoLockMinutes: 5,
};

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'light',
  language: 'en',
  strictBlurShield: false,
  watermarkEnabled: true,
  biometricLockEnabled: false,
  privacy: { ...DEFAULT_PRIVACY },
};

function createEmptyStore(): StoreSchema {
  return {
    version: 2,
    seeded: false,
    users: {},
    sessions: {},
    otps: {},
    chats: {},
    messages: {},
    media: {},
    reports: [],
    loginAlerts: [],
  };
}

export function ensureDirectories(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function hydrateUser(u: Partial<UserRecord> & { id: string }): UserRecord {
  const settings: UserSettings = {
    theme: u.settings?.theme ?? 'light',
    language: u.settings?.language ?? 'en',
    strictBlurShield: u.settings?.strictBlurShield ?? false,
    watermarkEnabled: u.settings?.watermarkEnabled ?? true,
    biometricLockEnabled: u.settings?.biometricLockEnabled ?? false,
    privacy: {
      ...DEFAULT_PRIVACY,
      ...(u.settings?.privacy ?? {}),
    },
  };
  return {
    id: u.id,
    phone: u.phone ?? '',
    username: u.username ?? null,
    countryIso: u.countryIso ?? 'US',
    dialCode: u.dialCode ?? '+1',
    displayName: u.displayName ?? '',
    about: u.about ?? 'Available on SecureChat',
    avatarUrl: u.avatarUrl ?? null,
    publicKeyJwk: u.publicKeyJwk ?? null,
    keyChangedAt: u.keyChangedAt ?? null,
    online: u.isDirectorySample ? true : false,
    lastSeen: u.lastSeen ?? Date.now(),
    hasPin: Boolean(u.hasPin),
    pinHash: u.pinHash ?? null,
    pinSalt: u.pinSalt ?? null,
    pinFailedAttempts: u.pinFailedAttempts ?? 0,
    pinLockedUntil: u.pinLockedUntil ?? 0,
    hasTwoStepPin: Boolean(u.hasTwoStepPin),
    twoStepPinHash: u.twoStepPinHash ?? null,
    twoStepPinSalt: u.twoStepPinSalt ?? null,
    hasChatLockPin: Boolean(u.hasChatLockPin),
    chatLockPinHash: u.chatLockPinHash ?? null,
    chatLockPinSalt: u.chatLockPinSalt ?? null,
    blockedUserIds: Array.isArray(u.blockedUserIds) ? u.blockedUserIds : [],
    settings,
    isDirectorySample: u.isDirectorySample,
    createdAt: u.createdAt ?? Date.now(),
  };
}

function hydrateChat(c: Partial<ChatRecord> & { id: string }): ChatRecord {
  return {
    id: c.id,
    type: c.type ?? 'direct',
    name: c.name ?? '',
    description: c.description ?? '',
    avatarUrl: c.avatarUrl ?? null,
    members: Array.isArray(c.members) ? c.members : [],
    admins: Array.isArray(c.admins) ? c.admins : [],
    inviteCode: c.inviteCode ?? (c.type === 'group' ? crypto.randomBytes(6).toString('hex') : null),
    preventMediaSave: Boolean(c.preventMediaSave),
    disableCopy: Boolean(c.disableCopy),
    isLocked: Boolean(c.isLocked),
    disappearingSeconds: typeof c.disappearingSeconds === 'number' ? c.disappearingSeconds : 0,
    createdAt: c.createdAt ?? Date.now(),
    updatedAt: c.updatedAt ?? Date.now(),
    lastMessageAt: c.lastMessageAt ?? Date.now(),
  };
}

export function loadStore(): StoreSchema {
  ensureDirectories();
  let store: StoreSchema;
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreSchema>;
      store = {
        ...createEmptyStore(),
        ...parsed,
        users: {},
        sessions: {},
        otps: parsed.otps ?? {},
        chats: {},
        messages: parsed.messages ?? {},
        media: parsed.media ?? {},
        reports: Array.isArray(parsed.reports) ? parsed.reports : [],
        loginAlerts: Array.isArray(parsed.loginAlerts) ? parsed.loginAlerts : [],
      };
      for (const [id, u] of Object.entries(parsed.users ?? {})) {
        store.users[id] = hydrateUser({ ...u, id });
      }
      for (const [id, c] of Object.entries(parsed.chats ?? {})) {
        store.chats[id] = hydrateChat({ ...c, id });
      }
      for (const [k, s] of Object.entries(parsed.sessions ?? {})) {
        store.sessions[k] = {
          id: s.id ?? crypto.randomUUID(),
          tokenHash: s.tokenHash,
          userId: s.userId,
          deviceLabel: s.deviceLabel ?? 'Web Browser',
          userAgent: s.userAgent ?? '',
          ipMasked: s.ipMasked ?? '•••.•••',
          createdAt: s.createdAt ?? Date.now(),
          lastActiveAt: s.lastActiveAt ?? s.createdAt ?? Date.now(),
          expiresAt: s.expiresAt,
        };
      }
    } catch {
      store = createEmptyStore();
    }
  } else {
    store = createEmptyStore();
  }

  if (!store.seeded || !store.users[SAMPLE_IDS.amina]) {
    seedGlobalDirectory(store);
    store.seeded = true;
    saveStoreSync(store);
  }

  return store;
}

function seedGlobalDirectory(store: StoreSchema): void {
  const now = Date.now();
  const samples: Array<Partial<UserRecord> & { id: string }> = [
    {
      id: SAMPLE_IDS.amina,
      phone: '+923001122334',
      username: 'amina_pk',
      countryIso: 'PK',
      dialCode: '+92',
      displayName: 'Amina Siddiqui',
      about: 'Product designer in Lahore. Always reachable on SecureChat.',
      avatarUrl: '/src/assets/images/avatar_amina_1797698004791.jpg',
      online: true,
      lastSeen: now,
      isDirectorySample: true,
      createdAt: now - 1000 * 60 * 60 * 24 * 12,
    },
    {
      id: SAMPLE_IDS.tariq,
      phone: '+966501234567',
      username: 'tariq_sa',
      countryIso: 'SA',
      dialCode: '+966',
      displayName: 'Tariq Al-Mansoor',
      about: 'Architect in Riyadh. Protected calls only.',
      avatarUrl: '/src/assets/images/avatar_tariq_1797698005181.jpg',
      online: true,
      lastSeen: now,
      isDirectorySample: true,
      createdAt: now - 1000 * 60 * 60 * 24 * 9,
    },
    {
      id: SAMPLE_IDS.mei,
      phone: '+8613800138000',
      username: 'mei_shanghai',
      countryIso: 'CN',
      dialCode: '+86',
      displayName: 'Mei Chen',
      about: 'Engineering lead in Shanghai. Working across time zones.',
      avatarUrl: '/src/assets/images/avatar_mei_1797698005915.jpg',
      online: false,
      lastSeen: now - 1000 * 60 * 28,
      isDirectorySample: true,
      createdAt: now - 1000 * 60 * 60 * 24 * 7,
    },
  ];

  for (const s of samples) {
    if (!store.users[s.id]) {
      store.users[s.id] = hydrateUser(s);
    }
  }
}

export function ensureStarterChatsForUser(store: StoreSchema, userId: string): boolean {
  const existing = Object.values(store.chats).some((c) => c.members.includes(userId));
  if (existing) return false;

  const now = Date.now();
  const directId = `chat-direct-${userId}-${SAMPLE_IDS.amina}`;
  const directChat: ChatRecord = hydrateChat({
    id: directId,
    type: 'direct',
    name: 'Amina Siddiqui',
    avatarUrl: '/src/assets/images/avatar_amina_1797698004791.jpg',
    members: [userId, SAMPLE_IDS.amina],
    admins: [userId, SAMPLE_IDS.amina],
    preventMediaSave: true,
    disableCopy: true,
    isLocked: false,
    disappearingSeconds: 0,
    createdAt: now - 1000 * 60 * 42,
    updatedAt: now - 1000 * 60 * 3,
    lastMessageAt: now - 1000 * 60 * 3,
  });

  const directMessages: MessageRecord[] = [
    {
      id: crypto.randomUUID(),
      chatId: directId,
      senderId: SAMPLE_IDS.amina,
      kind: 'system',
      text: 'Messages, media, and calls are end-to-end encrypted. Screenshots are disabled in SecureChat.',
      status: 'read',
      readBy: [userId, SAMPLE_IDS.amina],
      deliveredTo: [userId, SAMPLE_IDS.amina],
      createdAt: now - 1000 * 60 * 42,
    },
    {
      id: crypto.randomUUID(),
      chatId: directId,
      senderId: SAMPLE_IDS.amina,
      kind: 'text',
      text: 'Assalam o Alaikum! Welcome to SecureChat. Switch between English, Urdu (RTL), Arabic (RTL), and Chinese anytime in Settings.',
      status: 'delivered',
      readBy: [SAMPLE_IDS.amina],
      deliveredTo: [userId, SAMPLE_IDS.amina],
      createdAt: now - 1000 * 60 * 9,
    },
    {
      id: crypto.randomUUID(),
      chatId: directId,
      senderId: SAMPLE_IDS.amina,
      kind: 'text',
      text: 'Copy protection, EXIF stripping, view-once media, and media-saving locks are enabled here. Try tapping the chat header to verify our QR safety code.',
      status: 'delivered',
      readBy: [SAMPLE_IDS.amina],
      deliveredTo: [userId, SAMPLE_IDS.amina],
      createdAt: now - 1000 * 60 * 3,
    },
  ];

  const groupId = `chat-group-global-${userId}`;
  const groupChat: ChatRecord = hydrateChat({
    id: groupId,
    type: 'group',
    name: 'Global Circle',
    description: 'Lahore · Riyadh · Shanghai — unrestricted encrypted group.',
    members: [userId, SAMPLE_IDS.amina, SAMPLE_IDS.tariq, SAMPLE_IDS.mei],
    admins: [userId, SAMPLE_IDS.amina],
    inviteCode: crypto.randomBytes(6).toString('hex'),
    preventMediaSave: false,
    disableCopy: false,
    disappearingSeconds: 0,
    createdAt: now - 1000 * 60 * 90,
    updatedAt: now - 1000 * 60 * 14,
    lastMessageAt: now - 1000 * 60 * 14,
  });

  const groupMessages: MessageRecord[] = [
    {
      id: crypto.randomUUID(),
      chatId: groupId,
      senderId: SAMPLE_IDS.amina,
      kind: 'system',
      text: 'Encrypted group created with worldwide availability.',
      status: 'read',
      readBy: [userId, SAMPLE_IDS.amina, SAMPLE_IDS.tariq, SAMPLE_IDS.mei],
      deliveredTo: [userId, SAMPLE_IDS.amina, SAMPLE_IDS.tariq, SAMPLE_IDS.mei],
      createdAt: now - 1000 * 60 * 90,
    },
    {
      id: crypto.randomUUID(),
      chatId: groupId,
      senderId: SAMPLE_IDS.tariq,
      kind: 'text',
      text: 'مرحبا from Riyadh! Group call protection and TURN IP masking are ready to test.',
      status: 'read',
      readBy: [SAMPLE_IDS.amina, SAMPLE_IDS.tariq, SAMPLE_IDS.mei],
      deliveredTo: [userId, SAMPLE_IDS.amina, SAMPLE_IDS.tariq, SAMPLE_IDS.mei],
      createdAt: now - 1000 * 60 * 36,
    },
    {
      id: crypto.randomUUID(),
      chatId: groupId,
      senderId: SAMPLE_IDS.mei,
      kind: 'text',
      text: '你好 from Shanghai! Open a second browser tab with another phone number to test real-time E2EE messaging, screenshot alerts, and WebRTC calls.',
      status: 'delivered',
      readBy: [SAMPLE_IDS.tariq, SAMPLE_IDS.mei],
      deliveredTo: [userId, SAMPLE_IDS.amina, SAMPLE_IDS.tariq, SAMPLE_IDS.mei],
      createdAt: now - 1000 * 60 * 14,
    },
  ];

  const tariqDirectId = `chat-direct-${userId}-${SAMPLE_IDS.tariq}`;
  const tariqChat: ChatRecord = hydrateChat({
    id: tariqDirectId,
    type: 'direct',
    name: 'Tariq Al-Mansoor',
    avatarUrl: '/src/assets/images/avatar_tariq_1797698005181.jpg',
    members: [userId, SAMPLE_IDS.tariq],
    admins: [userId, SAMPLE_IDS.tariq],
    preventMediaSave: false,
    disableCopy: false,
    disappearingSeconds: 86400,
    createdAt: now - 1000 * 60 * 180,
    updatedAt: now - 1000 * 60 * 52,
    lastMessageAt: now - 1000 * 60 * 52,
  });

  const tariqMessages: MessageRecord[] = [
    {
      id: crypto.randomUUID(),
      chatId: tariqDirectId,
      senderId: SAMPLE_IDS.tariq,
      kind: 'system',
      text: 'Disappearing messages set to 24 hours.',
      status: 'read',
      readBy: [userId, SAMPLE_IDS.tariq],
      deliveredTo: [userId, SAMPLE_IDS.tariq],
      createdAt: now - 1000 * 60 * 180,
    },
    {
      id: crypto.randomUUID(),
      chatId: tariqDirectId,
      senderId: SAMPLE_IDS.tariq,
      kind: 'text',
      text: 'Ready for a quick encrypted voice call whenever you are free.',
      status: 'delivered',
      readBy: [SAMPLE_IDS.tariq],
      deliveredTo: [userId, SAMPLE_IDS.tariq],
      expiresAt: now + 1000 * 60 * 60 * 23,
      createdAt: now - 1000 * 60 * 52,
    },
  ];

  store.chats[directId] = directChat;
  store.messages[directId] = directMessages;
  store.chats[groupId] = groupChat;
  store.messages[groupId] = groupMessages;
  store.chats[tariqDirectId] = tariqChat;
  store.messages[tariqDirectId] = tariqMessages;

  return true;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleSave(store: StoreSchema): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveStoreSync(store);
  }, 250);
}

export function saveStoreSync(store: StoreSchema): void {
  ensureDirectories();
  const tempPath = `${STORE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tempPath, STORE_PATH);
}

function canViewerSee(level: string, isSelf: boolean): boolean {
  if (isSelf) return true;
  if (level === 'nobody') return false;
  return true; // 'everyone' or 'contacts'
}

export function toPublicUser(user: UserRecord, includePrivate = false): PublicUser {
  const privacy = user.settings?.privacy ?? DEFAULT_PRIVACY;
  const hidePhone = !includePrivate && privacy.hidePhoneNumber;
  const showPhoto = includePrivate || canViewerSee(privacy.showPhoto, includePrivate);
  const showAbout = includePrivate || canViewerSee(privacy.showAbout, includePrivate);
  const showOnline = includePrivate || canViewerSee(privacy.showOnline, includePrivate);
  const showLastSeen = includePrivate || canViewerSee(privacy.showLastSeen, includePrivate);

  const base: PublicUser = {
    id: user.id,
    phone: hidePhone ? 'Hidden' : user.phone,
    username: user.username,
    countryIso: user.countryIso,
    dialCode: user.dialCode,
    displayName: user.displayName,
    about: showAbout ? user.about : '',
    avatarUrl: showPhoto ? user.avatarUrl : null,
    publicKeyJwk: user.publicKeyJwk,
    keyChangedAt: user.keyChangedAt ?? null,
    online: showOnline ? user.online : false,
    lastSeen: showLastSeen ? user.lastSeen : null,
    isDirectorySample: user.isDirectorySample,
    createdAt: user.createdAt,
  };
  if (includePrivate) {
    base.hasPin = user.hasPin;
    base.hasTwoStepPin = user.hasTwoStepPin;
    base.hasChatLockPin = user.hasChatLockPin;
    base.blockedUserIds = user.blockedUserIds;
    base.settings = user.settings;
  }
  return base;
}

export function parseDeviceLabel(ua: string): string {
  if (!ua) return 'Web Browser';
  const browser = ua.includes('Edg/')
    ? 'Edge'
    : ua.includes('Chrome/')
      ? 'Chrome'
      : ua.includes('Firefox/')
        ? 'Firefox'
        : ua.includes('Safari/')
          ? 'Safari'
          : 'Browser';
  const os = ua.includes('iPhone') || ua.includes('iPad')
    ? 'iOS'
    : ua.includes('Android')
      ? 'Android'
      : ua.includes('Mac OS')
        ? 'macOS'
        : ua.includes('Windows')
          ? 'Windows'
          : ua.includes('Linux')
            ? 'Linux'
            : 'Device';
  return `${browser} · ${os}`;
}

export function maskIp(ip: string): string {
  if (!ip) return '•••.•••';
  const cleaned = ip.replace(/^::ffff:/, '');
  if (cleaned.includes('.')) {
    const parts = cleaned.split('.');
    return `${parts[0]}.${parts[1]}.•.•`;
  }
  return cleaned.slice(0, 6) + '…';
}

export function hashSecret(value: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(value, actualSalt, 32).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifySecret(value: string, expectedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(value, salt, 32);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function sanitizePhone(raw: string): string {
  const cleaned = raw.replace(/[^\d+]/g, '');
  if (!cleaned.startsWith('+')) {
    return `+${cleaned.replace(/\D/g, '')}`;
  }
  return `+${cleaned.slice(1).replace(/\D/g, '')}`;
}

export function sanitizeUsername(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9_]/g, '');
  if (cleaned.length < 3 || cleaned.length > 24) return null;
  return cleaned;
}

export function isValidE164(phone: string): boolean {
  return /^\+[1-9]\d{6,14}$/.test(phone);
}

export function isSafeMediaId(id: string): boolean {
  return /^[a-f0-9-]{36}$/i.test(id);
}

export function resolveUploadPath(filename: string): string | null {
  const resolved = path.resolve(UPLOADS_DIR, path.basename(filename));
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return null;
  return resolved;
}
