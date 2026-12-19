import { useEffect, useState } from 'react';
import { Delete, Fingerprint, Lock, X } from 'lucide-react';
import type { Translations } from '../i18n/translations.ts';
import { api } from '../lib/api.ts';
import { SecureChatLogo } from './SecureChatLogo.tsx';

interface AppLockScreenProps {
  t: Translations;
  userName: string;
  biometricEnabled: boolean;
  mode?: 'app' | 'chat';
  onCancel?: () => void;
  onUnlock: () => void;
}

export function AppLockScreen({
  t,
  userName,
  biometricEnabled,
  mode = 'app',
  onCancel,
  onUnlock,
}: AppLockScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hasBio, setHasBio] = useState(false);

  useEffect(() => {
    if (!biometricEnabled) return;
    if (window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable) {
      void window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
        .then((ok) => setHasBio(ok))
        .catch(() => setHasBio(false));
    }
  }, [biometricEnabled]);

  const submitPin = async (value: string) => {
    if (value.length < 4 || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'chat') {
        await api.verifyChatLockPin(value);
      } else {
        await api.verifyPin(value);
      }
      onUnlock();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.wrongPin);
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  const handleDigit = (d: string) => {
    if (pin.length >= 6) return;
    setPin((p) => p + d);
    setError(null);
  };

  const handleBiometric = async () => {
    try {
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      await navigator.credentials.get({
        publicKey: { challenge, timeout: 30000, userVerification: 'required' },
      });
      onUnlock();
    } catch {
      setError(t.unlockWithPin);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-[#F5F7FA] dark:bg-[#0A0F14] px-6 text-[#0F172A] dark:text-[#F1F5F9]">
      {mode === 'chat' && onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className="absolute top-5 end-5 h-10 w-10 rounded-xl flex items-center justify-center text-[#64748B] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      )}
      <div className="w-full max-w-xs flex flex-col items-center text-center">
        <SecureChatLogo size={48} className="mb-4" />
        <div className="flex items-center gap-1.5 text-sm font-medium text-[#64748B] dark:text-[#94A3B8] mb-1">
          <Lock className="h-3.5 w-3.5" />
          <span>{userName}</span>
        </div>
        <h1 className="text-lg font-semibold mb-6">
          {mode === 'chat' ? t.chatLockPin : t.unlockWithPin}
        </h1>

        <div className="flex items-center justify-center gap-3 mb-3 h-8" dir="ltr">
          {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
            <span
              key={i}
              className={`h-3 w-3 rounded-full transition-colors ${
                i < pin.length ? 'bg-[#0B6E8A] dark:bg-[#22A6C9]' : 'bg-[#CBD5E1] dark:bg-[#334155]'
              }`}
            />
          ))}
        </div>

        <p className="min-h-[20px] text-xs text-[#DC2626] dark:text-red-400 mb-5">{error ?? ''}</p>

        <div className="grid grid-cols-3 gap-3 w-full mb-5" dir="ltr">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              className="h-14 rounded-2xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] text-xl font-semibold font-mono-nums hover:bg-[#F1F5F9] dark:hover:bg-[#17222D] transition-colors cursor-pointer"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            disabled={!hasBio}
            onClick={handleBiometric}
            aria-label={t.unlockBiometric}
            className="h-14 rounded-2xl flex items-center justify-center text-[#0B6E8A] dark:text-[#5BD2EE] disabled:opacity-25 hover:bg-[#0B6E8A]/10 cursor-pointer"
          >
            <Fingerprint className="h-6 w-6" />
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-14 rounded-2xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] text-xl font-semibold font-mono-nums hover:bg-[#F1F5F9] dark:hover:bg-[#17222D] transition-colors cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => setPin((p) => p.slice(0, -1))}
            aria-label="Backspace"
            className="h-14 rounded-2xl flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#17222D] cursor-pointer"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>

        <button
          type="button"
          disabled={pin.length < 4 || busy}
          onClick={() => void submitPin(pin)}
          className="w-full min-h-[46px] rounded-xl bg-[#0B6E8A] hover:bg-[#095A71] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
        >
          Unlock
        </button>
      </div>
    </div>
  );
}
