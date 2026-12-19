import type {
  ActiveSession,
  Chat,
  LoginAlert,
  Message,
  PublicKeyJwk,
  User,
  UserSettings,
} from '../types.ts';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'securechat-app',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }
  if (options.body && !(options.body instanceof ArrayBuffer) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) msg = json.error;
    } catch {
      // Fallback
    }
    throw new ApiError(msg, res.status);
  }
  return (await res.json()) as T;
}

export const api = {
  requestOtp(phone: string) {
    return request<{
      ok: boolean;
      phone: string;
      expiresInSec: number;
      deliveryMode: 'sms' | 'preview';
      previewCode?: string;
    }>('/api/auth/request-otp', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  },

  verifyOtp(payload: { phone: string; code: string; countryIso: string; dialCode: string }) {
    return request<{
      ok: boolean;
      isNewUser?: boolean;
      requiresTwoStepPin?: boolean;
      ticket?: string;
      token?: string;
      user?: User;
    }>('/api/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  verifyTwoStep(payload: { ticket: string; pin: string }) {
    return request<{ ok: boolean; isNewUser: boolean; token: string; user: User }>('/api/auth/verify-two-step', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  me() {
    return request<{ user: User; token?: string; currentSessionId?: string }>('/api/auth/me');
  },

  logout() {
    return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  getSessions() {
    return request<{ sessions: ActiveSession[]; alerts: LoginAlert[] }>('/api/auth/sessions');
  },

  revokeSession(sessionId: string) {
    return request<{ ok: boolean }>(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    });
  },

  updateProfile(payload: {
    displayName?: string;
    username?: string | null;
    about?: string;
    avatarUrl?: string | null;
    publicKeyJwk?: PublicKeyJwk | null;
    settings?: Partial<UserSettings> & { privacy?: Partial<UserSettings['privacy']> };
  }) {
    return request<{ user: User }>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  updatePin(payload: { action: 'set' | 'remove'; pin?: string; currentPin?: string }) {
    return request<{ ok: boolean; hasPin: boolean }>('/api/auth/pin', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  verifyPin(pin: string) {
    return request<{ ok: boolean }>('/api/auth/verify-pin', {
      method: 'POST',
      body: JSON.stringify({ pin }),
    });
  },

  updateTwoStepPin(payload: { action: 'set' | 'remove'; pin?: string; currentPin?: string }) {
    return request<{ ok: boolean; hasTwoStepPin: boolean }>('/api/auth/two-step-pin', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateChatLockPin(payload: { action: 'set' | 'remove'; pin?: string }) {
    return request<{ ok: boolean; hasChatLockPin: boolean }>('/api/auth/chat-lock-pin', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  verifyChatLockPin(pin: string) {
    return request<{ ok: boolean }>('/api/auth/verify-chat-lock-pin', {
      method: 'POST',
      body: JSON.stringify({ pin }),
    });
  },

  panicWipe() {
    return request<{ ok: boolean }>('/api/auth/panic-wipe', { method: 'POST' });
  },

  getContacts(q = '') {
    return request<{ contacts: User[] }>(`/api/contacts?q=${encodeURIComponent(q)}`);
  },

  blockUser(userId: string, block: boolean) {
    return request<{ ok: boolean; blockedUserIds: string[] }>(
      `/api/contacts/${encodeURIComponent(userId)}/block`,
      { method: 'POST', body: JSON.stringify({ block }) }
    );
  },

  reportUser(userId: string, reason: string, chatId?: string) {
    return request<{ ok: boolean }>(`/api/contacts/${encodeURIComponent(userId)}/report`, {
      method: 'POST',
      body: JSON.stringify({ reason, chatId }),
    });
  },

  getChats() {
    return request<{ chats: Chat[] }>('/api/chats');
  },

  clearAllChats() {
    return request<{ ok: boolean }>('/api/chats/clear-all', { method: 'POST' });
  },

  openDirectChat(peerId: string) {
    return request<{ chat: Chat }>('/api/chats/direct', {
      method: 'POST',
      body: JSON.stringify({ peerId }),
    });
  },

  createGroup(payload: {
    name: string;
    description?: string;
    memberIds: string[];
    preventMediaSave?: boolean;
    disableCopy?: boolean;
    disappearingSeconds?: number;
  }) {
    return request<{ chat: Chat }>('/api/chats/group', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  joinByInvite(code: string) {
    return request<{ chat: Chat }>('/api/chats/join-invite', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
  },

  manageInvite(chatId: string, revoke = false) {
    return request<{ chat: Chat }>(`/api/chats/${encodeURIComponent(chatId)}/invite`, {
      method: 'POST',
      body: JSON.stringify({ revoke }),
    });
  },

  updateChatSettings(
    chatId: string,
    payload: {
      preventMediaSave?: boolean;
      disableCopy?: boolean;
      isLocked?: boolean;
      disappearingSeconds?: number;
      name?: string;
      description?: string;
    }
  ) {
    return request<{ chat: Chat }>(`/api/chats/${encodeURIComponent(chatId)}/settings`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  addGroupMember(chatId: string, userId: string) {
    return request<{ chat: Chat }>(`/api/chats/${encodeURIComponent(chatId)}/members`, {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
  },

  updateMemberRole(chatId: string, memberId: string, role: 'admin' | 'member') {
    return request<{ chat: Chat }>(
      `/api/chats/${encodeURIComponent(chatId)}/members/${encodeURIComponent(memberId)}`,
      { method: 'PATCH', body: JSON.stringify({ role }) }
    );
  },

  removeGroupMember(chatId: string, memberId: string) {
    return request<{ chat: Chat }>(
      `/api/chats/${encodeURIComponent(chatId)}/members/${encodeURIComponent(memberId)}`,
      { method: 'DELETE' }
    );
  },

  getMessages(chatId: string) {
    return request<{ messages: Message[] }>(`/api/chats/${encodeURIComponent(chatId)}/messages`);
  },

  getStarredMessages() {
    return request<{ messages: Array<Message & { chatName: string }> }>('/api/messages/starred');
  },

  sendMessage(chatId: string, payload: Record<string, unknown>) {
    return request<{ message: Message }>(`/api/chats/${encodeURIComponent(chatId)}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  editMessage(chatId: string, messageId: string, payload: Record<string, unknown>) {
    return request<{ message: Message }>(
      `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    );
  },

  toggleStar(chatId: string, messageId: string) {
    return request<{ message: Message; starred: boolean }>(
      `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}/star`,
      { method: 'POST' }
    );
  },

  consumeViewOnce(chatId: string, messageId: string, consume = false) {
    return request<{ message: Message }>(
      `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}/view-once`,
      { method: 'POST', body: JSON.stringify({ consume }) }
    );
  },

  markRead(chatId: string) {
    return request<{ ok: boolean; count: number }>(`/api/chats/${encodeURIComponent(chatId)}/read`, {
      method: 'POST',
    });
  },

  deleteMessage(chatId: string, messageId: string) {
    return request<{ ok: boolean }>(
      `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}`,
      { method: 'DELETE' }
    );
  },

  getChatMedia(chatId: string) {
    return request<{
      items: Array<{
        messageId: string;
        kind: string;
        createdAt: number;
        senderId: string;
        attachment: { id: string; mimeType: string; originalName: string; size: number; durationSec?: number; encryptedBlob?: boolean };
      }>;
    }>(`/api/chats/${encodeURIComponent(chatId)}/media`);
  },

  async uploadMedia(
    file: Blob,
    filename: string,
    mimeType: string,
    opts: { chatId?: string; purpose?: 'chat' | 'avatar'; encrypted?: boolean }
  ) {
    const buffer = await file.arrayBuffer();
    const res = await request<{
      media: { id: string; mimeType: string; originalName: string; size: number; encryptedBlob?: boolean; url: string };
    }>('/api/media/upload', {
      method: 'POST',
      headers: {
        'Content-Type': opts.encrypted ? 'application/octet-stream' : mimeType || 'application/octet-stream',
        'X-Chat-Id': opts.chatId ?? '',
        'X-Purpose': opts.purpose ?? 'chat',
        'X-Encrypted': opts.encrypted ? '1' : '0',
        'X-Filename': encodeURIComponent(filename),
        'X-Mime-Type': mimeType,
      },
      body: buffer,
    });
    return res.media;
  },

  async fetchMediaArrayBuffer(mediaId: string): Promise<ArrayBuffer> {
    const headers: Record<string, string> = { 'X-Requested-With': 'securechat-app' };
    if (memoryToken) headers.Authorization = `Bearer ${memoryToken}`;
    const res = await fetch(`/api/media/${encodeURIComponent(mediaId)}`, {
      headers,
      credentials: 'include',
    });
    if (!res.ok) throw new ApiError('Media unavailable', res.status);
    return res.arrayBuffer();
  },
};
