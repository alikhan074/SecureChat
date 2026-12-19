import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Fingerprint,
  Globe2,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
} from 'lucide-react';
import { formatPhoneDisplay } from '../data/countries.ts';
import type { Language, Translations } from '../i18n/translations.ts';
import { api } from '../lib/api.ts';
import { stripImageMetadata } from '../lib/crypto.ts';
import type {
  ActiveSession,
  LoginAlert,
  PrivacyControls,
  ThemePreference,
  User,
  UserSettings,
  VisibilityLevel,
} from '../types.ts';
import { Avatar } from './Avatar.tsx';

interface SettingsViewProps {
  t: Translations;
  user: User;
  settings: UserSettings;
  onUserUpdated: (user: User) => void;
  onSettingsChange: (patch: Partial<UserSettings> & { privacy?: Partial<PrivacyControls> }) => Promise<void>;
  onChatsCleared: () => void;
  onLockNow: () => void;
  onPanicWipe: () => Promise<void>;
  onLogout: () => Promise<void>;
}

const LANG_OPTIONS: Array<{ id: Language; label: string }> = [
  { id: 'en', label: 'English' },
  { id: 'ur', label: 'اردو' },
  { id: 'ar', label: 'العربية' },
  { id: 'zh', label: '中文' },
];

const VISIBILITY_OPTIONS: Array<{ id: VisibilityLevel; label: string }> = [
  { id: 'everyone', label: 'Everyone' },
  { id: 'contacts', label: 'Contacts' },
  { id: 'nobody', label: 'Nobody' },
];

const DISAPPEARING_OPTIONS = [
  { sec: 0, label: 'Off' },
  { sec: 3600, label: '1h' },
  { sec: 86400, label: '24h' },
  { sec: 604800, label: '7d' },
  { sec: 2592000, label: '30d' },
];

const AUTO_LOCK_OPTIONS = [
  { min: -1, label: 'Never' },
  { min: 0, label: 'Instant' },
  { min: 1, label: '1 min' },
  { min: 5, label: '5 min' },
  { min: 15, label: '15 min' },
];

const FOLDER_STRUCTURE = `server.ts                    # Express + WebSocket (/ws) + static SPA server
server/
  types.ts                   # Shared v2 schema & privacy types
  store.ts                   # JSON persistence, scrypt hashing, visibility filters
src/
  i18n/translations.ts       # en, ur (RTL), ar (RTL), zh dictionaries
  data/countries.ts          # 190+ country codes & E.164 formatting
  lib/crypto.ts              # ECDH P-256 + HKDF + AES-256-GCM, EXIF strip, wipe
  lib/api.ts                 # Cookie + Bearer API client
  lib/ws.ts                  # Reconnecting WebSocket signaling client
  components/
    SecurityShield.tsx       # Capture shortcut guard, logo curtain, watermark
    CallModal.tsx            # DTLS-SRTP WebRTC, TURN toggle, group calls
    ChatList.tsx / ChatView.tsx / MessageBubble.tsx / MessageComposer.tsx
    ChatInfoDrawer.tsx       # QR safety number, locks, invites, block/report
    SettingsView.tsx         # Privacy, 2FA, Chat Lock PIN, sessions, Panic Wipe`;

const ANDROID_SNIPPET = `// Android (Kotlin) — MainActivity.kt (Screenshot block + Hardware Keystore)
override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.setFlags(
        WindowManager.LayoutParams.FLAG_SECURE,
        WindowManager.LayoutParams.FLAG_SECURE
    )
}
// Key storage: AndroidKeyStore (AES/GCM/NoPadding + StrongBox when available)
// Local DB: SQLCipher (net.zetetic:sqlcipher-android)
// Integrity: Google Play Integrity API + RootBeer root/emulator detection
// Cert pinning: OkHttp CertificatePinner + TLS 1.3 only`;

const IOS_SNIPPET = `// iOS (Swift) — SceneDelegate.swift (Recording blank + Screenshot shield)
NotificationCenter.default.addObserver(
    forName: UIScreen.capturedDidChangeNotification,
    object: nil, queue: .main
) { _ in
    shieldOverlay.isHidden = !UIScreen.main.isCaptured
}
// Screenshot alert: UIApplication.userDidTakeScreenshotNotification
// Screenshot blanking: mount root view inside UITextField(isSecureTextEntry: true)
// Key storage: iOS Secure Enclave (kSecAttrTokenIDSecureEnclave)
// Local DB: SQLCipher + NSFileProtectionComplete
// Integrity: App Attest + jailbreak/debugger checks + URLSession TLS 1.3 pinning`;

function ToggleRow({
  title,
  desc,
  checked,
  onToggle,
}: {
  title: string;
  desc?: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        {desc && <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">{desc}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        className={`relative h-6 w-11 rounded-full transition-colors shrink-0 cursor-pointer ${
          checked ? 'bg-[#0B6E8A]' : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          className={`absolute top-0.5 start-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5 rtl:-translate-x-5' : ''
          }`}
        />
      </button>
    </div>
  );
}

function VisibilityRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: VisibilityLevel;
  onChange: (next: VisibilityLevel) => void;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <span className="text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">{label}</span>
      <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#F1F5F9] dark:bg-[#0A0F14]">
        {VISIBILITY_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`min-h-[28px] px-2.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
              value === opt.id
                ? 'bg-white dark:bg-[#17222D] text-[#0F172A] dark:text-[#F1F5F9] shadow-sm'
                : 'text-[#64748B]'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SettingsView({
  t,
  user,
  settings,
  onUserUpdated,
  onSettingsChange,
  onChatsCleared,
  onLockNow,
  onPanicWipe,
  onLogout,
}: SettingsViewProps) {
  const privacy = settings.privacy;
  const [displayName, setDisplayName] = useState(user.displayName);
  const [username, setUsername] = useState(user.username ?? '');
  const [about, setAbout] = useState(user.about);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileErr, setProfileErr] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [uploading, setUploading] = useState(false);

  // PIN management panels
  const [pinPanel, setPinPanel] = useState<'none' | 'app' | 'twoStep' | 'chat'>('none');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);

  // Active sessions & login alerts
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [alerts, setAlerts] = useState<LoginAlert[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);

  // Confirmations (no window.confirm)
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDisplayName(user.displayName);
    setUsername(user.username ?? '');
    setAbout(user.about);
  }, [user.about, user.displayName, user.username]);

  const loadSessions = async () => {
    setLoadingSessions(true);
    try {
      const res = await api.getSessions();
      setSessions(res.sessions);
      setAlerts(res.alerts);
    } catch {
      // Ignore transient error
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    void loadSessions();
  }, []);

  const updatePrivacy = (patch: Partial<PrivacyControls>) =>
    onSettingsChange({ privacy: { ...privacy, ...patch } });

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const cleanBlob = privacy.stripImageMetadata
        ? await stripImageMetadata(file, file.type || 'image/jpeg')
        : file;
      const uploaded = await api.uploadMedia(cleanBlob, file.name, file.type || 'image/jpeg', {
        purpose: 'avatar',
      });
      const res = await api.updateProfile({ avatarUrl: uploaded.url });
      onUserUpdated(res.user);
    } finally {
      setUploading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileErr(null);
    try {
      const res = await api.updateProfile({
        displayName: displayName.trim() || user.displayName,
        username: username.trim() ? username.trim() : null,
        about: about.trim(),
      });
      onUserUpdated(res.user);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePinAction = async (kind: 'app' | 'twoStep' | 'chat', action: 'set' | 'remove') => {
    setPinMsg(null);
    const cleanNew = newPin.replace(/\D/g, '');
    const cleanCur = currentPin.replace(/\D/g, '');
    try {
      if (kind === 'app') {
        const res = await api.updatePin({ action, pin: cleanNew, currentPin: cleanCur });
        onUserUpdated({ ...user, hasPin: res.hasPin });
      } else if (kind === 'twoStep') {
        const res = await api.updateTwoStepPin({ action, pin: cleanNew, currentPin: cleanCur });
        onUserUpdated({ ...user, hasTwoStepPin: res.hasTwoStepPin });
      } else {
        const res = await api.updateChatLockPin({ action, pin: cleanNew });
        onUserUpdated({ ...user, hasChatLockPin: res.hasChatLockPin });
      }
      setCurrentPin('');
      setNewPin('');
      setPinPanel('none');
      setPinMsg(action === 'set' ? 'PIN updated.' : 'PIN removed.');
    } catch (err) {
      setPinMsg(err instanceof Error ? err.message : 'Could not update PIN.');
    }
  };

  const handleClearChats = async () => {
    setActionMsg(null);
    try {
      await api.clearAllChats();
      onChatsCleared();
      setConfirmClear(false);
      setActionMsg('All chats cleared.');
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Could not clear chats.');
    }
  };

  const isSecureContextOk = typeof window !== 'undefined' && window.isSecureContext;
  const isWebDriver = typeof navigator !== 'undefined' && Boolean(navigator.webdriver);
  const hasWebCrypto = typeof window !== 'undefined' && Boolean(window.crypto?.subtle);

  return (
    <div className="h-full overflow-y-auto bg-[#F5F7FA] dark:bg-[#0A0F14] pb-24 md:pb-10">
      <div className="max-w-2xl mx-auto px-4 sm:px-8 py-6 space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">{t.settings}</h1>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#DC2626] dark:text-red-400 hover:underline cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>{t.logout}</span>
          </button>
        </div>

        {/* Profile */}
        <form
          onSubmit={handleSaveProfile}
          className="rounded-2xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] p-5 space-y-5"
        >
          <div className="flex items-center gap-4">
            <div className="relative">
              <Avatar src={user.avatarUrl} name={user.displayName} size="xl" />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                aria-label={t.uploadPhoto}
                className="absolute bottom-0 end-0 h-8 w-8 rounded-full bg-[#0B6E8A] text-white flex items-center justify-center shadow cursor-pointer"
              >
                <Camera className="h-4 w-4" />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold truncate">{user.displayName}</h2>
              <p className="text-xs font-mono-nums text-[#64748B] dark:text-[#94A3B8]" dir="ltr">
                {user.username ? `@${user.username} · ` : ''}
                {formatPhoneDisplay(user.phone)}
              </p>
              <p className="mt-1 text-[11px] text-[#0B6E8A] dark:text-[#5BD2EE]">{t.globalAvailable}</p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">{t.displayName}</label>
              <input
                type="text"
                maxLength={60}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#E2E8F0] dark:border-[#1F2937] bg-[#F5F7FA] dark:bg-[#161F29] px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E8A]/30"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">{t.usernameLabel}</label>
              <input
                type="text"
                maxLength={24}
                dir="ltr"
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
                placeholder="your_handle"
                className="w-full min-h-[42px] rounded-xl border border-[#E2E8F0] dark:border-[#1F2937] bg-[#F5F7FA] dark:bg-[#161F29] px-3.5 text-sm font-mono-nums focus:outline-none focus:ring-2 focus:ring-[#0B6E8A]/30"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">{t.aboutLabel}</label>
              <input
                type="text"
                maxLength={140}
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#E2E8F0] dark:border-[#1F2937] bg-[#F5F7FA] dark:bg-[#161F29] px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E8A]/30"
              />
            </div>
          </div>

          {profileErr && <p className="text-xs text-[#DC2626] dark:text-red-400">{profileErr}</p>}

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-[#0B6E8A] dark:text-[#5BD2EE] font-medium">
              {savedNotice ? t.saved : ''}
            </span>
            <button
              type="submit"
              disabled={savingProfile}
              className="min-h-[40px] px-5 rounded-xl bg-[#0B6E8A] hover:bg-[#095A71] text-white text-xs font-semibold cursor-pointer"
            >
              {t.save}
            </button>
          </div>
        </form>

        {/* Appearance & 4 Languages */}
        <section className="rounded-2xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {settings.theme === 'dark' ? (
                <Moon className="h-4 w-4 text-[#5BD2EE]" />
              ) : (
                <Sun className="h-4 w-4 text-[#0B6E8A]" />
              )}
              <span className="text-sm font-medium">{t.appearance}</span>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F1F5F9] dark:bg-[#0A0F14]">
              {(['light', 'dark', 'system'] as ThemePreference[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => void onSettingsChange({ theme: mode })}
                  className={`min-h-[34px] px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    settings.theme === mode
                      ? 'bg-white dark:bg-[#17222D] text-[#0F172A] dark:text-[#F1F5F9] shadow-sm'
                      : 'text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  {mode === 'light' ? t.lightMode : mode === 'dark' ? t.darkMode : t.systemMode}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-[#E2E8F0] dark:border-[#1F2937] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Globe2 className="h-4 w-4 text-[#0B6E8A] dark:text-[#5BD2EE]" />
              <span className="text-sm font-medium">{t.language}</span>
            </div>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#F1F5F9] dark:bg-[#0A0F14]">
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void onSettingsChange({ language: opt.id })}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    settings.language === opt.id
                      ? 'bg-white dark:bg-[#17222D] text-[#0F172A] dark:text-[#F1F5F9] shadow-sm'
                      : 'text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Privacy Controls */}
        <section className="rounded-2xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <EyeOff className="h-4 w-4 text-[#0B6E8A] dark:text-[#5BD2EE]" />
            <span>{t.privacySecurity}</span>
          </div>

          <div className="space-y-3.5">
            <ToggleRow
              title="Read receipts"
              desc="Show blue double-checks when you read messages."
              checked={privacy.readReceipts}
              onToggle={() => void updatePrivacy({ readReceipts: !privacy.readReceipts })}
            />
            <ToggleRow
              title="Typing indicator"
              desc="Let participants see when you are typing."
              checked={privacy.showTyping}
              onToggle={() => void updatePrivacy({ showTyping: !privacy.showTyping })}
            />
            <ToggleRow
              title="Hide phone number"
              desc="Display your @username instead of your number."
              checked={privacy.hidePhoneNumber}
              onToggle={() => void updatePrivacy({ hidePhoneNumber: !privacy.hidePhoneNumber })}
            />
            <ToggleRow
              title="Incognito keyboard"
              desc="Disable autocomplete, spellcheck, and learning in chats."
              checked={privacy.incognitoKeyboard}
              onToggle={() => void updatePrivacy({ incognitoKeyboard: !privacy.incognitoKeyboard })}
            />
            <ToggleRow
              title="Strip image metadata (EXIF / GPS)"
              desc="Re-encode photos before upload to remove camera & location tags."
              checked={privacy.stripImageMetadata}
              onToggle={() => void updatePrivacy({ stripImageMetadata: !privacy.stripImageMetadata })}
            />
            <ToggleRow
              title="Hide notification previews"
              desc="Mask unread counts and titles from the browser tab."
              checked={privacy.hideNotificationPreview}
              onToggle={() => void updatePrivacy({ hideNotificationPreview: !privacy.hideNotificationPreview })}
            />
            <ToggleRow
              title="Relay calls via TURN server"
              desc="Hide your IP address during calls (requires VITE_TURN_URL)."
              checked={privacy.relayCallsViaTurn}
              onToggle={() => void updatePrivacy({ relayCallsViaTurn: !privacy.relayCallsViaTurn })}
            />
          </div>

          <div className="pt-4 border-t border-[#E2E8F0] dark:border-[#1F2937] space-y-3">
            <VisibilityRow label={t.online} value={privacy.showOnline} onChange={(v) => void updatePrivacy({ showOnline: v })} />
            <VisibilityRow label={t.lastSeen} value={privacy.showLastSeen} onChange={(v) => void updatePrivacy({ showLastSeen: v })} />
            <VisibilityRow label="Profile photo" value={privacy.showPhoto} onChange={(v) => void updatePrivacy({ showPhoto: v })} />
            <VisibilityRow label={t.aboutLabel} value={privacy.showAbout} onChange={(v) => void updatePrivacy({ showAbout: v })} />
            <VisibilityRow label="Who can add me to groups" value={privacy.whoCanAddToGroups} onChange={(v) => void updatePrivacy({ whoCanAddToGroups: v })} />
          </div>

          <div className="pt-4 border-t border-[#E2E8F0] dark:border-[#1F2937] space-y-2">
            <p className="text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">Global disappearing messages default</p>
            <div className="grid grid-cols-5 gap-1">
              {DISAPPEARING_OPTIONS.map((opt) => (
                <button
                  key={opt.sec}
                  type="button"
                  onClick={() => void updatePrivacy({ globalDisappearingSeconds: opt.sec })}
                  className={`min-h-[34px] rounded-lg text-[11px] font-medium cursor-pointer ${
                    privacy.globalDisappearingSeconds === opt.sec
                      ? 'bg-[#0B6E8A] text-white'
                      : 'bg-[#F1F5F9] dark:bg-[#161F29] text-[#475569] dark:text-[#CBD5E1]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Account & App Security */}
        <section className="rounded-2xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] p-5 space-y-5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="h-4 w-4 text-[#0B6E8A] dark:text-[#5BD2EE]" />
            <span>Account & app security</span>
          </div>

          <div className="rounded-xl bg-[#EBF3F6] dark:bg-[#111A22] px-4 py-3 text-xs leading-relaxed text-[#334155] dark:text-[#CBD5E1]">
            <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">{t.screenshotsDisabled}</p>
            <p className="mt-1">{t.screenshotsBlockedDetail}</p>
          </div>

          <div className="space-y-4">
            <ToggleRow
              title={t.strictBlur}
              desc={t.strictBlurDesc}
              checked={settings.strictBlurShield}
              onToggle={() => void onSettingsChange({ strictBlurShield: !settings.strictBlurShield })}
            />
            <ToggleRow
              title={t.screenWatermark}
              desc={t.screenWatermarkDesc}
              checked={settings.watermarkEnabled}
              onToggle={() => void onSettingsChange({ watermarkEnabled: !settings.watermarkEnabled })}
            />
            <ToggleRow
              title="Biometric unlock"
              desc="Allow fingerprint or face unlock alongside your PIN."
              checked={settings.biometricLockEnabled}
              onToggle={() => void onSettingsChange({ biometricLockEnabled: !settings.biometricLockEnabled })}
            />
          </div>

          <div className="pt-4 border-t border-[#E2E8F0] dark:border-[#1F2937] space-y-2">
            <p className="text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">Auto-lock timer</p>
            <div className="grid grid-cols-5 gap-1">
              {AUTO_LOCK_OPTIONS.map((opt) => (
                <button
                  key={opt.min}
                  type="button"
                  onClick={() => void updatePrivacy({ autoLockMinutes: opt.min })}
                  className={`min-h-[34px] rounded-lg text-[11px] font-medium cursor-pointer ${
                    privacy.autoLockMinutes === opt.min
                      ? 'bg-[#0B6E8A] text-white'
                      : 'bg-[#F1F5F9] dark:bg-[#161F29] text-[#475569] dark:text-[#CBD5E1]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 3 Separate PIN Controls */}
          <div className="pt-4 border-t border-[#E2E8F0] dark:border-[#1F2937] space-y-3.5">
            {pinMsg && <p className="text-xs text-[#0B6E8A] dark:text-[#5BD2EE]">{pinMsg}</p>}

            {/* App Lock PIN */}
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-[#0B6E8A] dark:text-[#5BD2EE]" />
                  <span>{t.appLockPin}</span>
                </p>
                <p className="text-xs text-[#64748B] mt-0.5">{t.appLockPinDesc}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {user.hasPin && (
                  <button
                    type="button"
                    onClick={onLockNow}
                    className="min-h-[34px] px-2.5 rounded-lg border border-[#E2E8F0] dark:border-[#1F2937] text-xs font-medium cursor-pointer"
                  >
                    {t.lockNow}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPinPanel((p) => (p === 'app' ? 'none' : 'app'));
                    setCurrentPin('');
                    setNewPin('');
                    setPinMsg(null);
                  }}
                  className="min-h-[34px] px-3 rounded-lg bg-[#0B6E8A]/10 text-[#0B6E8A] dark:bg-[#22A6C9]/15 dark:text-[#5BD2EE] text-xs font-semibold cursor-pointer"
                >
                  {user.hasPin ? t.changePin : t.setPin}
                </button>
              </div>
            </div>

            {/* Two-step PIN */}
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-[#0B6E8A] dark:text-[#5BD2EE]" />
                  <span>{t.twoStepPin}</span>
                </p>
                <p className="text-xs text-[#64748B] mt-0.5">{t.twoStepPinDesc}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPinPanel((p) => (p === 'twoStep' ? 'none' : 'twoStep'));
                  setCurrentPin('');
                  setNewPin('');
                  setPinMsg(null);
                }}
                className="min-h-[34px] px-3 rounded-lg bg-[#0B6E8A]/10 text-[#0B6E8A] dark:bg-[#22A6C9]/15 dark:text-[#5BD2EE] text-xs font-semibold shrink-0 cursor-pointer"
              >
                {user.hasTwoStepPin ? t.changePin : t.setPin}
              </button>
            </div>

            {/* Separate Chat Lock PIN */}
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium flex items-center gap-1.5">
                  <Fingerprint className="h-3.5 w-3.5 text-[#0B6E8A] dark:text-[#5BD2EE]" />
                  <span>{t.chatLockPin}</span>
                </p>
                <p className="text-xs text-[#64748B] mt-0.5">{t.chatLockPinDesc}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPinPanel((p) => (p === 'chat' ? 'none' : 'chat'));
                  setCurrentPin('');
                  setNewPin('');
                  setPinMsg(null);
                }}
                className="min-h-[34px] px-3 rounded-lg bg-[#0B6E8A]/10 text-[#0B6E8A] dark:bg-[#22A6C9]/15 dark:text-[#5BD2EE] text-xs font-semibold shrink-0 cursor-pointer"
              >
                {user.hasChatLockPin ? t.changePin : t.setPin}
              </button>
            </div>

            {pinPanel !== 'none' && (
              <div className="rounded-xl bg-[#F5F7FA] dark:bg-[#0D131A] p-4 space-y-3 border border-[#E2E8F0] dark:border-[#1F2937]">
                <p className="text-xs font-semibold">
                  {pinPanel === 'app' ? t.appLockPin : pinPanel === 'twoStep' ? t.twoStepPin : t.chatLockPin}
                </p>
                {((pinPanel === 'app' && user.hasPin) || (pinPanel === 'twoStep' && user.hasTwoStepPin)) && (
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={6}
                    onCopy={(e) => e.preventDefault()}
                    value={currentPin}
                    onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="Current PIN"
                    className="w-full min-h-[40px] rounded-lg border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#161F29] px-3 text-sm font-mono-nums"
                  />
                )}
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  onCopy={(e) => e.preventDefault()}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                  placeholder={`New PIN (${t.pinPlaceholder})`}
                  className="w-full min-h-[40px] rounded-lg border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#161F29] px-3 text-sm font-mono-nums"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handlePinAction(pinPanel, 'set')}
                    className="min-h-[38px] px-4 rounded-lg bg-[#0B6E8A] text-white text-xs font-semibold cursor-pointer"
                  >
                    {t.save}
                  </button>
                  {((pinPanel === 'app' && user.hasPin) ||
                    (pinPanel === 'twoStep' && user.hasTwoStepPin) ||
                    (pinPanel === 'chat' && user.hasChatLockPin)) && (
                    <button
                      type="button"
                      onClick={() => void handlePinAction(pinPanel, 'remove')}
                      className="min-h-[38px] px-4 rounded-lg text-[#DC2626] dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      {t.removePin}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Active Devices & Login Alerts */}
        <section className="rounded-2xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Laptop className="h-4 w-4 text-[#0B6E8A] dark:text-[#5BD2EE]" />
              <span>{t.activeDevices}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadSessions()}
              className="text-xs font-medium text-[#0B6E8A] dark:text-[#5BD2EE] hover:underline cursor-pointer"
            >
              {loadingSessions ? '...' : 'Refresh'}
            </button>
          </div>

          <div className="divide-y divide-[#F1F5F9] dark:divide-[#1F2937]">
            {sessions.map((s) => (
              <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium truncate">
                    {s.deviceLabel}
                    {s.current && <span className="ms-2 text-[#0B6E8A] dark:text-[#5BD2EE] font-semibold">(This device)</span>}
                  </p>
                  <p className="text-[11px] text-[#64748B] font-mono-nums" dir="ltr">
                    {s.ipMasked} · {new Date(s.lastActiveAt).toLocaleString()}
                  </p>
                </div>
                {!s.current && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.revokeSession(s.id);
                      await loadSessions();
                    }}
                    className="text-[11px] font-semibold text-[#DC2626] dark:text-red-400 hover:underline shrink-0 cursor-pointer"
                  >
                    {t.remoteLogout}
                  </button>
                )}
              </div>
            ))}
          </div>

          {alerts.length > 0 && (
            <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#1F2937] space-y-1.5">
              <p className="text-[11px] font-semibold text-[#64748B]">Recent login alerts</p>
              {alerts.slice(0, 4).map((a) => (
                <p key={a.id} className="text-[11px] text-[#64748B] font-mono-nums" dir="ltr">
                  {new Date(a.createdAt).toLocaleString()} · {a.deviceLabel} ({a.ipMasked})
                </p>
              ))}
            </div>
          )}

          {/* Web environment integrity check */}
          <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#1F2937] text-[11px] text-[#64748B] space-y-1">
            <p className="font-semibold text-[#334155] dark:text-[#CBD5E1]">Device integrity check (web)</p>
            <p>
              Secure context: {isSecureContextOk ? 'Verified' : 'Unavailable'} · Web Crypto E2EE: {hasWebCrypto ? 'Available' : 'Unavailable'} · Automation flag: {isWebDriver ? 'Detected' : 'None'}
            </p>
            <p>Hardware root, jailbreak, and emulator detection require native Android/iOS builds (see guide below).</p>
          </div>
        </section>

        {/* Danger Zone: Clear All Chats & Panic Wipe */}
        <section className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#10161E] p-5 space-y-4">
          {actionMsg && <p className="text-xs text-[#0B6E8A] dark:text-[#5BD2EE]">{actionMsg}</p>}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium flex items-center gap-1.5">
                <Trash2 className="h-4 w-4 text-[#DC2626] dark:text-red-400" />
                <span>{t.clearAllChats}</span>
              </p>
              <p className="text-xs text-[#64748B] mt-0.5">Delete all your conversations and messages.</p>
            </div>
            {confirmClear ? (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleClearChats()}
                  className="min-h-[36px] px-3.5 rounded-lg bg-[#DC2626] text-white text-xs font-semibold cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[36px] px-3 rounded-lg border border-[#E2E8F0] dark:border-[#1F2937] text-xs cursor-pointer"
                >
                  {t.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="min-h-[36px] px-3.5 rounded-lg border border-red-200 dark:border-red-900 text-[#DC2626] dark:text-red-400 text-xs font-semibold shrink-0 cursor-pointer"
              >
                {t.clearAllChats}
              </button>
            )}
          </div>

          <div className="pt-4 border-t border-red-100 dark:border-red-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[#DC2626] dark:text-red-400 flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4" />
                <span>{t.panicWipe}</span>
              </p>
              <p className="text-xs text-[#64748B] mt-0.5">{t.panicWipeDesc}</p>
            </div>
            {confirmWipe ? (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void onPanicWipe()}
                  className="min-h-[36px] px-3.5 rounded-lg bg-[#DC2626] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Erase now</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmWipe(false)}
                  className="min-h-[36px] px-3 rounded-lg border border-[#E2E8F0] dark:border-[#1F2937] text-xs cursor-pointer"
                >
                  {t.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmWipe(true)}
                className="min-h-[36px] px-3.5 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                {t.panicWipe}
              </button>
            )}
          </div>
        </section>

        {/* Setup, Folder Structure & Native Security Guide */}
        <section className="rounded-2xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] overflow-hidden">
          <button
            type="button"
            onClick={() => setGuideOpen((v) => !v)}
            className="w-full p-5 flex items-center justify-between gap-3 text-start cursor-pointer"
          >
            <div className="flex items-start gap-3">
              <Smartphone className="h-5 w-5 text-[#0B6E8A] dark:text-[#5BD2EE] mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold">{t.nativeGuideTitle}</h3>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">{t.nativeGuideDesc}</p>
              </div>
            </div>
            {guideOpen ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
          </button>

          {guideOpen && (
            <div
              className="px-5 pb-5 pt-2 border-t border-[#E2E8F0] dark:border-[#1F2937] space-y-4 text-xs leading-relaxed text-[#334155] dark:text-[#CBD5E1]"
              dir="ltr"
            >
              <div>
                <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9] mb-1">Project folder structure</p>
                <pre className="rounded-xl bg-[#0A0F14] text-slate-100 p-3 overflow-x-auto font-mono text-[11px]">
                  {FOLDER_STRUCTURE}
                </pre>
              </div>

              <div>
                <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9] mb-1">
                  Active immediately in the web app
                </p>
                <p>
                  Phone + OTP sign-in for 190+ countries, 2-step PIN, separate Chat Lock PIN, Web Crypto ECDH P-256 + HKDF + AES-256-GCM encryption for messages & media blobs, EXIF/GPS metadata stripping, deterministic safety-number QR codes, key-change alerts, view-once media deletion, disappearing messages (1h/24h/7d/30d), capture shortcut blocking & peer alerts, protected WebRTC calls with no record button and MediaRecorder/getDisplayMedia guards, active devices & remote logout, 4 languages (en/ur/ar/zh) with full RTL, and Panic Wipe.
                </p>
              </div>

              <div>
                <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9] mb-1">
                  Requires native Android / iOS wrappers
                </p>
                <p className="mb-2">
                  Browsers cannot block OS-level hardware screenshots, access Keystore/Secure Enclave, run SQLCipher, enforce TLS certificate pinning, or verify root/jailbreak/emulator status. Wrap SecureChat in Capacitor, React Native, or Flutter and apply:
                </p>
                <pre className="rounded-xl bg-[#0A0F14] text-slate-100 p-3 overflow-x-auto font-mono text-[11px] mb-2">
                  {ANDROID_SNIPPET}
                </pre>
                <pre className="rounded-xl bg-[#0A0F14] text-slate-100 p-3 overflow-x-auto font-mono text-[11px]">
                  {IOS_SNIPPET}
                </pre>
              </div>

              <div>
                <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9] mb-1">
                  SMS OTP & TURN IP-masking env vars
                </p>
                <p>
                  Server env: <code>SESSION_SECRET</code>, <code>TWILIO_ACCOUNT_SID</code>, <code>TWILIO_AUTH_TOKEN</code>, <code>TWILIO_FROM_NUMBER</code> (omit Twilio to use in-app preview OTP codes). Client env for TURN relay (e.g., coturn): <code>VITE_TURN_URL</code>, <code>VITE_TURN_USERNAME</code>, <code>VITE_TURN_CREDENTIAL</code>. Serve behind HTTPS for TLS 1.3 transport.
                </p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
