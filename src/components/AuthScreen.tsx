import React, { useRef, useState } from 'react';
import { ArrowLeft, Camera, Globe2, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { COUNTRIES, type Country } from '../data/countries.ts';
import { isRtlLang, type Language, type Translations } from '../i18n/translations.ts';
import { api, setAuthToken } from '../lib/api.ts';
import type { User } from '../types.ts';
import { Avatar } from './Avatar.tsx';
import { CountryPicker } from './CountryPicker.tsx';
import { SecureChatLogo } from './SecureChatLogo.tsx';

interface AuthScreenProps {
  t: Translations;
  language: Language;
  darkMode: boolean;
  onToggleLanguage: (lang: Language) => void;
  onToggleTheme: () => void;
  onAuthenticated: (user: User, token: string) => void;
}

type Step = 'phone' | 'otp' | 'two-step' | 'profile';

const LANG_OPTIONS: Array<{ id: Language; label: string }> = [
  { id: 'en', label: 'EN' },
  { id: 'ur', label: 'اردو' },
  { id: 'ar', label: 'عر' },
  { id: 'zh', label: '中' },
];

export function AuthScreen({
  t,
  language,
  darkMode,
  onToggleLanguage,
  onToggleTheme,
  onAuthenticated,
}: AuthScreenProps) {
  const [step, setStep] = useState<Step>('phone');
  const [country, setCountry] = useState<Country>(COUNTRIES[0]);
  const [localNumber, setLocalNumber] = useState('');
  const [e164Phone, setE164Phone] = useState('');
  const [otp, setOtp] = useState('');
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [twoStepTicket, setTwoStepTicket] = useState('');
  const [twoStepPin, setTwoStepPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pendingUser, setPendingUser] = useState<User | null>(null);
  const [pendingToken, setPendingToken] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [about, setAbout] = useState('Available on SecureChat');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleaned = localNumber.replace(/\D/g, '').replace(/^0+/, '');
    if (cleaned.length < 6) {
      setError('Enter a valid mobile number.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.requestOtp(`${country.dial}${cleaned}`);
      setE164Phone(res.phone);
      setPreviewCode(res.previewCode ?? null);
      setOtp(res.previewCode ?? '');
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send code.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const digits = otp.replace(/\D/g, '');
    if (digits.length !== 6) {
      setError('Enter the 6-digit verification code.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.verifyOtp({
        phone: e164Phone,
        code: digits,
        countryIso: country.iso,
        dialCode: country.dial,
      });
      if (res.requiresTwoStepPin && res.ticket) {
        setTwoStepTicket(res.ticket);
        setStep('two-step');
        return;
      }
      if (res.token && res.user) {
        setAuthToken(res.token);
        if (res.isNewUser || !res.user.displayName) {
          setPendingUser(res.user);
          setPendingToken(res.token);
          setDisplayName(res.user.displayName || '');
          setAbout(res.user.about || 'Available on SecureChat');
          setAvatarUrl(res.user.avatarUrl);
          setStep('profile');
        } else {
          onAuthenticated(res.user, res.token);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyTwoStep = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.verifyTwoStep({ ticket: twoStepTicket, pin: twoStepPin });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect PIN.');
    } finally {
      setLoading(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setError(null);
    try {
      const uploaded = await api.uploadMedia(file, file.name, file.type || 'image/jpeg', { purpose: 'avatar' });
      setAvatarUrl(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (displayName.trim().length < 2) {
      setError('Enter your display name (2+ characters).');
      return;
    }
    setLoading(true);
    try {
      const res = await api.updateProfile({
        displayName: displayName.trim(),
        username: username.trim() ? username.trim() : null,
        about: about.trim() || 'Available on SecureChat',
        avatarUrl,
        settings: { language, theme: darkMode ? 'dark' : 'light' },
      });
      onAuthenticated(res.user, pendingToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-full w-full flex bg-[#F5F7FA] dark:bg-[#0A0F14] text-[#0F172A] dark:text-[#F1F5F9]">
      {/* Left Desktop Architectural Visual Panel */}
      <aside className="hidden lg:flex lg:w-[46%] xl:w-[48%] relative overflow-hidden bg-[#08202B]">
        <img
          src="/src/assets/images/nida_auth_backdrop_1797698004102.jpg"
          alt="SecureChat frosted architectural backdrop"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover protected-media hue-rotate-[-18deg] saturate-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#06131A]/95 via-[#07222E]/55 to-[#06131A]/55" />

        <div className="relative z-10 flex flex-col justify-between w-full p-12 text-white">
          <div className="flex items-center gap-3">
            <SecureChatLogo size={40} />
            <span className="text-2xl font-bold tracking-tight">SecureChat</span>
          </div>

          <div className="max-w-md space-y-6">
            <h1 className="text-4xl font-semibold leading-[1.15] tracking-tight [text-wrap:balance]">
              {t.tagline}
            </h1>
            <div className="space-y-4 pt-4 border-t border-white/15">
              <div className="flex items-start gap-3.5">
                <ShieldCheck className="h-5 w-5 text-[#5BD2EE] mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold">{t.screenshotsDisabled}</p>
                  <p className="text-xs text-slate-300 leading-relaxed mt-0.5">{t.screenshotsBlockedDetail}</p>
                </div>
              </div>
              <div className="flex items-start gap-3.5">
                <Lock className="h-5 w-5 text-[#5BD2EE] mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold">{t.callProtected}</p>
                  <p className="text-xs text-slate-300 leading-relaxed mt-0.5">{t.callProtectedDetail}</p>
                </div>
              </div>
              <div className="flex items-start gap-3.5">
                <Globe2 className="h-5 w-5 text-[#5BD2EE] mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold">{t.globalAvailable}</p>
                  <p className="text-xs text-slate-300 leading-relaxed mt-0.5">{t.globalCountriesCount}</p>
                </div>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-400">Zero ads · Zero tracking · Zero analytics</p>
        </div>
      </aside>

      {/* Right Auth Form */}
      <main className="flex-1 flex flex-col justify-between p-5 sm:p-8 lg:p-12 overflow-y-auto">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 lg:hidden">
            <SecureChatLogo size={34} />
            <span className="text-lg font-bold tracking-tight">SecureChat</span>
          </div>
          <span className="hidden lg:block text-xs text-[#64748B] dark:text-[#94A3B8]">
            {t.screenshotsDisabled}
          </span>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E]">
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onToggleLanguage(opt.id)}
                  className={`min-h-[32px] px-2 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                    language === opt.id
                      ? 'bg-[#0B6E8A] text-white'
                      : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="w-full max-w-md mx-auto my-8">
          {step === 'phone' && (
            <form onSubmit={handleRequestOtp} className="space-y-6">
              <div>
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">{t.signInTitle}</h2>
                <p className="mt-2 text-sm text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                  {t.signInSubtitle}
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">
                    {t.countryLabel}
                  </label>
                  <CountryPicker selected={country} onSelect={setCountry} language={language === 'ur' ? 'ur' : 'en'} t={t} />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="sc-phone-input" className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">
                    {t.phoneLabel}
                  </label>
                  <div
                    className="flex items-stretch rounded-xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] focus-within:border-[#0B6E8A] focus-within:ring-2 focus-within:ring-[#0B6E8A]/20 overflow-hidden"
                    dir="ltr"
                  >
                    <span className="flex items-center px-3.5 text-sm font-mono-nums text-[#475569] dark:text-[#CBD5E1] bg-[#F5F7FA] dark:bg-[#0D131A] border-r border-[#E2E8F0] dark:border-[#1F2937] select-none">
                      {country.dial}
                    </span>
                    <input
                      id="sc-phone-input"
                      type="tel"
                      inputMode="tel"
                      autoComplete="off"
                      value={localNumber}
                      onChange={(e) => setLocalNumber(e.target.value)}
                      placeholder={country.format}
                      className="flex-1 min-h-[48px] px-3.5 py-2.5 text-sm font-mono-nums bg-transparent focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {error && <p role="alert" className="text-sm text-[#DC2626] dark:text-red-400">{error}</p>}

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] rounded-xl bg-[#0B6E8A] hover:bg-[#095A71] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {loading ? t.sendingCode : t.sendCode}
              </button>
            </form>
          )}

          {step === 'otp' && (
            <form onSubmit={handleVerifyOtp} className="space-y-6">
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setStep('phone');
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B6E8A] dark:text-[#5BD2EE] mb-4 cursor-pointer hover:underline"
                >
                  <ArrowLeft className={`h-3.5 w-3.5 ${isRtlLang(language) ? 'rotate-180' : ''}`} />
                  <span>{t.changeNumber}</span>
                </button>
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">{t.verifyTitle}</h2>
                <p className="mt-2 text-sm text-[#64748B] dark:text-[#94A3B8]">
                  {t.verifySubtitle}{' '}
                  <span className="font-mono-nums font-medium text-[#0F172A] dark:text-[#F1F5F9]" dir="ltr">
                    {e164Phone}
                  </span>
                </p>
              </div>

              {previewCode && (
                <div className="rounded-xl border border-[#0B6E8A]/25 bg-[#0B6E8A]/8 dark:bg-[#22A6C9]/10 px-4 py-3 text-xs text-[#0B5368] dark:text-[#A5E7F7]">
                  <p>{t.previewOtpNote}</p>
                  <p className="mt-1 font-mono-nums text-lg font-semibold tracking-[0.25em]" dir="ltr">
                    {previewCode}
                  </p>
                </div>
              )}

              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                autoFocus
                onCopy={(e) => e.preventDefault()}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                dir="ltr"
                className="w-full min-h-[54px] text-center font-mono-nums text-2xl font-semibold tracking-[0.45em] rounded-xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] focus:outline-none focus:border-[#0B6E8A] focus:ring-2 focus:ring-[#0B6E8A]/20"
              />

              {error && <p role="alert" className="text-sm text-[#DC2626] dark:text-red-400">{error}</p>}

              <button
                type="submit"
                disabled={loading || otp.length !== 6}
                className="w-full min-h-[48px] rounded-xl bg-[#0B6E8A] hover:bg-[#095A71] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {t.verifyBtn}
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={async () => {
                  setError(null);
                  try {
                    const res = await api.requestOtp(e164Phone);
                    setPreviewCode(res.previewCode ?? null);
                    if (res.previewCode) setOtp(res.previewCode);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Unable to resend code.');
                  }
                }}
                className="w-full text-center text-xs font-medium text-[#64748B] hover:text-[#0B6E8A] dark:hover:text-[#5BD2EE] cursor-pointer py-1"
              >
                {t.resendCode}
              </button>
            </form>
          )}

          {step === 'two-step' && (
            <form onSubmit={handleVerifyTwoStep} className="space-y-6">
              <div>
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">{t.twoStepTitle}</h2>
                <p className="mt-2 text-sm text-[#64748B] dark:text-[#94A3B8]">{t.twoStepSubtitle}</p>
              </div>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                autoFocus
                onCopy={(e) => e.preventDefault()}
                onCut={(e) => e.preventDefault()}
                value={twoStepPin}
                onChange={(e) => setTwoStepPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder={t.pinPlaceholder}
                dir="ltr"
                className="w-full min-h-[54px] text-center font-mono-nums text-2xl tracking-[0.4em] rounded-xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] focus:outline-none focus:border-[#0B6E8A]"
              />
              {error && <p role="alert" className="text-sm text-[#DC2626] dark:text-red-400">{error}</p>}
              <button
                type="submit"
                disabled={loading || twoStepPin.length < 4}
                className="w-full min-h-[48px] rounded-xl bg-[#0B6E8A] hover:bg-[#095A71] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {t.verifyBtn}
              </button>
            </form>
          )}

          {step === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-5">
              <div>
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">{t.profileSetupTitle}</h2>
                <p className="mt-2 text-sm text-[#64748B] dark:text-[#94A3B8]">{t.profileSetupSubtitle}</p>
              </div>

              <div className="flex items-center gap-4">
                <div className="relative">
                  <Avatar src={avatarUrl} name={displayName || pendingUser?.phone || 'S'} size="xl" />
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => fileInputRef.current?.click()}
                    aria-label={t.uploadPhoto}
                    className="absolute bottom-0 end-0 h-8 w-8 rounded-full bg-[#0B6E8A] text-white flex items-center justify-center shadow cursor-pointer"
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleAvatarUpload}
                    className="hidden"
                  />
                </div>
                <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  <p className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">{t.uploadPhoto}</p>
                  <p className="mt-0.5 font-mono-nums" dir="ltr">{pendingUser?.phone}</p>
                </div>
              </div>

              <div className="space-y-3.5">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">{t.displayName}</label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Bilal Ahmed"
                    className="w-full min-h-[46px] rounded-xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] px-3.5 text-sm focus:outline-none focus:border-[#0B6E8A]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">{t.usernameLabel}</label>
                  <input
                    type="text"
                    maxLength={24}
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
                    placeholder="bilal_secure"
                    dir="ltr"
                    className="w-full min-h-[44px] rounded-xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] px-3.5 text-sm font-mono-nums focus:outline-none focus:border-[#0B6E8A]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">{t.aboutLabel}</label>
                  <input
                    type="text"
                    maxLength={140}
                    value={about}
                    onChange={(e) => setAbout(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] px-3.5 text-sm focus:outline-none focus:border-[#0B6E8A]"
                  />
                </div>
              </div>

              {error && <p role="alert" className="text-sm text-[#DC2626] dark:text-red-400">{error}</p>}

              <button
                type="submit"
                disabled={loading || uploadingAvatar}
                className="w-full min-h-[48px] rounded-xl bg-[#0B6E8A] hover:bg-[#095A71] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {t.continueToApp}
              </button>
            </form>
          )}
        </div>

        <footer className="flex items-center justify-between text-xs text-[#64748B] dark:text-[#94A3B8]">
          <span>SecureChat</span>
          <span>{t.e2eeNotice}</span>
        </footer>
      </main>
    </div>
  );
}
