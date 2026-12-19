import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Flame,
  Image as ImageIcon,
  MapPin,
  Mic,
  Paperclip,
  Send,
  Smile,
  Square,
  Video,
  X,
} from 'lucide-react';
import type { Translations } from '../i18n/translations.ts';
import type { LocationPayload, Message, MessageKind } from '../types.ts';
import { EmojiPicker } from './EmojiPicker.tsx';

interface MessageComposerProps {
  t: Translations;
  replyTo: Message | null;
  editingMsg: Message | null;
  incognitoKeyboard: boolean;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onSendText: (text: string) => Promise<void>;
  onSaveEdit: (msg: Message, newText: string) => Promise<void>;
  onSendLocation: (loc: LocationPayload) => Promise<void>;
  onSendAttachment: (
    file: Blob,
    name: string,
    mimeType: string,
    kind: MessageKind,
    durationSec?: number,
    viewOnce?: boolean
  ) => Promise<void>;
  onTyping: (active: boolean) => void;
  disabled?: boolean;
}

export function MessageComposer({
  t,
  replyTo,
  editingMsg,
  incognitoKeyboard,
  onCancelReply,
  onCancelEdit,
  onSendText,
  onSaveEdit,
  onSendLocation,
  onSendAttachment,
  onTyping,
  disabled = false,
}: MessageComposerProps) {
  const [text, setText] = useState('');
  const [viewOnce, setViewOnce] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showAttach, setShowAttach] = useState(false);
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTypingRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartRef = useRef<number>(0);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editingMsg) {
      setText(editingMsg.text);
      inputRef.current?.focus();
    }
  }, [editingMsg]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, []);

  const emitTyping = (val: string) => {
    if (val.trim().length > 0 && !isTypingRef.current) {
      isTypingRef.current = true;
      onTyping(true);
    }
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      if (isTypingRef.current) {
        isTypingRef.current = false;
        onTyping(false);
      }
    }, 1800);
  };

  const handleSubmit = async () => {
    const trimmed = text.trim();
    if (!trimmed || sending || disabled) return;
    setSending(true);
    setShowEmoji(false);
    setText('');
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTyping(false);
    }
    try {
      if (editingMsg) {
        await onSaveEdit(editingMsg, trimmed);
      } else {
        await onSendText(trimmed);
      }
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>, kind: MessageKind) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setShowAttach(false);
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setUploadError('Maximum file size is 15 MB.');
      setTimeout(() => setUploadError(null), 3500);
      return;
    }
    setSending(true);
    setUploadError(null);
    const vo = viewOnce && (kind === 'image' || kind === 'video');
    try {
      await onSendAttachment(file, file.name, file.type || 'application/octet-stream', kind, undefined, vo);
      setViewOnce(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setSending(false);
    }
  };

  const handleShareLocation = () => {
    setShowAttach(false);
    if (!navigator.geolocation) {
      void onSendLocation({ lat: 31.5204, lng: 74.3587, label: 'Shared location' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void onSendLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: 'Current location',
        });
      },
      () => {
        setUploadError('Location permission denied.');
        setTimeout(() => setUploadError(null), 3000);
      },
      { timeout: 6000 }
    );
  };

  const startVoiceRecord = async () => {
    setUploadError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setUploadError('Voice recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : 'audio/ogg';
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      const vo = viewOnce;
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (recordTimerRef.current) clearInterval(recordTimerRef.current);
        const durationSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        setRecording(false);
        setRecordSec(0);
        if (chunksRef.current.length === 0) return;
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        setSending(true);
        try {
          const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
          await onSendAttachment(blob, `voice-${Date.now()}.${ext}`, mimeType, 'voice', durationSec, vo);
          setViewOnce(false);
        } catch (err) {
          setUploadError(err instanceof Error ? err.message : 'Could not send voice note.');
        } finally {
          setSending(false);
        }
      };
      recorderRef.current = recorder;
      recordStartRef.current = Date.now();
      setRecording(true);
      setRecordSec(0);
      recorder.start();
      recordTimerRef.current = setInterval(() => {
        setRecordSec(Math.round((Date.now() - recordStartRef.current) / 1000));
      }, 500);
    } catch {
      setUploadError('Microphone permission denied.');
    }
  };

  const stopVoiceRecord = (cancel = false) => {
    if (cancel) chunksRef.current = [];
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  return (
    <div className="relative shrink-0 border-t border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] px-3 sm:px-4 py-2.5 pb-safe">
      {uploadError && (
        <div className="mb-2 rounded-lg bg-red-50 dark:bg-red-950/40 px-3 py-1.5 text-xs text-[#DC2626] dark:text-red-400">
          {uploadError}
        </div>
      )}

      {(replyTo || editingMsg) && (
        <div className="mb-2 flex items-center justify-between gap-3 rounded-xl bg-[#F1F5F9] dark:bg-[#161F29] px-3 py-2 text-xs">
          <div className="min-w-0">
            <p className="font-semibold text-[#0B6E8A] dark:text-[#5BD2EE]">
              {editingMsg ? t.edit : t.reply}
            </p>
            <p className="truncate text-[#475569] dark:text-[#CBD5E1]">
              {editingMsg ? editingMsg.text : replyTo?.text || replyTo?.attachment?.originalName || replyTo?.kind}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (editingMsg) {
                setText('');
                onCancelEdit();
              } else {
                onCancelReply();
              }
            }}
            className="h-7 w-7 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-black/5 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {showEmoji && (
        <div className="absolute bottom-full mb-2 start-3 z-30">
          <EmojiPicker
            onSelect={(emoji) => {
              setText((prev) => prev + emoji);
              inputRef.current?.focus();
            }}
          />
        </div>
      )}

      {showAttach && (
        <div className="absolute bottom-full mb-2 start-12 z-30 w-52 rounded-2xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] shadow-xl p-1.5 space-y-0.5">
          <button
            type="button"
            onClick={() => setViewOnce((v) => !v)}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium cursor-pointer ${
              viewOnce ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300' : 'hover:bg-[#F1F5F9] dark:hover:bg-[#161F29]'
            }`}
          >
            <span className="flex items-center gap-2">
              <Flame className="h-4 w-4" />
              <span>{t.viewOnce}</span>
            </span>
            <span className="text-[10px] font-semibold">{viewOnce ? 'ON' : 'OFF'}</span>
          </button>
          <div className="my-1 border-t border-[#E2E8F0] dark:border-[#1F2937]" />
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium hover:bg-[#F1F5F9] dark:hover:bg-[#161F29] cursor-pointer"
          >
            <ImageIcon className="h-4 w-4 text-[#0B6E8A] dark:text-[#5BD2EE]" />
            <span>{t.photo}</span>
          </button>
          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium hover:bg-[#F1F5F9] dark:hover:bg-[#161F29] cursor-pointer"
          >
            <Video className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            <span>{t.video}</span>
          </button>
          <button
            type="button"
            onClick={() => docInputRef.current?.click()}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium hover:bg-[#F1F5F9] dark:hover:bg-[#161F29] cursor-pointer"
          >
            <FileText className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <span>{t.document}</span>
          </button>
          <button
            type="button"
            onClick={handleShareLocation}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium hover:bg-[#F1F5F9] dark:hover:bg-[#161F29] cursor-pointer"
          >
            <MapPin className="h-4 w-4 text-rose-500" />
            <span>{t.location}</span>
          </button>
        </div>
      )}

      <input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => void handleFileChange(e, 'image')} className="hidden" />
      <input ref={videoInputRef} type="file" accept="video/mp4,video/webm,video/quicktime" onChange={(e) => void handleFileChange(e, 'video')} className="hidden" />
      <input ref={docInputRef} type="file" accept=".pdf,.doc,.docx,.xlsx,.txt,.zip" onChange={(e) => void handleFileChange(e, 'document')} className="hidden" />

      {recording ? (
        <div className="flex items-center justify-between gap-3 min-h-[44px] rounded-2xl bg-[#FEF2F2] dark:bg-red-950/35 px-4 py-1.5">
          <div className="flex items-center gap-2.5 text-sm font-medium text-[#DC2626] dark:text-red-400">
            <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626] animate-pulse" />
            <span>{t.recording}</span>
            <span className="font-mono-nums text-xs">
              {Math.floor(recordSec / 60)}:{String(recordSec % 60).padStart(2, '0')}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => stopVoiceRecord(true)} className="px-3 py-1.5 text-xs font-medium cursor-pointer">
              {t.cancel}
            </button>
            <button
              type="button"
              onClick={() => stopVoiceRecord(false)}
              className="h-9 px-3 rounded-xl bg-[#0B6E8A] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>{t.send}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-end gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              setShowEmoji((v) => !v);
              setShowAttach(false);
            }}
            aria-label="Emoji"
            className="min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center text-[#64748B] hover:bg-[#F1F5F9] dark:hover:bg-[#161F29] cursor-pointer shrink-0"
          >
            <Smile className="h-5 w-5" />
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setShowAttach((v) => !v);
              setShowEmoji(false);
            }}
            aria-label="Attach"
            className={`min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center cursor-pointer shrink-0 ${
              viewOnce
                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                : 'text-[#64748B] hover:bg-[#F1F5F9] dark:hover:bg-[#161F29]'
            }`}
          >
            <Paperclip className="h-5 w-5" />
          </button>

          <textarea
            ref={inputRef}
            rows={1}
            dir="auto"
            value={text}
            disabled={disabled}
            autoComplete={incognitoKeyboard ? 'off' : 'on'}
            autoCorrect={incognitoKeyboard ? 'off' : 'on'}
            autoCapitalize={incognitoKeyboard ? 'off' : 'sentences'}
            spellCheck={!incognitoKeyboard}
            data-form-type="other"
            onChange={(e) => {
              setText(e.target.value);
              emitTyping(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder={t.messagePlaceholder}
            className="flex-1 min-h-[42px] max-h-32 resize-none rounded-xl bg-[#F1F5F9] dark:bg-[#161F29] px-3.5 py-2.5 text-sm placeholder-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#0B6E8A]/30"
          />

          {text.trim().length > 0 ? (
            <button
              type="button"
              disabled={sending || disabled}
              onClick={() => void handleSubmit()}
              aria-label={t.send}
              className="min-h-[42px] min-w-[42px] rounded-xl bg-[#0B6E8A] hover:bg-[#095A71] disabled:opacity-50 text-white flex items-center justify-center cursor-pointer shrink-0"
            >
              <Send className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={sending || disabled}
              onClick={() => void startVoiceRecord()}
              aria-label={t.voiceNote}
              className="min-h-[42px] min-w-[42px] rounded-xl bg-[#0B6E8A]/10 hover:bg-[#0B6E8A]/18 text-[#0B6E8A] dark:bg-[#22A6C9]/15 dark:text-[#5BD2EE] flex items-center justify-center cursor-pointer shrink-0"
            >
              <Mic className="h-5 w-5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
