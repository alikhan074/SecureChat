import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  DEFAULT_PRIVACY,
  ensureStarterChatsForUser,
  hashSecret,
  hashSessionToken,
  isSafeMediaId,
  isValidE164,
  loadStore,
  maskIp,
  parseDeviceLabel,
  resolveUploadPath,
  sanitizePhone,
  sanitizeUsername,
  scheduleSave,
  toPublicUser,
  verifySecret,
} from './server/store.ts';
import type {
  ChatRecord,
  MediaRecord,
  MessageRecord,
  PublicKeyJwk,
  SessionRecord,
  UserRecord,
} from './server/types.ts';

const PORT = Number(process.env.PORT ?? 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30;
const OTP_TTL_MS = 1000 * 60 * 5;
const OTP_COOLDOWN_MS = 1000 * 10;
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 1000 * 60 * 5;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const SESSION_COOKIE_NAME = 'sc_session';

const ALLOWED_MEDIA_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
  'application/octet-stream', // Allowed strictly for client-side AES-256-GCM encrypted media blobs
]);

const INLINE_SAFE_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
]);

// Disappearing options: Off, 1h, 24h, 7d, 30d (plus 30s/5m for quick testing)
const DISAPPEARING_ALLOWED = new Set([0, 30, 300, 3600, 86400, 604800, 2592000]);

const store = loadStore();

// Active WebSockets mapped by userId
const socketsByUser = new Map<string, Set<WebSocket>>();
const userBySocket = new WeakMap<WebSocket, string>();
const sessionHashBySocket = new WeakMap<WebSocket, string>();

// Pending 2FA tickets (in-memory, short-lived 5 min)
const pendingTwoStepTickets = new Map<string, { userId: string; expiresAt: number; attempts: number }>();

// Basic rate limiting for OTP requests
const otpRateByIp = new Map<string, { count: number; resetAt: number }>();

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self), display-capture=()');
  next();
});

app.use('/api/media/upload', express.raw({ type: '*/*', limit: MAX_UPLOAD_BYTES }));
app.use(express.json({ limit: '2mb' }));

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function extractToken(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    const bearer = auth.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] ?? null;
}

function getSessionFromToken(token: string | null): { user: UserRecord; session: SessionRecord } | null {
  if (!token) return null;
  const hash = hashSessionToken(token);
  const session = store.sessions[hash];
  if (!session) return null;
  if (session.expiresAt < Date.now()) {
    delete store.sessions[hash];
    scheduleSave(store);
    return null;
  }
  const user = store.users[session.userId];
  if (!user) return null;
  return { user, session };
}

function isSecureRequest(req: express.Request): boolean {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

function setSessionCookie(req: express.Request, res: express.Response, token: string): void {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const secure = isSecureRequest(req);
  const attrs = secure
    ? `HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=${maxAge}`
    : `HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; ${attrs}`);
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  const secure = isSecureRequest(req);
  const attrs = secure
    ? 'HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=0'
    : 'HttpOnly; SameSite=Lax; Path=/; Max-Age=0';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=; ${attrs}`);
}

function hasValidOrigin(req: express.Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (req.headers['x-requested-with'] === 'securechat-app') return true;
  try {
    const originHost = new URL(origin).host;
    const targetHost =
      (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.headers.host;
    return originHost === targetHost;
  } catch {
    return false;
  }
}

interface AuthedRequest extends express.Request {
  user?: UserRecord;
  session?: SessionRecord;
  sessionToken?: string;
}

function requireAuth(req: AuthedRequest, res: express.Response, next: express.NextFunction): void {
  const token = extractToken(req);
  const found = getSessionFromToken(token);
  if (!found) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const isMutation =
    req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE';
  if (isMutation && !req.headers.authorization && !hasValidOrigin(req)) {
    res.status(403).json({ error: 'Invalid request origin' });
    return;
  }
  found.session.lastActiveAt = Date.now();
  req.user = found.user;
  req.session = found.session;
  req.sessionToken = token ?? undefined;
  next();
}

function sendToUser(userId: string, payload: unknown): void {
  const set = socketsByUser.get(userId);
  if (!set || set.size === 0) return;
  const serialized = JSON.stringify(payload);
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

function disconnectSessionSockets(tokenHash: string): void {
  for (const set of socketsByUser.values()) {
    for (const ws of set) {
      if (sessionHashBySocket.get(ws) === tokenHash) {
        ws.send(JSON.stringify({ type: 'session:revoked' }));
        ws.close();
      }
    }
  }
}

function broadcastToChat(chat: ChatRecord, payload: unknown, excludeUserId?: string): void {
  for (const memberId of chat.members) {
    if (excludeUserId && memberId === excludeUserId) continue;
    sendToUser(memberId, payload);
  }
}

function broadcastPresence(user: UserRecord): void {
  const privacy = user.settings?.privacy ?? DEFAULT_PRIVACY;
  const showOnline = privacy.showOnline !== 'nobody';
  const showLastSeen = privacy.showLastSeen !== 'nobody';
  const payload = {
    type: 'presence:update',
    userId: user.id,
    online: showOnline ? user.online : false,
    lastSeen: showLastSeen ? user.lastSeen : null,
  };
  for (const targetUserId of socketsByUser.keys()) {
    if (targetUserId !== user.id) {
      sendToUser(targetUserId, payload);
    }
  }
}

function createSessionAndLogin(req: express.Request, res: express.Response, user: UserRecord, isNewUser: boolean): void {
  const now = Date.now();
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(token);
  const ua = String(req.headers['user-agent'] ?? '').slice(0, 240);
  const deviceLabel = parseDeviceLabel(ua);
  const ipMasked = maskIp(req.ip || '');

  store.sessions[tokenHash] = {
    id: crypto.randomUUID(),
    tokenHash,
    userId: user.id,
    deviceLabel,
    userAgent: ua,
    ipMasked,
    createdAt: now,
    lastActiveAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };

  // Record login alert & notify any other active sessions for this account
  const alert = {
    id: crypto.randomUUID(),
    userId: user.id,
    deviceLabel,
    ipMasked,
    createdAt: now,
  };
  store.loginAlerts.unshift(alert);
  if (store.loginAlerts.length > 200) store.loginAlerts = store.loginAlerts.slice(0, 200);
  sendToUser(user.id, { type: 'security:login-alert', alert });

  user.online = true;
  user.lastSeen = now;
  scheduleSave(store);

  setSessionCookie(req, res, token);
  res.json({
    ok: true,
    isNewUser: isNewUser || !user.displayName,
    token,
    user: toPublicUser(user, true),
  });
}

function serializeChatForUser(chat: ChatRecord, viewerId: string) {
  const now = Date.now();
  const msgs = (store.messages[chat.id] ?? []).filter((m) => !m.expiresAt || m.expiresAt > now);
  const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
  const unreadCount = msgs.filter(
    (m) => m.senderId !== viewerId && m.kind !== 'system' && !m.readBy.includes(viewerId)
  ).length;
  const participants = chat.members
    .map((id) => store.users[id])
    .filter((u): u is UserRecord => Boolean(u))
    .map((u) => toPublicUser(u, false));

  let resolvedName = chat.name;
  let resolvedAvatar = chat.avatarUrl;
  let peer: ReturnType<typeof toPublicUser> | null = null;
  if (chat.type === 'direct') {
    const otherId = chat.members.find((id) => id !== viewerId) ?? viewerId;
    const otherUser = store.users[otherId];
    if (otherUser) {
      resolvedName = otherUser.displayName;
      resolvedAvatar = toPublicUser(otherUser, false).avatarUrl;
      peer = toPublicUser(otherUser, false);
    }
  }

  return {
    ...chat,
    inviteCode: chat.type === 'group' && chat.admins.includes(viewerId) ? chat.inviteCode : null,
    name: resolvedName,
    avatarUrl: resolvedAvatar,
    participants,
    peer,
    lastMessage: lastMsg,
    unreadCount,
  };
}

function deleteMediaFileIfExists(mediaId: string): void {
  const rec = store.media[mediaId];
  if (!rec) return;
  const fullPath = resolveUploadPath(rec.storedFilename);
  if (fullPath && fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // Ignore unlink failure
    }
  }
  delete store.media[mediaId];
}

async function sendSmsViaTwilio(phone: string, code: string): Promise<boolean> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const auth = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  if (!sid || !auth || !from) return false;
  try {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;
    const body = new URLSearchParams({
      To: phone,
      From: from,
      Body: `Your SecureChat verification code is ${code}. It expires in 5 minutes.`,
    });
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${auth}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Auth & Account Security Routes
// ---------------------------------------------------------------------------

app.post('/api/auth/request-otp', async (req, res) => {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const rate = otpRateByIp.get(ip);
  if (rate && rate.resetAt > now && rate.count >= 20) {
    res.status(429).json({ error: 'Too many code requests. Please wait a minute.' });
    return;
  }
  if (!rate || rate.resetAt <= now) {
    otpRateByIp.set(ip, { count: 1, resetAt: now + 60_000 });
  } else {
    rate.count += 1;
  }

  const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
  const phone = sanitizePhone(rawPhone);
  if (!isValidE164(phone)) {
    res.status(400).json({ error: 'Please enter a valid international phone number.' });
    return;
  }

  const existing = store.otps[phone];
  if (existing && now - existing.lastRequestedAt < OTP_COOLDOWN_MS) {
    res.status(429).json({ error: 'Please wait a few seconds before requesting another code.' });
    return;
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const { hash, salt } = hashSecret(code);
  store.otps[phone] = {
    phone,
    codeHash: hash,
    salt,
    expiresAt: now + OTP_TTL_MS,
    attempts: 0,
    lastRequestedAt: now,
  };
  scheduleSave(store);

  const sentLive = await sendSmsViaTwilio(phone, code);
  res.json({
    ok: true,
    phone,
    expiresInSec: Math.floor(OTP_TTL_MS / 1000),
    deliveryMode: sentLive ? 'sms' : 'preview',
    previewCode: sentLive ? undefined : code,
  });
});

app.post('/api/auth/verify-otp', (req, res) => {
  const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.replace(/\D/g, '') : '';
  const countryIso = typeof req.body?.countryIso === 'string' ? req.body.countryIso.slice(0, 4).toUpperCase() : 'US';
  const dialCode = typeof req.body?.dialCode === 'string' ? req.body.dialCode.slice(0, 8) : '+1';

  const phone = sanitizePhone(rawPhone);
  if (!isValidE164(phone) || code.length !== 6) {
    res.status(400).json({ error: 'Enter the 6-digit verification code.' });
    return;
  }

  const otp = store.otps[phone];
  if (!otp) {
    res.status(400).json({ error: 'No verification code requested for this number.' });
    return;
  }
  if (otp.expiresAt < Date.now()) {
    delete store.otps[phone];
    scheduleSave(store);
    res.status(400).json({ error: 'This code has expired. Request a new one.' });
    return;
  }
  if (otp.attempts >= 5) {
    delete store.otps[phone];
    scheduleSave(store);
    res.status(429).json({ error: 'Too many incorrect attempts. Request a new code.' });
    return;
  }

  if (!verifySecret(code, otp.codeHash, otp.salt)) {
    otp.attempts += 1;
    scheduleSave(store);
    res.status(400).json({ error: 'Incorrect verification code. Please try again.' });
    return;
  }

  delete store.otps[phone];

  let user = Object.values(store.users).find((u) => u.phone === phone);
  let isNewUser = false;
  const now = Date.now();
  if (!user) {
    isNewUser = true;
    const id = crypto.randomUUID();
    user = {
      id,
      phone,
      username: null,
      countryIso,
      dialCode,
      displayName: '',
      about: 'Available on SecureChat',
      avatarUrl: null,
      publicKeyJwk: null,
      keyChangedAt: null,
      online: true,
      lastSeen: now,
      hasPin: false,
      pinHash: null,
      pinSalt: null,
      pinFailedAttempts: 0,
      pinLockedUntil: 0,
      hasTwoStepPin: false,
      twoStepPinHash: null,
      twoStepPinSalt: null,
      hasChatLockPin: false,
      chatLockPinHash: null,
      chatLockPinSalt: null,
      blockedUserIds: [],
      settings: {
        theme: 'light',
        language: 'en',
        strictBlurShield: false,
        watermarkEnabled: true,
        biometricLockEnabled: false,
        privacy: { ...DEFAULT_PRIVACY },
      },
      createdAt: now,
    };
    store.users[id] = user;
    ensureStarterChatsForUser(store, id);
  } else if (user.hasTwoStepPin && user.twoStepPinHash && user.twoStepPinSalt) {
    const ticket = crypto.randomBytes(24).toString('base64url');
    pendingTwoStepTickets.set(ticket, { userId: user.id, expiresAt: now + 5 * 60_000, attempts: 0 });
    res.json({ ok: true, requiresTwoStepPin: true, ticket, phone });
    return;
  }

  createSessionAndLogin(req, res, user, isNewUser);
});

app.post('/api/auth/verify-two-step', (req, res) => {
  const ticket = typeof req.body?.ticket === 'string' ? req.body.ticket : '';
  const pin = typeof req.body?.pin === 'string' ? req.body.pin.replace(/\D/g, '') : '';
  const pending = pendingTwoStepTickets.get(ticket);
  if (!pending || pending.expiresAt < Date.now()) {
    pendingTwoStepTickets.delete(ticket);
    res.status(401).json({ error: 'Verification expired. Please sign in again.' });
    return;
  }
  const user = store.users[pending.userId];
  if (!user || !user.twoStepPinHash || !user.twoStepPinSalt) {
    pendingTwoStepTickets.delete(ticket);
    res.status(401).json({ error: 'Account not found.' });
    return;
  }
  if (!verifySecret(pin, user.twoStepPinHash, user.twoStepPinSalt)) {
    pending.attempts += 1;
    if (pending.attempts >= MAX_PIN_ATTEMPTS) {
      pendingTwoStepTickets.delete(ticket);
      res.status(429).json({ error: 'Too many failed attempts. Please request a new OTP.' });
      return;
    }
    res.status(401).json({ error: 'Incorrect two-step verification PIN.' });
    return;
  }
  pendingTwoStepTickets.delete(ticket);
  createSessionAndLogin(req, res, user, false);
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: toPublicUser(req.user!, true), token: req.sessionToken, currentSessionId: req.session!.id });
});

app.post('/api/auth/logout', (req: AuthedRequest, res) => {
  const token = extractToken(req);
  if (token) {
    const hash = hashSessionToken(token);
    const session = store.sessions[hash];
    if (session) {
      const user = store.users[session.userId];
      if (user) {
        user.online = false;
        user.lastSeen = Date.now();
        broadcastPresence(user);
      }
      delete store.sessions[hash];
      scheduleSave(store);
    }
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/sessions', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const currentId = req.session!.id;
  const list = Object.values(store.sessions)
    .filter((s) => s.userId === userId && s.expiresAt > Date.now())
    .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
    .map((s) => ({
      id: s.id,
      deviceLabel: s.deviceLabel,
      ipMasked: s.ipMasked,
      createdAt: s.createdAt,
      lastActiveAt: s.lastActiveAt,
      current: s.id === currentId,
    }));
  const alerts = store.loginAlerts.filter((a) => a.userId === userId).slice(0, 10);
  res.json({ sessions: list, alerts });
});

app.delete('/api/auth/sessions/:sessionId', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const targetId = req.params.sessionId;
  const entry = Object.entries(store.sessions).find(
    ([, s]) => s.userId === userId && s.id === targetId
  );
  if (!entry) {
    res.status(404).json({ error: 'Device session not found.' });
    return;
  }
  const [hash] = entry;
  delete store.sessions[hash];
  scheduleSave(store);
  disconnectSessionSockets(hash);
  res.json({ ok: true });
});

app.put('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const body = req.body ?? {};

  if (typeof body.displayName === 'string') {
    const trimmed = body.displayName.trim().slice(0, 60);
    if (trimmed.length >= 1) user.displayName = trimmed;
  }
  if (typeof body.about === 'string') {
    user.about = body.about.trim().slice(0, 140);
  }
  if (body.username === null || body.username === '') {
    user.username = null;
  } else if (typeof body.username === 'string') {
    const clean = sanitizeUsername(body.username);
    if (!clean) {
      res.status(400).json({ error: 'Username must be 3–24 letters, numbers, or underscores.' });
      return;
    }
    const taken = Object.values(store.users).some((u) => u.id !== user.id && u.username === clean);
    if (taken) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }
    user.username = clean;
  }
  if (
    body.avatarUrl === null ||
    (typeof body.avatarUrl === 'string' &&
      /^(\/api\/media\/[a-f0-9-]{36}|\/src\/assets\/images\/[\w.-]+)$/i.test(body.avatarUrl))
  ) {
    user.avatarUrl = body.avatarUrl;
  }
  if (body.publicKeyJwk && typeof body.publicKeyJwk === 'object' && body.publicKeyJwk.kty === 'EC') {
    const incoming = body.publicKeyJwk as PublicKeyJwk;
    if (user.publicKeyJwk?.x && incoming.x && user.publicKeyJwk.x !== incoming.x) {
      user.keyChangedAt = Date.now();
      for (const chat of Object.values(store.chats)) {
        if (chat.members.includes(user.id)) {
          const sysMsg: MessageRecord = {
            id: crypto.randomUUID(),
            chatId: chat.id,
            senderId: user.id,
            kind: 'system',
            text: `${user.displayName || 'A contact'}'s security code changed. Tap to verify.`,
            status: 'read',
            readBy: chat.members.slice(),
            deliveredTo: chat.members.slice(),
            createdAt: Date.now(),
          };
          store.messages[chat.id] = store.messages[chat.id] ?? [];
          store.messages[chat.id].push(sysMsg);
          broadcastToChat(chat, { type: 'message:new', message: sysMsg });
        }
      }
    }
    user.publicKeyJwk = incoming;
  }

  if (body.settings && typeof body.settings === 'object') {
    const s = body.settings;
    if (s.theme === 'light' || s.theme === 'dark' || s.theme === 'system') user.settings.theme = s.theme;
    if (s.language === 'en' || s.language === 'ur' || s.language === 'ar' || s.language === 'zh') {
      user.settings.language = s.language;
    }
    if (typeof s.strictBlurShield === 'boolean') user.settings.strictBlurShield = s.strictBlurShield;
    if (typeof s.watermarkEnabled === 'boolean') user.settings.watermarkEnabled = s.watermarkEnabled;
    if (typeof s.biometricLockEnabled === 'boolean') user.settings.biometricLockEnabled = s.biometricLockEnabled;
    if (s.privacy && typeof s.privacy === 'object') {
      const p = s.privacy;
      const vis = (v: unknown) => v === 'everyone' || v === 'contacts' || v === 'nobody';
      if (typeof p.readReceipts === 'boolean') user.settings.privacy.readReceipts = p.readReceipts;
      if (vis(p.showOnline)) user.settings.privacy.showOnline = p.showOnline;
      if (vis(p.showLastSeen)) user.settings.privacy.showLastSeen = p.showLastSeen;
      if (typeof p.showTyping === 'boolean') user.settings.privacy.showTyping = p.showTyping;
      if (vis(p.showPhoto)) user.settings.privacy.showPhoto = p.showPhoto;
      if (vis(p.showAbout)) user.settings.privacy.showAbout = p.showAbout;
      if (vis(p.whoCanAddToGroups)) user.settings.privacy.whoCanAddToGroups = p.whoCanAddToGroups;
      if (typeof p.hidePhoneNumber === 'boolean') user.settings.privacy.hidePhoneNumber = p.hidePhoneNumber;
      if (typeof p.globalDisappearingSeconds === 'number' && DISAPPEARING_ALLOWED.has(p.globalDisappearingSeconds)) {
        user.settings.privacy.globalDisappearingSeconds = p.globalDisappearingSeconds;
      }
      if (typeof p.incognitoKeyboard === 'boolean') user.settings.privacy.incognitoKeyboard = p.incognitoKeyboard;
      if (typeof p.stripImageMetadata === 'boolean') user.settings.privacy.stripImageMetadata = p.stripImageMetadata;
      if (typeof p.hideNotificationPreview === 'boolean') user.settings.privacy.hideNotificationPreview = p.hideNotificationPreview;
      if (typeof p.relayCallsViaTurn === 'boolean') user.settings.privacy.relayCallsViaTurn = p.relayCallsViaTurn;
      if (typeof p.autoLockMinutes === 'number' && [-1, 0, 1, 5, 15].includes(p.autoLockMinutes)) {
        user.settings.privacy.autoLockMinutes = p.autoLockMinutes;
      }
    }
  }

  scheduleSave(store);
  const pub = toPublicUser(user, false);
  for (const chat of Object.values(store.chats)) {
    if (chat.members.includes(user.id)) {
      broadcastToChat(chat, { type: 'user:updated', user: pub });
    }
  }
  broadcastPresence(user);
  res.json({ user: toPublicUser(user, true) });
});

app.post('/api/auth/pin', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const action = req.body?.action;
  if (action === 'remove') {
    const currentPin = typeof req.body?.currentPin === 'string' ? req.body.currentPin : '';
    if (user.hasPin && user.pinHash && user.pinSalt && !verifySecret(currentPin, user.pinHash, user.pinSalt)) {
      res.status(400).json({ error: 'Current PIN is incorrect.' });
      return;
    }
    user.hasPin = false;
    user.pinHash = null;
    user.pinSalt = null;
    user.pinFailedAttempts = 0;
    user.pinLockedUntil = 0;
    user.settings.biometricLockEnabled = false;
    scheduleSave(store);
    res.json({ ok: true, hasPin: false });
    return;
  }

  const pin = typeof req.body?.pin === 'string' ? req.body.pin.replace(/\D/g, '') : '';
  if (pin.length < 4 || pin.length > 6) {
    res.status(400).json({ error: 'PIN must be 4 to 6 digits.' });
    return;
  }
  if (user.hasPin && user.pinHash && user.pinSalt) {
    const currentPin = typeof req.body?.currentPin === 'string' ? req.body.currentPin : '';
    if (!verifySecret(currentPin, user.pinHash, user.pinSalt)) {
      res.status(400).json({ error: 'Current PIN is incorrect.' });
      return;
    }
  }
  const { hash, salt } = hashSecret(pin);
  user.pinHash = hash;
  user.pinSalt = salt;
  user.hasPin = true;
  user.pinFailedAttempts = 0;
  user.pinLockedUntil = 0;
  scheduleSave(store);
  res.json({ ok: true, hasPin: true });
});

app.post('/api/auth/verify-pin', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (!user.hasPin || !user.pinHash || !user.pinSalt) {
    res.json({ ok: true });
    return;
  }
  if (user.pinLockedUntil && user.pinLockedUntil > Date.now()) {
    const remainSec = Math.ceil((user.pinLockedUntil - Date.now()) / 1000);
    res.status(429).json({ error: `Locked after too many attempts. Try again in ${remainSec}s.` });
    return;
  }
  const pin = typeof req.body?.pin === 'string' ? req.body.pin.replace(/\D/g, '') : '';
  if (!verifySecret(pin, user.pinHash, user.pinSalt)) {
    user.pinFailedAttempts = (user.pinFailedAttempts ?? 0) + 1;
    if (user.pinFailedAttempts >= MAX_PIN_ATTEMPTS) {
      user.pinLockedUntil = Date.now() + PIN_LOCKOUT_MS;
      user.pinFailedAttempts = 0;
    }
    scheduleSave(store);
    res.status(401).json({ error: 'Incorrect PIN.' });
    return;
  }
  user.pinFailedAttempts = 0;
  user.pinLockedUntil = 0;
  scheduleSave(store);
  res.json({ ok: true });
});

// Two-Step Verification PIN
app.post('/api/auth/two-step-pin', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (req.body?.action === 'remove') {
    const cur = typeof req.body?.currentPin === 'string' ? req.body.currentPin : '';
    if (user.hasTwoStepPin && user.twoStepPinHash && user.twoStepPinSalt && !verifySecret(cur, user.twoStepPinHash, user.twoStepPinSalt)) {
      res.status(400).json({ error: 'Current two-step PIN is incorrect.' });
      return;
    }
    user.hasTwoStepPin = false;
    user.twoStepPinHash = null;
    user.twoStepPinSalt = null;
    scheduleSave(store);
    res.json({ ok: true, hasTwoStepPin: false });
    return;
  }
  const pin = typeof req.body?.pin === 'string' ? req.body.pin.replace(/\D/g, '') : '';
  if (pin.length < 4 || pin.length > 6) {
    res.status(400).json({ error: 'Two-step PIN must be 4 to 6 digits.' });
    return;
  }
  const { hash, salt } = hashSecret(pin);
  user.hasTwoStepPin = true;
  user.twoStepPinHash = hash;
  user.twoStepPinSalt = salt;
  scheduleSave(store);
  res.json({ ok: true, hasTwoStepPin: true });
});

// Separate Hidden/Locked Chat PIN
app.post('/api/auth/chat-lock-pin', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (req.body?.action === 'remove') {
    user.hasChatLockPin = false;
    user.chatLockPinHash = null;
    user.chatLockPinSalt = null;
    scheduleSave(store);
    res.json({ ok: true, hasChatLockPin: false });
    return;
  }
  const pin = typeof req.body?.pin === 'string' ? req.body.pin.replace(/\D/g, '') : '';
  if (pin.length < 4 || pin.length > 6) {
    res.status(400).json({ error: 'Chat lock PIN must be 4 to 6 digits.' });
    return;
  }
  const { hash, salt } = hashSecret(pin);
  user.hasChatLockPin = true;
  user.chatLockPinHash = hash;
  user.chatLockPinSalt = salt;
  scheduleSave(store);
  res.json({ ok: true, hasChatLockPin: true });
});

app.post('/api/auth/verify-chat-lock-pin', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (!user.hasChatLockPin || !user.chatLockPinHash || !user.chatLockPinSalt) {
    res.json({ ok: true });
    return;
  }
  const pin = typeof req.body?.pin === 'string' ? req.body.pin.replace(/\D/g, '') : '';
  if (!verifySecret(pin, user.chatLockPinHash, user.chatLockPinSalt)) {
    res.status(401).json({ error: 'Incorrect chat lock PIN.' });
    return;
  }
  res.json({ ok: true });
});

// Panic button / quick wipe
app.post('/api/auth/panic-wipe', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  for (const [chatId, chat] of Object.entries(store.chats)) {
    if (chat.members.includes(userId)) {
      const list = store.messages[chatId] ?? [];
      for (const msg of list) {
        if (msg.attachment?.id) deleteMediaFileIfExists(msg.attachment.id);
      }
      if (chat.type === 'direct' || chat.members.length <= 2) {
        delete store.messages[chatId];
        delete store.chats[chatId];
      } else {
        chat.members = chat.members.filter((m) => m !== userId);
        chat.admins = chat.admins.filter((m) => m !== userId);
      }
    }
  }
  for (const [hash, s] of Object.entries(store.sessions)) {
    if (s.userId === userId) {
      delete store.sessions[hash];
      disconnectSessionSockets(hash);
    }
  }
  delete store.users[userId];
  scheduleSave(store);
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Contacts, Blocking & Reporting
// ---------------------------------------------------------------------------

app.get('/api/contacts', requireAuth, (req: AuthedRequest, res) => {
  const viewer = req.user!;
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const contacts = Object.values(store.users)
    .filter((u) => u.id !== viewer.id && u.displayName.length > 0)
    .filter((u) => {
      if (!q) return true;
      const pub = toPublicUser(u, false);
      return (
        u.displayName.toLowerCase().includes(q) ||
        (u.username?.toLowerCase().includes(q) ?? false) ||
        (pub.phone !== 'Hidden' && u.phone.toLowerCase().includes(q)) ||
        u.countryIso.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .map((u) => toPublicUser(u, false));
  res.json({ contacts });
});

app.post('/api/contacts/:userId/block', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const targetId = req.params.userId;
  if (!store.users[targetId] || targetId === user.id) {
    res.status(404).json({ error: 'Contact not found.' });
    return;
  }
  const block = Boolean(req.body?.block);
  if (block && !user.blockedUserIds.includes(targetId)) {
    user.blockedUserIds.push(targetId);
  } else if (!block) {
    user.blockedUserIds = user.blockedUserIds.filter((id) => id !== targetId);
  }
  scheduleSave(store);
  res.json({ ok: true, blockedUserIds: user.blockedUserIds });
});

app.post('/api/contacts/:userId/report', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const targetId = req.params.userId;
  if (!store.users[targetId]) {
    res.status(404).json({ error: 'Contact not found.' });
    return;
  }
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : 'Spam or abuse';
  store.reports.push({
    id: crypto.randomUUID(),
    reporterId: user.id,
    targetUserId: targetId,
    chatId: typeof req.body?.chatId === 'string' ? req.body.chatId : null,
    reason,
    createdAt: Date.now(),
  });
  scheduleSave(store);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Chats & Group Admin Controls + Invite Links
// ---------------------------------------------------------------------------

app.get('/api/chats', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  const chats = Object.values(store.chats)
    .filter((c) => c.members.includes(viewerId))
    .sort((a, b) => b.lastMessageAt - a.lastMessageAt)
    .map((c) => serializeChatForUser(c, viewerId));
  res.json({ chats });
});

app.post('/api/chats/clear-all', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  for (const chat of Object.values(store.chats)) {
    if (!chat.members.includes(viewerId)) continue;
    store.messages[chat.id] = [
      {
        id: crypto.randomUUID(),
        chatId: chat.id,
        senderId: viewerId,
        kind: 'system',
        text: 'Chat history cleared.',
        status: 'read',
        readBy: chat.members.slice(),
        deliveredTo: chat.members.slice(),
        createdAt: Date.now(),
      },
    ];
    chat.lastMessageAt = Date.now();
  }
  scheduleSave(store);
  res.json({ ok: true });
});

app.post('/api/chats/direct', requireAuth, (req: AuthedRequest, res) => {
  const viewer = req.user!;
  const peerId = typeof req.body?.peerId === 'string' ? req.body.peerId : '';
  const peer = store.users[peerId];
  if (!peer || peer.id === viewer.id) {
    res.status(404).json({ error: 'Contact not found.' });
    return;
  }

  let chat = Object.values(store.chats).find(
    (c) => c.type === 'direct' && c.members.length === 2 && c.members.includes(viewer.id) && c.members.includes(peerId)
  );
  if (!chat) {
    const now = Date.now();
    const id = crypto.randomUUID();
    const defaultTimer = viewer.settings?.privacy?.globalDisappearingSeconds ?? 0;
    chat = {
      id,
      type: 'direct',
      name: peer.displayName,
      description: '',
      avatarUrl: peer.avatarUrl,
      members: [viewer.id, peerId],
      admins: [viewer.id, peerId],
      inviteCode: null,
      preventMediaSave: false,
      disableCopy: false,
      isLocked: false,
      disappearingSeconds: defaultTimer,
      createdAt: now,
      updatedAt: now,
      lastMessageAt: now,
    };
    store.chats[id] = chat;
    store.messages[id] = [
      {
        id: crypto.randomUUID(),
        chatId: id,
        senderId: viewer.id,
        kind: 'system',
        text: 'Messages, media, and calls are end-to-end encrypted. Screenshots are disabled in SecureChat.',
        status: 'read',
        readBy: [viewer.id, peerId],
        deliveredTo: [viewer.id, peerId],
        createdAt: now,
      },
    ];
    scheduleSave(store);
    sendToUser(peerId, { type: 'chat:updated', chat: serializeChatForUser(chat, peerId) });
  }
  res.json({ chat: serializeChatForUser(chat, viewer.id) });
});

app.post('/api/chats/group', requireAuth, (req: AuthedRequest, res) => {
  const viewer = req.user!;
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 60) : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 180) : '';
  const memberIds = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
  if (name.length < 2) {
    res.status(400).json({ error: 'Group name must be at least 2 characters.' });
    return;
  }

  const uniqueMembers = new Set<string>([viewer.id]);
  for (const id of memberIds) {
    if (typeof id === 'string' && store.users[id]) {
      const target = store.users[id];
      if (target.settings?.privacy?.whoCanAddToGroups === 'nobody') continue;
      uniqueMembers.add(id);
    }
  }
  if (uniqueMembers.size < 2) {
    res.status(400).json({ error: 'Select at least one member who allows group invites.' });
    return;
  }

  const now = Date.now();
  const id = crypto.randomUUID();
  const members = Array.from(uniqueMembers);
  const chat: ChatRecord = {
    id,
    type: 'group',
    name,
    description,
    avatarUrl: null,
    members,
    admins: [viewer.id],
    inviteCode: crypto.randomBytes(6).toString('hex'),
    preventMediaSave: Boolean(req.body?.preventMediaSave),
    disableCopy: Boolean(req.body?.disableCopy),
    isLocked: false,
    disappearingSeconds: DISAPPEARING_ALLOWED.has(Number(req.body?.disappearingSeconds))
      ? Number(req.body.disappearingSeconds)
      : viewer.settings?.privacy?.globalDisappearingSeconds ?? 0,
    createdAt: now,
    updatedAt: now,
    lastMessageAt: now,
  };
  store.chats[id] = chat;
  store.messages[id] = [
    {
      id: crypto.randomUUID(),
      chatId: id,
      senderId: viewer.id,
      kind: 'system',
      text: `${viewer.displayName || 'You'} created encrypted group "${name}".`,
      status: 'read',
      readBy: members,
      deliveredTo: members,
      createdAt: now,
    },
  ];
  scheduleSave(store);

  for (const memberId of members) {
    sendToUser(memberId, { type: 'chat:updated', chat: serializeChatForUser(chat, memberId) });
  }
  res.json({ chat: serializeChatForUser(chat, viewer.id) });
});

app.post('/api/chats/join-invite', requireAuth, (req: AuthedRequest, res) => {
  const viewer = req.user!;
  const code = typeof req.body?.code === 'string' ? req.body.code.trim().toLowerCase() : '';
  const chat = Object.values(store.chats).find(
    (c) => c.type === 'group' && c.inviteCode && c.inviteCode.toLowerCase() === code
  );
  if (!chat) {
    res.status(404).json({ error: 'Invite code is invalid or expired.' });
    return;
  }
  if (!chat.members.includes(viewer.id)) {
    chat.members.push(viewer.id);
    const now = Date.now();
    chat.updatedAt = now;
    chat.lastMessageAt = now;
    const sysMsg: MessageRecord = {
      id: crypto.randomUUID(),
      chatId: chat.id,
      senderId: viewer.id,
      kind: 'system',
      text: `${viewer.displayName || 'A user'} joined via invite link.`,
      status: 'read',
      readBy: chat.members.slice(),
      deliveredTo: chat.members.slice(),
      createdAt: now,
    };
    store.messages[chat.id] = store.messages[chat.id] ?? [];
    store.messages[chat.id].push(sysMsg);
    scheduleSave(store);
    broadcastToChat(chat, { type: 'message:new', message: sysMsg });
    for (const memberId of chat.members) {
      sendToUser(memberId, { type: 'chat:updated', chat: serializeChatForUser(chat, memberId) });
    }
  }
  res.json({ chat: serializeChatForUser(chat, viewer.id) });
});

app.post('/api/chats/:chatId/invite', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  const chat = store.chats[req.params.chatId];
  if (!chat || chat.type !== 'group' || !chat.admins.includes(viewerId)) {
    res.status(403).json({ error: 'Only group admins can manage invite links.' });
    return;
  }
  chat.inviteCode = req.body?.revoke ? null : crypto.randomBytes(6).toString('hex');
  scheduleSave(store);
  res.json({ chat: serializeChatForUser(chat, viewerId) });
});

app.patch('/api/chats/:chatId/settings', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  const chat = store.chats[req.params.chatId];
  if (!chat || !chat.members.includes(viewerId)) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }
  const now = Date.now();
  const notices: string[] = [];

  if (typeof req.body?.preventMediaSave === 'boolean' && req.body.preventMediaSave !== chat.preventMediaSave) {
    chat.preventMediaSave = req.body.preventMediaSave;
    notices.push(
      chat.preventMediaSave
        ? 'Saving, downloading, and forwarding media is now disabled.'
        : 'Saving and forwarding media is now enabled.'
    );
  }
  if (typeof req.body?.disableCopy === 'boolean' && req.body.disableCopy !== chat.disableCopy) {
    chat.disableCopy = req.body.disableCopy;
    notices.push(
      chat.disableCopy ? 'Text selection and copying are now disabled.' : 'Text selection and copying are enabled.'
    );
  }
  if (typeof req.body?.isLocked === 'boolean') {
    chat.isLocked = req.body.isLocked;
  }
  if (typeof req.body?.disappearingSeconds === 'number' && DISAPPEARING_ALLOWED.has(req.body.disappearingSeconds)) {
    if (req.body.disappearingSeconds !== chat.disappearingSeconds) {
      chat.disappearingSeconds = req.body.disappearingSeconds;
      const map: Record<number, string> = {
        0: 'off',
        30: '30 seconds',
        300: '5 minutes',
        3600: '1 hour',
        86400: '24 hours',
        604800: '7 days',
        2592000: '30 days',
      };
      notices.push(`Disappearing messages set to ${map[chat.disappearingSeconds] ?? 'custom'}.`);
    }
  }
  if (chat.type === 'group' && chat.admins.includes(viewerId)) {
    if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 2) {
      chat.name = req.body.name.trim().slice(0, 60);
    }
    if (typeof req.body?.description === 'string') {
      chat.description = req.body.description.trim().slice(0, 180);
    }
  }
  chat.updatedAt = now;

  if (!store.messages[chat.id]) store.messages[chat.id] = [];
  for (const note of notices) {
    const sysMsg: MessageRecord = {
      id: crypto.randomUUID(),
      chatId: chat.id,
      senderId: viewerId,
      kind: 'system',
      text: note,
      status: 'read',
      readBy: chat.members.slice(),
      deliveredTo: chat.members.slice(),
      createdAt: now,
    };
    store.messages[chat.id].push(sysMsg);
    chat.lastMessageAt = now;
    broadcastToChat(chat, { type: 'message:new', message: sysMsg });
  }
  scheduleSave(store);

  for (const memberId of chat.members) {
    sendToUser(memberId, { type: 'chat:updated', chat: serializeChatForUser(chat, memberId) });
  }
  res.json({ chat: serializeChatForUser(chat, viewerId) });
});

app.post('/api/chats/:chatId/members', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  const chat = store.chats[req.params.chatId];
  if (!chat || chat.type !== 'group' || !chat.admins.includes(viewerId)) {
    res.status(403).json({ error: 'Only admins can manage group members.' });
    return;
  }
  const addId = typeof req.body?.userId === 'string' ? req.body.userId : '';
  const target = store.users[addId];
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (target.settings?.privacy?.whoCanAddToGroups === 'nobody') {
    res.status(403).json({ error: 'This user disabled group invitations.' });
    return;
  }
  if (!chat.members.includes(addId)) {
    chat.members.push(addId);
    const now = Date.now();
    chat.updatedAt = now;
    chat.lastMessageAt = now;
    const sysMsg: MessageRecord = {
      id: crypto.randomUUID(),
      chatId: chat.id,
      senderId: viewerId,
      kind: 'system',
      text: `${target.displayName} joined the group.`,
      status: 'read',
      readBy: chat.members.slice(),
      deliveredTo: chat.members.slice(),
      createdAt: now,
    };
    store.messages[chat.id] = store.messages[chat.id] ?? [];
    store.messages[chat.id].push(sysMsg);
    scheduleSave(store);
    broadcastToChat(chat, { type: 'message:new', message: sysMsg });
    for (const memberId of chat.members) {
      sendToUser(memberId, { type: 'chat:updated', chat: serializeChatForUser(chat, memberId) });
    }
  }
  res.json({ chat: serializeChatForUser(chat, viewerId) });
});

app.patch('/api/chats/:chatId/members/:memberId', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  const chat = store.chats[req.params.chatId];
  const memberId = req.params.memberId;
  if (!chat || chat.type !== 'group' || !chat.admins.includes(viewerId)) {
    res.status(403).json({ error: 'Only admins can update member roles.' });
    return;
  }
  if (req.body?.role === 'admin' && chat.members.includes(memberId) && !chat.admins.includes(memberId)) {
    chat.admins.push(memberId);
  } else if (req.body?.role === 'member' && memberId !== viewerId) {
    chat.admins = chat.admins.filter((id) => id !== memberId);
  }
  scheduleSave(store);
  for (const mId of chat.members) {
    sendToUser(mId, { type: 'chat:updated', chat: serializeChatForUser(chat, mId) });
  }
  res.json({ chat: serializeChatForUser(chat, viewerId) });
});

app.delete('/api/chats/:chatId/members/:memberId', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  const chat = store.chats[req.params.chatId];
  const memberId = req.params.memberId;
  if (!chat || chat.type !== 'group' || (!chat.admins.includes(viewerId) && memberId !== viewerId)) {
    res.status(403).json({ error: 'Not allowed to remove this member.' });
    return;
  }
  const removed = store.users[memberId];
  chat.members = chat.members.filter((id) => id !== memberId);
  chat.admins = chat.admins.filter((id) => id !== memberId);
  const now = Date.now();
  chat.updatedAt = now;
  const sysMsg: MessageRecord = {
    id: crypto.randomUUID(),
    chatId: chat.id,
    senderId: viewerId,
    kind: 'system',
    text: `${removed?.displayName ?? 'Member'} left the group.`,
    status: 'read',
    readBy: chat.members.slice(),
    deliveredTo: chat.members.slice(),
    createdAt: now,
  };
  store.messages[chat.id] = store.messages[chat.id] ?? [];
  store.messages[chat.id].push(sysMsg);
  scheduleSave(store);
  broadcastToChat(chat, { type: 'message:new', message: sysMsg });
  for (const mId of chat.members) {
    sendToUser(mId, { type: 'chat:updated', chat: serializeChatForUser(chat, mId) });
  }
  res.json({ chat: serializeChatForUser(chat, viewerId) });
});

// ---------------------------------------------------------------------------
// Messages, Edits, Stars, View-Once & Read Receipts
// ---------------------------------------------------------------------------

app.get('/api/messages/starred', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  const results: Array<MessageRecord & { chatName: string }> = [];
  for (const chat of Object.values(store.chats)) {
    if (!chat.members.includes(viewerId)) continue;
    const msgs = store.messages[chat.id] ?? [];
    for (const msg of msgs) {
      if (!msg.deletedForAll && msg.starredBy?.includes(viewerId)) {
        results.push({ ...msg, chatName: serializeChatForUser(chat, viewerId).name });
      }
    }
  }
  results.sort((a, b) => b.createdAt - a.createdAt);
  res.json({ messages: results.slice(0, 100) });
});

app.get('/api/chats/:chatId/messages', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  const chat = store.chats[req.params.chatId];
  if (!chat || !chat.members.includes(viewerId)) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }
  const now = Date.now();
  const list = (store.messages[chat.id] ?? []).filter((m) => !m.expiresAt || m.expiresAt > now);
  res.json({ messages: list.slice(-250) });
});

app.post('/api/chats/:chatId/messages', requireAuth, (req: AuthedRequest, res) => {
  const viewer = req.user!;
  const chat = store.chats[req.params.chatId];
  if (!chat || !chat.members.includes(viewer.id)) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }

  // Respect block list in direct chats
  if (chat.type === 'direct') {
    const peerId = chat.members.find((id) => id !== viewer.id);
    if (peerId && (viewer.blockedUserIds.includes(peerId) || store.users[peerId]?.blockedUserIds.includes(viewer.id))) {
      res.status(403).json({ error: 'You cannot send messages in a blocked conversation.' });
      return;
    }
  }

  const body = req.body ?? {};
  const kind = ['text', 'image', 'video', 'voice', 'document', 'location'].includes(body.kind) ? body.kind : 'text';
  const text = typeof body.text === 'string' ? body.text.slice(0, 4000) : '';
  const encrypted = body.encrypted && typeof body.encrypted === 'object' ? body.encrypted : null;
  const location =
    kind === 'location' &&
    body.location &&
    typeof body.location.lat === 'number' &&
    typeof body.location.lng === 'number'
      ? {
          lat: Number(body.location.lat.toFixed(6)),
          lng: Number(body.location.lng.toFixed(6)),
          label: typeof body.location.label === 'string' ? body.location.label.slice(0, 80) : undefined,
        }
      : null;

  let attachment = null;
  if (body.attachment && typeof body.attachment === 'object' && isSafeMediaId(body.attachment.id)) {
    const media = store.media[body.attachment.id];
    if (media && media.chatId === chat.id && media.senderId === viewer.id) {
      attachment = {
        id: media.id,
        mimeType: body.attachment.originalMimeType || media.mimeType,
        originalName: media.originalName,
        size: media.size,
        durationSec:
          typeof body.attachment.durationSec === 'number'
            ? Math.max(0, Math.min(3600, body.attachment.durationSec))
            : undefined,
        encryptedBlob: Boolean(body.attachment.encryptedBlob),
        mediaIv: typeof body.attachment.mediaIv === 'string' ? body.attachment.mediaIv : null,
        senderPublicKey: body.attachment.senderPublicKey ?? null,
        peerPublicKey: body.attachment.peerPublicKey ?? null,
      };
    }
  }

  if (!text.trim() && !encrypted && !attachment && !location) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  if (body.forwardedFrom && chat.preventMediaSave) {
    res.status(403).json({ error: 'Forwarding is disabled in this chat.' });
    return;
  }

  const clientId = typeof body.clientId === 'string' && body.clientId.length <= 64 ? body.clientId : null;
  const list = (store.messages[chat.id] = store.messages[chat.id] ?? []);
  if (clientId && list.some((m) => m.id === clientId)) {
    res.json({ message: list.find((m) => m.id === clientId)! });
    return;
  }

  const now = Date.now();
  const onlineRecipients = chat.members.filter((id) => id !== viewer.id && (socketsByUser.get(id)?.size ?? 0) > 0);
  const msg: MessageRecord = {
    id: clientId ?? crypto.randomUUID(),
    chatId: chat.id,
    senderId: viewer.id,
    kind,
    text,
    encrypted,
    attachment,
    location,
    replyToId: typeof body.replyToId === 'string' ? body.replyToId.slice(0, 64) : null,
    replyPreview: typeof body.replyPreview === 'string' ? body.replyPreview.slice(0, 120) : null,
    forwardedFrom: typeof body.forwardedFrom === 'string' ? body.forwardedFrom.slice(0, 60) : null,
    viewOnce: Boolean(body.viewOnce) && ['image', 'video', 'voice'].includes(kind),
    viewedBy: [],
    starredBy: [],
    editedAt: null,
    status: onlineRecipients.length > 0 ? 'delivered' : 'sent',
    readBy: [viewer.id],
    deliveredTo: [viewer.id, ...onlineRecipients],
    expiresAt: chat.disappearingSeconds > 0 ? now + chat.disappearingSeconds * 1000 : null,
    createdAt: now,
  };

  list.push(msg);
  chat.lastMessageAt = now;
  chat.updatedAt = now;
  scheduleSave(store);

  broadcastToChat(chat, { type: 'message:new', message: msg });
  for (const memberId of chat.members) {
    sendToUser(memberId, { type: 'chat:updated', chat: serializeChatForUser(chat, memberId) });
  }
  res.json({ message: msg });
});

app.patch('/api/chats/:chatId/messages/:messageId', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  const chat = store.chats[req.params.chatId];
  if (!chat || !chat.members.includes(viewerId)) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }
  const msg = (store.messages[chat.id] ?? []).find((m) => m.id === req.params.messageId);
  if (!msg || msg.deletedForAll) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }
  if (msg.senderId !== viewerId || msg.kind !== 'text') {
    res.status(403).json({ error: 'Only your text messages can be edited.' });
    return;
  }
  const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 4000) : '';
  const encrypted = req.body?.encrypted && typeof req.body.encrypted === 'object' ? req.body.encrypted : null;
  if (!text && !encrypted) {
    res.status(400).json({ error: 'Message text cannot be empty.' });
    return;
  }
  msg.text = text;
  msg.encrypted = encrypted;
  msg.editedAt = Date.now();
  scheduleSave(store);
  broadcastToChat(chat, { type: 'message:updated', message: msg });
  res.json({ message: msg });
});

app.post('/api/chats/:chatId/messages/:messageId/star', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  const chat = store.chats[req.params.chatId];
  if (!chat || !chat.members.includes(viewerId)) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }
  const msg = (store.messages[chat.id] ?? []).find((m) => m.id === req.params.messageId);
  if (!msg) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }
  msg.starredBy = msg.starredBy ?? [];
  const exists = msg.starredBy.includes(viewerId);
  msg.starredBy = exists ? msg.starredBy.filter((id) => id !== viewerId) : [...msg.starredBy, viewerId];
  scheduleSave(store);
  res.json({ message: msg, starred: !exists });
});

app.post('/api/chats/:chatId/messages/:messageId/view-once', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  const chat = store.chats[req.params.chatId];
  if (!chat || !chat.members.includes(viewerId)) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }
  const msg = (store.messages[chat.id] ?? []).find((m) => m.id === req.params.messageId);
  if (!msg || !msg.viewOnce) {
    res.status(404).json({ error: 'View-once media not found.' });
    return;
  }
  msg.viewedBy = msg.viewedBy ?? [];
  if (!msg.viewedBy.includes(viewerId)) {
    msg.viewedBy.push(viewerId);
  }
  // Once consumed by a recipient (or when closed), delete the stored blob immediately
  if (viewerId !== msg.senderId && req.body?.consume === true && msg.attachment?.id) {
    deleteMediaFileIfExists(msg.attachment.id);
    msg.attachment = null;
  }
  scheduleSave(store);
  broadcastToChat(chat, { type: 'message:updated', message: msg });
  res.json({ message: msg });
});

app.post('/api/chats/:chatId/read', requireAuth, (req: AuthedRequest, res) => {
  const viewer = req.user!;
  const chat = store.chats[req.params.chatId];
  if (!chat || !chat.members.includes(viewer.id)) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }
  // Honor read-receipt privacy toggle
  const allowReceipts = viewer.settings?.privacy?.readReceipts !== false;
  const list = store.messages[chat.id] ?? [];
  const updatedIds: string[] = [];
  for (const msg of list) {
    if (msg.senderId !== viewer.id && msg.kind !== 'system') {
      if (!msg.deliveredTo.includes(viewer.id)) msg.deliveredTo.push(viewer.id);
      if (!msg.readBy.includes(viewer.id)) {
        msg.readBy.push(viewer.id);
        if (allowReceipts) {
          msg.status = 'read';
          updatedIds.push(msg.id);
        }
      }
    }
  }
  if (updatedIds.length > 0) {
    scheduleSave(store);
    broadcastToChat(chat, {
      type: 'message:status',
      chatId: chat.id,
      messageIds: updatedIds,
      status: 'read',
      byUserId: viewer.id,
    });
  }
  res.json({ ok: true, count: updatedIds.length });
});

app.delete('/api/chats/:chatId/messages/:messageId', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  const chat = store.chats[req.params.chatId];
  if (!chat || !chat.members.includes(viewerId)) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }
  const list = store.messages[chat.id] ?? [];
  const msg = list.find((m) => m.id === req.params.messageId);
  if (!msg) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }
  if (msg.senderId !== viewerId) {
    res.status(403).json({ error: 'Only the sender can delete this message for everyone.' });
    return;
  }
  if (msg.attachment?.id) deleteMediaFileIfExists(msg.attachment.id);
  msg.deletedForAll = true;
  msg.text = '';
  msg.encrypted = null;
  msg.attachment = null;
  msg.location = null;
  scheduleSave(store);
  broadcastToChat(chat, { type: 'message:deleted', chatId: chat.id, messageId: msg.id });
  res.json({ ok: true });
});

app.get('/api/chats/:chatId/media', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  const chat = store.chats[req.params.chatId];
  if (!chat || !chat.members.includes(viewerId)) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }
  const now = Date.now();
  const items = (store.messages[chat.id] ?? [])
    .filter((m) => !m.deletedForAll && !m.viewOnce && m.attachment && (!m.expiresAt || m.expiresAt > now))
    .map((m) => ({
      messageId: m.id,
      kind: m.kind,
      createdAt: m.createdAt,
      senderId: m.senderId,
      attachment: m.attachment,
    }))
    .reverse();
  res.json({ items });
});

// ---------------------------------------------------------------------------
// Media Upload & Authenticated Serving
// ---------------------------------------------------------------------------

app.post('/api/media/upload', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  const chatId = String(req.headers['x-chat-id'] ?? '');
  const purpose = String(req.headers['x-purpose'] ?? 'chat');
  const encryptedBlob = req.headers['x-encrypted'] === '1';
  const rawName = decodeURIComponent(String(req.headers['x-filename'] ?? 'file'))
    .replace(/[^\w.\-\s()]/g, '_')
    .slice(0, 120);
  const rawMime = String(req.headers['x-mime-type'] ?? req.headers['content-type'] ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();

  if (!ALLOWED_MEDIA_MIME.has(rawMime)) {
    res.status(400).json({ error: 'Unsupported file type.' });
    return;
  }
  if (purpose !== 'avatar') {
    const chat = store.chats[chatId];
    if (!chat || !chat.members.includes(viewerId)) {
      res.status(403).json({ error: 'Not authorized to upload to this chat.' });
      return;
    }
  }
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    res.status(400).json({ error: 'Empty upload.' });
    return;
  }

  const id = crypto.randomUUID();
  const ext = encryptedBlob ? '.enc' : path.extname(rawName).slice(0, 10).replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
  const storedFilename = `${id}${ext}`;
  const fullPath = resolveUploadPath(storedFilename);
  if (!fullPath) {
    res.status(400).json({ error: 'Invalid upload destination.' });
    return;
  }

  fs.writeFileSync(fullPath, req.body);

  const rec: MediaRecord = {
    id,
    chatId: purpose === 'avatar' ? 'avatar' : chatId,
    senderId: viewerId,
    storedFilename,
    originalName: rawName || `attachment${ext}`,
    mimeType: encryptedBlob ? 'application/octet-stream' : rawMime,
    size: req.body.length,
    encryptedBlob,
    createdAt: Date.now(),
  };
  store.media[id] = rec;
  scheduleSave(store);

  res.json({
    media: {
      id: rec.id,
      mimeType: rawMime,
      originalName: rec.originalName,
      size: rec.size,
      encryptedBlob,
      url: `/api/media/${rec.id}`,
    },
  });
});

app.get('/api/media/:mediaId', requireAuth, (req: AuthedRequest, res) => {
  const viewerId = req.user!.id;
  const mediaId = req.params.mediaId;
  if (!isSafeMediaId(mediaId)) {
    res.status(400).json({ error: 'Invalid media ID.' });
    return;
  }
  const rec = store.media[mediaId];
  if (!rec) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  let preventSave = false;
  if (rec.chatId !== 'avatar') {
    const chat = store.chats[rec.chatId];
    if (!chat || !chat.members.includes(viewerId)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    preventSave = chat.preventMediaSave;
  }
  const fullPath = resolveUploadPath(rec.storedFilename);
  if (!fullPath || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'File missing.' });
    return;
  }

  res.setHeader('Content-Type', rec.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', preventSave || rec.encryptedBlob ? 'private, no-store, no-cache' : 'private, max-age=3600');
  const safeDispositionName = rec.originalName.replace(/["\\\r\n]/g, '_');
  const disposition = INLINE_SAFE_MIME.has(rec.mimeType) || req.query.inline === '1' ? 'inline' : 'attachment';
  res.setHeader('Content-Disposition', `${disposition}; filename="${safeDispositionName}"`);
  fs.createReadStream(fullPath).pipe(res);
});

// ---------------------------------------------------------------------------
// HTTP Server + WebSocket Real-Time Engine, Capture Alerts & WebRTC Signaling
// ---------------------------------------------------------------------------

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function attachSocketToUser(ws: WebSocket, userId: string, tokenHash: string): void {
  const existingUserId = userBySocket.get(ws);
  if (existingUserId === userId) return;
  userBySocket.set(ws, userId);
  sessionHashBySocket.set(ws, tokenHash);

  let set = socketsByUser.get(userId);
  if (!set) {
    set = new Set();
    socketsByUser.set(userId, set);
  }
  set.add(ws);

  const user = store.users[userId];
  if (user) {
    user.online = true;
    user.lastSeen = Date.now();
    scheduleSave(store);
    broadcastPresence(user);
  }

  for (const chat of Object.values(store.chats)) {
    if (!chat.members.includes(userId)) continue;
    const list = store.messages[chat.id] ?? [];
    const deliveredIds: string[] = [];
    for (const msg of list) {
      if (msg.senderId !== userId && msg.kind !== 'system' && !msg.deliveredTo.includes(userId)) {
        msg.deliveredTo.push(userId);
        if (msg.status === 'sent') msg.status = 'delivered';
        deliveredIds.push(msg.id);
      }
    }
    if (deliveredIds.length > 0) {
      scheduleSave(store);
      broadcastToChat(
        chat,
        { type: 'message:status', chatId: chat.id, messageIds: deliveredIds, status: 'delivered', byUserId: userId },
        userId
      );
    }
  }

  ws.send(JSON.stringify({ type: 'auth:ok', userId }));
}

wss.on('connection', (ws, req) => {
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME] ?? null;
  const found = getSessionFromToken(cookieToken);
  if (found && cookieToken) {
    attachSocketToUser(ws, found.user.id, hashSessionToken(cookieToken));
  }

  ws.on('message', (raw) => {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(String(raw));
    } catch {
      return;
    }

    const type = String(data.type ?? '');
    if (type === 'auth') {
      const token = typeof data.token === 'string' ? data.token : null;
      const hit = getSessionFromToken(token);
      if (hit && token) {
        attachSocketToUser(ws, hit.user.id, hashSessionToken(token));
      } else {
        ws.send(JSON.stringify({ type: 'auth:error' }));
      }
      return;
    }

    if (type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
      return;
    }

    const userId = userBySocket.get(ws);
    if (!userId) {
      ws.send(JSON.stringify({ type: 'auth:error' }));
      return;
    }

    const senderUser = store.users[userId];

    // Typing indicators (honor privacy setting)
    if (type === 'typing:start' || type === 'typing:stop') {
      if (senderUser?.settings?.privacy?.showTyping === false) return;
      const chatId = typeof data.chatId === 'string' ? data.chatId : '';
      const chat = store.chats[chatId];
      if (!chat || !chat.members.includes(userId)) return;
      broadcastToChat(chat, { type, chatId, userId }, userId);
      return;
    }

    // Notify other participants if a screenshot / capture attempt is detected
    if (type === 'security:capture-attempt') {
      const chatId = typeof data.chatId === 'string' ? data.chatId : '';
      const chat = store.chats[chatId];
      if (!chat || !chat.members.includes(userId)) return;
      const sysMsg: MessageRecord = {
        id: crypto.randomUUID(),
        chatId: chat.id,
        senderId: userId,
        kind: 'system',
        text: `${senderUser?.displayName || 'A participant'} attempted a screenshot. Content was blocked.`,
        status: 'read',
        readBy: chat.members.slice(),
        deliveredTo: chat.members.slice(),
        createdAt: Date.now(),
      };
      store.messages[chat.id] = store.messages[chat.id] ?? [];
      store.messages[chat.id].push(sysMsg);
      scheduleSave(store);
      broadcastToChat(chat, { type: 'message:new', message: sysMsg });
      broadcastToChat(chat, {
        type: 'security:capture-alert',
        chatId: chat.id,
        byName: senderUser?.displayName || 'A participant',
      });
      return;
    }

    // WebRTC 1:1 and group call signaling relay + dual-user capture warning
    if (
      type === 'call:invite' ||
      type === 'call:ringing' ||
      type === 'call:accept' ||
      type === 'call:decline' ||
      type === 'call:busy' ||
      type === 'call:end' ||
      type === 'call:capture-warning' ||
      type === 'webrtc:offer' ||
      type === 'webrtc:answer' ||
      type === 'webrtc:ice-candidate'
    ) {
      const targetUserId = typeof data.targetUserId === 'string' ? data.targetUserId : '';
      const targetIds = Array.isArray(data.targetUserIds)
        ? (data.targetUserIds as unknown[]).filter((x): x is string => typeof x === 'string')
        : targetUserId
          ? [targetUserId]
          : [];
      for (const tid of targetIds) {
        if (!store.users[tid]) continue;
        sendToUser(tid, {
          ...data,
          fromUserId: userId,
          fromUser: senderUser ? toPublicUser(senderUser, false) : undefined,
        });
      }
    }
  });

  ws.on('close', () => {
    const userId = userBySocket.get(ws);
    if (!userId) return;
    const set = socketsByUser.get(userId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) {
        socketsByUser.delete(userId);
        const user = store.users[userId];
        if (user && !user.isDirectorySample) {
          user.online = false;
          user.lastSeen = Date.now();
          scheduleSave(store);
          broadcastPresence(user);
        }
      }
    }
  });
});

// Disappearing message sweeper (runs every 15s)
setInterval(() => {
  const now = Date.now();
  let changed = false;
  for (const chat of Object.values(store.chats)) {
    const list = store.messages[chat.id];
    if (!list || list.length === 0) continue;
    const expiredIds: string[] = [];
    const remaining = list.filter((m) => {
      if (m.expiresAt && m.expiresAt <= now) {
        if (m.attachment?.id) deleteMediaFileIfExists(m.attachment.id);
        expiredIds.push(m.id);
        return false;
      }
      return true;
    });
    if (expiredIds.length > 0) {
      store.messages[chat.id] = remaining;
      changed = true;
      for (const messageId of expiredIds) {
        broadcastToChat(chat, { type: 'message:deleted', chatId: chat.id, messageId, reason: 'expired' });
      }
    }
  }
  if (changed) scheduleSave(store);
}, 15_000);

async function start(): Promise<void> {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SecureChat server running on http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start SecureChat server:', err);
  process.exit(1);
});
