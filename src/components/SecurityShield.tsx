import React, { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { Translations } from '../i18n/translations.ts';
import { SecureChatLogo } from './SecureChatLogo.tsx';

interface SecurityShieldProps {
  t: Translations;
  strictBlur: boolean;
  watermarkEnabled: boolean;
  userLabel?: string;
  forceStrict?: boolean;
  onCaptureAttempt?: () => void;
  children: React.ReactNode;
}

export function SecurityShield({
  t,
  strictBlur,
  watermarkEnabled,
  userLabel,
  forceStrict = false,
  onCaptureAttempt,
  children,
}: SecurityShieldProps) {
  const [shielded, setShielded] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    let toastTimer: ReturnType<typeof setTimeout> | null = null;
    let lastAlertAt = 0;

    const notifyCapture = () => {
      const now = Date.now();
      if (now - lastAlertAt > 4000) {
        lastAlertAt = now;
        onCaptureAttempt?.();
      }
    };

    const triggerShield = (showOverlay = true) => {
      if (showOverlay) setShielded(true);
      setToastMsg(t.screenshotsDisabled);
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => setToastMsg(null), 3600);
      notifyCapture();
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText('').catch(() => undefined);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const isPrintScreen = key === 'printscreen' || e.code === 'PrintScreen';
      const isMacShot = (e.metaKey || e.ctrlKey) && e.shiftKey && ['3', '4', '5'].includes(key);
      const isPrint = (e.metaKey || e.ctrlKey) && key === 'p';
      const isSavePage = (e.metaKey || e.ctrlKey) && key === 's';
      const isWinSnip = e.metaKey && e.shiftKey && key === 's';

      if (isPrintScreen || isMacShot || isPrint || isSavePage || isWinSnip) {
        e.preventDefault();
        e.stopPropagation();
        triggerShield(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen' || e.code === 'PrintScreen') {
        triggerShield(true);
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        setShielded(true);
      } else if (!strictBlur && !forceStrict) {
        setShielded(false);
      }
    };

    const onBlur = () => {
      if (strictBlur || forceStrict) {
        setShielded(true);
      }
    };

    const onFocus = () => {
      if (!document.hidden && (strictBlur || forceStrict)) {
        setShielded(false);
      }
    };

    const onBeforePrint = () => triggerShield(true);

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    window.addEventListener('beforeprint', onBeforePrint);

    return () => {
      if (toastTimer) clearTimeout(toastTimer);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('beforeprint', onBeforePrint);
    };
  }, [strictBlur, forceStrict, onCaptureAttempt, t.screenshotsDisabled]);

  return (
    <div className="protected-surface relative h-full w-full overflow-hidden">
      <div
        className={`h-full w-full transition-all duration-150 ${
          shielded ? 'blur-2xl scale-[1.01] pointer-events-none select-none opacity-5' : ''
        }`}
      >
        {children}
      </div>

      {/* Faint repeating identity watermark overlay */}
      {watermarkEnabled && userLabel && !shielded && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-30 overflow-hidden opacity-[0.025] dark:opacity-[0.04]"
        >
          <div className="grid h-[140%] w-[140%] -translate-x-[15%] -translate-y-[15%] -rotate-24 grid-cols-4 gap-16 place-items-center text-xs font-medium tracking-widest text-slate-900 dark:text-white">
            {Array.from({ length: 24 }).map((_, i) => (
              <span key={i} className="whitespace-nowrap select-none">
                {userLabel}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Brief floating alert when capture is attempted */}
      {toastMsg && !shielded && (
        <div
          role="alert"
          className="fixed top-4 left-1/2 z-50 -translate-x-1/2 flex items-center gap-2.5 rounded-xl bg-[#0A0F14] text-white dark:bg-white dark:text-[#0A0F14] px-4 py-2.5 text-sm font-medium shadow-xl"
        >
          <ShieldAlert className="h-4 w-4 text-amber-400 dark:text-amber-600 shrink-0" />
          <span className="whitespace-nowrap">{toastMsg}</span>
        </div>
      )}

      {/* Blank app-switcher / privacy veil with SecureChat logo */}
      {shielded && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#0A0F14] text-white px-6 text-center"
        >
          <SecureChatLogo size={56} className="mb-5" />
          <h2 className="text-xl font-semibold tracking-tight mb-2">{t.shieldTriggeredTitle}</h2>
          <p className="max-w-sm text-sm text-slate-300 leading-relaxed mb-7">{t.shieldTriggeredDesc}</p>
          <button
            type="button"
            onClick={() => setShielded(false)}
            className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0B6E8A] hover:bg-[#095A71] text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            {t.dismissShield}
          </button>
        </div>
      )}
    </div>
  );
}
