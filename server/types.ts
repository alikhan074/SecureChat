export type MessageKind = 'text' | 'image' | 'video' | 'voice' | 'document' | 'location' | 'system';

export type MessageStatus = 'sent' | 'delivered' | 'read';

export type ThemePreference = 'light' | 'dark' | 'system';

export type LanguageCode = 'en' | 'ur' | 'ar' | 'zh';

export type VisibilityLevel = 'everyone' | 'contacts' | 'nobody';

export interface PublicKeyJwk {
  kty: string;
  crv?: string;
  x?: string;
  y?: string;
  ext?: boolean;
  key_ops?: string[];
}

export interface PrivacyControls {
  readReceipts: boolean;
  showOnline: VisibilityLevel;
  showLastSeen: VisibilityLevel;
  showTyping: boolean;
  showPhoto: VisibilityLevel;
  showAbout: VisibilityLevel;
  whoCanAddToGroups: VisibilityLevel;
  hidePhoneNumber: boolean;
  globalDisappearingSeconds: number;
  incognitoKeyboard: boolean;
  stripImageMetadata: boolean;
  hideNotificationPreview: boolean;
  relayCallsViaTurn: boolean;
  autoLockMinutes: number; // 0 = immediate/manual, 1, 5, 15, -1 = off
}

export interface UserSettings {
  theme: ThemePreference;
  language: LanguageCode;
  strictBlurShield: boolean;
  watermarkEnabled: boolean;
  biometricLockEnabled: boolean;
  privacy: PrivacyControls;
}

export interface UserRecord {
  id: string;
  phone: string;
  username: string | null;
  countryIso: string;
  dialCode: string;
  displayName: string;
  about: string;
  avatarUrl: string | null;
  publicKeyJwk: PublicKeyJwk | null;
  keyChangedAt?: number | null;
  online: boolean;
  lastSeen: number;
  hasPin: boolean;
  pinHash: string | null;
  pinSalt: string | null;
  pinFailedAttempts: number;
  pinLockedUntil: number;
  hasTwoStepPin: boolean;
  twoStepPinHash: string | null;
  twoStepPinSalt: string | null;
  hasChatLockPin: boolean;
  chatLockPinHash: string | null;
  chatLockPinSalt: string | null;
  blockedUserIds: string[];
  settings: UserSettings;
  isDirectorySample?: boolean;
  createdAt: number;
}

export interface PublicUser {
  id: string;
  phone: string; // masked or empty when viewer isn't allowed and hidePhoneNumber is true
  username: string | null;
  countryIso: string;
  dialCode: string;
  displayName: string;
  about: string;
  avatarUrl: string | null;
  publicKeyJwk: PublicKeyJwk | null;
  keyChangedAt?: number | null;
  online: boolean;
  lastSeen: number | null;
  hasPin?: boolean;
  hasTwoStepPin?: boolean;
  hasChatLockPin?: boolean;
  blockedUserIds?: string[];
  settings?: UserSettings;
  isDirectorySample?: boolean;
  createdAt: number;
}

export interface SessionRecord {
  id: string;
  tokenHash: string;
  userId: string;
  deviceLabel: string;
  userAgent: string;
  ipMasked: string;
  createdAt: number;
  lastActiveAt: number;
  expiresAt: number;
}

export interface OtpRecord {
  phone: string;
  codeHash: string;
  salt: string;
  expiresAt: number;
  attempts: number;
  lastRequestedAt: number;
  verifiedForTwoStep?: boolean;
}

export interface EncryptedEnvelope {
  algorithm: 'AES-256-GCM';
  iv: string;
  ciphertext: string;
  senderPublicKey?: PublicKeyJwk | null;
  peerPublicKey?: PublicKeyJwk | null;
  mediaIv?: string | null;
  keyScope?: 'direct-ecdh' | 'group-shared' | 'sample';
}

export interface MediaAttachment {
  id: string;
  mimeType: string;
  originalName: string;
  size: number;
  durationSec?: number;
  encryptedBlob?: boolean;
  mediaIv?: string | null;
  senderPublicKey?: PublicKeyJwk | null;
  peerPublicKey?: PublicKeyJwk | null;
}

export interface LocationPayload {
  lat: number;
  lng: number;
  label?: string;
}

export interface MessageRecord {
  id: string;
  chatId: string;
  senderId: string;
  kind: MessageKind;
  text: string;
  encrypted?: EncryptedEnvelope | null;
  attachment?: MediaAttachment | null;
  location?: LocationPayload | null;
  replyToId?: string | null;
  replyPreview?: string | null;
  forwardedFrom?: string | null;
  viewOnce?: boolean;
  viewedBy?: string[];
  starredBy?: string[];
  editedAt?: number | null;
  status: MessageStatus;
  readBy: string[];
  deliveredTo: string[];
  expiresAt?: number | null;
  deletedForAll?: boolean;
  createdAt: number;
}

export interface ChatRecord {
  id: string;
  type: 'direct' | 'group';
  name: string;
  description: string;
  avatarUrl: string | null;
  members: string[];
  admins: string[];
  inviteCode?: string | null;
  preventMediaSave: boolean;
  disableCopy: boolean;
  isLocked: boolean;
  disappearingSeconds: number; // 0 = off
  createdAt: number;
  updatedAt: number;
  lastMessageAt: number;
}

export interface MediaRecord {
  id: string;
  chatId: string;
  senderId: string;
  storedFilename: string;
  originalName: string;
  mimeType: string;
  size: number;
  encryptedBlob?: boolean;
  durationSec?: number;
  createdAt: number;
}

export interface ReportRecord {
  id: string;
  reporterId: string;
  targetUserId: string;
  chatId?: string | null;
  reason: string;
  createdAt: number;
}

export interface LoginAlertRecord {
  id: string;
  userId: string;
  deviceLabel: string;
  ipMasked: string;
  createdAt: number;
}

export interface StoreSchema {
  version: number;
  seeded: boolean;
  users: Record<string, UserRecord>;
  sessions: Record<string, SessionRecord>;
  otps: Record<string, OtpRecord>;
  chats: Record<string, ChatRecord>;
  messages: Record<string, MessageRecord[]>;
  media: Record<string, MediaRecord>;
  reports: ReportRecord[];
  loginAlerts: LoginAlertRecord[];
}
