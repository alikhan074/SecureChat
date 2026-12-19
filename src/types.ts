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
  autoLockMinutes: number;
}

export interface UserSettings {
  theme: ThemePreference;
  language: LanguageCode;
  strictBlurShield: boolean;
  watermarkEnabled: boolean;
  biometricLockEnabled: boolean;
  privacy: PrivacyControls;
}

export interface User {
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
  lastSeen: number | null;
  hasPin?: boolean;
  hasTwoStepPin?: boolean;
  hasChatLockPin?: boolean;
  blockedUserIds?: string[];
  settings?: UserSettings;
  isDirectorySample?: boolean;
  createdAt: number;
}

export interface EncryptedEnvelope {
  algorithm: 'AES-256-GCM';
  iv: string;
  ciphertext: string;
  senderPublicKey?: PublicKeyJwk | null;
  peerPublicKey?: PublicKeyJwk | null;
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

export interface Message {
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

export interface Chat {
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
  disappearingSeconds: number;
  createdAt: number;
  updatedAt: number;
  lastMessageAt: number;
  participants: User[];
  peer: User | null;
  lastMessage: Message | null;
  unreadCount: number;
}

export interface CallSession {
  callId: string;
  mode: 'audio' | 'video';
  direction: 'outgoing' | 'incoming';
  peer: User;
  groupPeers?: User[];
  isGroup?: boolean;
  chatId: string;
  state: 'ringing' | 'connecting' | 'connected' | 'ended';
}

export interface ActiveSession {
  id: string;
  deviceLabel: string;
  ipMasked: string;
  createdAt: number;
  lastActiveAt: number;
  current: boolean;
}

export interface LoginAlert {
  id: string;
  deviceLabel: string;
  ipMasked: string;
  createdAt: number;
}
