import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  CornerUpLeft,
  Download,
  FileText,
  Flame,
  Forward,
  Lock,
  MapPin,
  Pause,
  Pencil,
  Play,
  Shield,
  Star,
  Timer,
  Trash2,
} from 'lucide-react';
import type { Translations } from '../i18n/translations.ts';
import { api } from '../lib/api.ts';
import { decryptMediaBlob } from '../lib/crypto.ts';
import type { Message, User } from '../types.ts';

interface MessageBubbleProps {
  t: Translations;
  message: Message;
  currentUserId: string;
  isMine: boolean;
  showSenderName: boolean;
  sender?: User;
  preventMediaSave: boolean;
  disableCopy: boolean;
  onReply: (msg: Message) => void;
  onEdit: (msg: Message) => void;
  onStar: (msg: Message) => void;
  onForward: (msg: Message) => void;
  onDelete: (msg: Message) => void;
  onOpenMedia: (msg: Message, resolvedUrl: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(sec = 0): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function VoicePlayer({ src, durationSec, isMine }: { src: string; durationSec?: number; isMine: boolean }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const bars = [14, 24, 18, 30, 22, 12, 28, 34, 20, 16, 26, 32, 22, 14, 24, 18, 28, 16, 22, 12];

  return (
    <div className="flex items-center gap-2.5 min-w-[200px] sm:min-w-[230px]">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setElapsed(0);
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (el.duration > 0) {
            setProgress((el.currentTime / el.duration) * 100);
            setElapsed(el.currentTime);
          }
        }}
        className="hidden"
      />
      <button
        type="button"
        onClick={() => {
          const el = audioRef.current;
          if (!el) return;
          if (el.paused) void el.play().catch(() => undefined);
          else el.pause();
        }}
        className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
          isMine ? 'bg-white/20 text-white' : 'bg-[#0B6E8A]/12 text-[#0B6E8A] dark:bg-[#22A6C9]/20 dark:text-[#5BD2EE]'
        }`}
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ms-0.5" />}
      </button>
      <div className="flex-1 flex flex-col gap-1">
        <div className="flex items-center gap-[3px] h-7">
          {bars.map((h, idx) => (
            <span
              key={idx}
              style={{ height: `${Math.max(25, (h / 34) * 100)}%` }}
              className={`flex-1 rounded-full ${
                (idx / bars.length) * 100 <= progress
                  ? isMine
                    ? 'bg-white'
                    : 'bg-[#0B6E8A] dark:bg-[#5BD2EE]'
                  : isMine
                    ? 'bg-white/35'
                    : 'bg-slate-300 dark:bg-slate-600'
              }`}
            />
          ))}
        </div>
        <span className={`text-[10px] font-mono-nums ${isMine ? 'text-white/80' : 'text-[#64748B]'}`}>
          {playing ? formatDuration(elapsed) : formatDuration(durationSec ?? elapsed)}
        </span>
      </div>
    </div>
  );
}

export function MessageBubble({
  t,
  message,
  currentUserId,
  isMine,
  showSenderName,
  sender,
  preventMediaSave,
  disableCopy,
  onReply,
  onEdit,
  onStar,
  onForward,
  onDelete,
  onOpenMedia,
}: MessageBubbleProps) {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(
    message.attachment && !message.attachment.encryptedBlob ? `/api/media/${message.attachment.id}` : null
  );

  // Decrypt client-side encrypted media blobs in memory
  useEffect(() => {
    let createdObjUrl: string | null = null;
    const att = message.attachment;
    if (!att || !att.encryptedBlob || !att.mediaIv) {
      setResolvedUrl(att ? `/api/media/${att.id}` : null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const buf = await api.fetchMediaArrayBuffer(att.id);
        const url = await decryptMediaBlob(
          currentUserId,
          buf,
          att.mediaIv!,
          att.mimeType,
          att.senderPublicKey,
          att.peerPublicKey
        );
        if (!cancelled && url) {
          createdObjUrl = url;
          setResolvedUrl(url);
        }
      } catch {
        // Leave null if unavailable
      }
    })();
    return () => {
      cancelled = true;
      if (createdObjUrl) URL.revokeObjectURL(createdObjUrl);
    };
  }, [message.attachment?.id, message.attachment?.encryptedBlob, currentUserId]);

  if (message.kind === 'system') {
    return (
      <div className="flex justify-center my-2 px-4">
        <p className="inline-flex items-center gap-1.5 text-[11px] text-[#475569] dark:text-[#94A3B8] text-center bg-[#EBF0F5] dark:bg-[#141D26] px-3 py-1.5 rounded-full max-w-md leading-relaxed">
          <Lock className="h-3 w-3 shrink-0" />
          <span>{message.text}</span>
        </p>
      </div>
    );
  }

  const time = new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const isStarred = Boolean(message.starredBy?.includes(currentUserId));
  const viewedOnce = Boolean(
    message.viewOnce && (message.viewedBy?.includes(currentUserId) || (!message.attachment && !isMine))
  );

  return (
    <div className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'} px-3 sm:px-5 my-1`}>
      <div className={`flex items-end gap-1.5 max-w-[85%] sm:max-w-[70%] ${isMine ? 'flex-row' : 'flex-row-reverse'}`}>
        {!message.deletedForAll && (
          <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 mb-1">
            <button
              type="button"
              onClick={() => onReply(message)}
              title={t.reply}
              className="h-7 w-7 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#E2E8F0] dark:hover:bg-[#17222D] cursor-pointer"
            >
              <CornerUpLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onStar(message)}
              title={isStarred ? t.unstar : t.star}
              className={`h-7 w-7 rounded-lg flex items-center justify-center hover:bg-[#E2E8F0] dark:hover:bg-[#17222D] cursor-pointer ${
                isStarred ? 'text-amber-500' : 'text-[#64748B]'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${isStarred ? 'fill-current' : ''}`} />
            </button>
            {isMine && message.kind === 'text' && (
              <button
                type="button"
                onClick={() => onEdit(message)}
                title={t.edit}
                className="h-7 w-7 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#E2E8F0] dark:hover:bg-[#17222D] cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            {!preventMediaSave && !message.viewOnce && (
              <button
                type="button"
                onClick={() => onForward(message)}
                title={t.forward}
                className="h-7 w-7 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#E2E8F0] dark:hover:bg-[#17222D] cursor-pointer"
              >
                <Forward className="h-3.5 w-3.5" />
              </button>
            )}
            {isMine && (
              <button
                type="button"
                onClick={() => onDelete(message)}
                title={t.deleteForEveryone}
                className="h-7 w-7 rounded-lg flex items-center justify-center text-[#64748B] hover:text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        <div
          className={`rounded-2xl px-3.5 py-2.5 shadow-sm ${
            message.deletedForAll
              ? 'bg-[#EBF0F5] dark:bg-[#141D26] text-[#64748B] italic text-xs'
              : isMine
                ? 'bg-[#0B6E8A] dark:bg-[#0E7490] text-white rounded-ee-md'
                : 'bg-white dark:bg-[#161F29] text-[#0F172A] dark:text-[#F1F5F9] border border-[#E2E8F0] dark:border-[#1F2937] rounded-es-md'
          } ${disableCopy ? 'no-select-text' : ''}`}
          onCopy={disableCopy ? (e) => e.preventDefault() : undefined}
          onContextMenu={preventMediaSave || disableCopy ? (e) => e.preventDefault() : undefined}
        >
          {showSenderName && sender && !message.deletedForAll && (
            <p className="text-[11px] font-semibold text-[#0B6E8A] dark:text-[#5BD2EE] mb-1">
              {sender.displayName}
            </p>
          )}

          {message.forwardedFrom && !message.deletedForAll && (
            <p className={`text-[11px] italic mb-1 flex items-center gap-1 ${isMine ? 'text-white/75' : 'text-[#64748B]'}`}>
              <Forward className="h-3 w-3" />
              <span>{t.forwarded}</span>
            </p>
          )}

          {message.replyPreview && !message.deletedForAll && (
            <div className={`mb-2 rounded-lg px-2.5 py-1.5 text-xs ${isMine ? 'bg-white/15' : 'bg-[#F1F5F9] dark:bg-[#0D131A]'}`}>
              <p className="truncate">{message.replyPreview}</p>
            </div>
          )}

          {message.deletedForAll ? (
            <span>{t.deletedMessage}</span>
          ) : message.viewOnce ? (
            <button
              type="button"
              disabled={viewedOnce || !resolvedUrl}
              onClick={() => resolvedUrl && onOpenMedia(message, resolvedUrl)}
              className={`flex items-center gap-2.5 min-w-[180px] rounded-xl px-3 py-2 text-xs font-medium cursor-pointer disabled:opacity-60 disabled:cursor-default ${
                isMine ? 'bg-white/15 text-white' : 'bg-[#F1F5F9] dark:bg-[#0D131A] text-[#0F172A] dark:text-[#F1F5F9]'
              }`}
            >
              <Flame className="h-4 w-4 text-amber-400 shrink-0" />
              <span>{viewedOnce ? t.viewOnceOpened : t.tapToViewOnce}</span>
            </button>
          ) : (
            <div className="space-y-1.5">
              {message.kind === 'image' && resolvedUrl && (
                <button
                  type="button"
                  onClick={() => onOpenMedia(message, resolvedUrl)}
                  className="block rounded-xl overflow-hidden cursor-pointer max-w-[280px]"
                >
                  <img
                    src={resolvedUrl}
                    alt={message.attachment?.originalName || 'Photo'}
                    referrerPolicy="no-referrer"
                    draggable={!preventMediaSave}
                    onContextMenu={preventMediaSave ? (e) => e.preventDefault() : undefined}
                    className={`max-h-72 w-full object-cover ${preventMediaSave ? 'protected-media' : ''}`}
                  />
                </button>
              )}

              {message.kind === 'video' && resolvedUrl && (
                <div className="rounded-xl overflow-hidden max-w-[280px] bg-black">
                  <video
                    src={resolvedUrl}
                    controls
                    playsInline
                    controlsList={preventMediaSave ? 'nodownload noplaybackrate' : undefined}
                    disablePictureInPicture={preventMediaSave}
                    className={`max-h-72 w-full ${preventMediaSave ? 'protected-media' : ''}`}
                  />
                </div>
              )}

              {message.kind === 'voice' && resolvedUrl && (
                <VoicePlayer src={resolvedUrl} durationSec={message.attachment?.durationSec} isMine={isMine} />
              )}

              {message.kind === 'location' && message.location && (
                <div
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 min-w-[220px] ${
                    isMine ? 'bg-white/15' : 'bg-[#F5F7FA] dark:bg-[#0D131A] border border-[#E2E8F0] dark:border-[#1F2937]'
                  }`}
                >
                  <div className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${isMine ? 'bg-white/20' : 'bg-[#0B6E8A]/12 text-[#0B6E8A] dark:text-[#5BD2EE]'}`}>
                    <MapPin className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{message.location.label || t.location}</p>
                    <p className={`text-[11px] font-mono-nums ${isMine ? 'text-white/80' : 'text-[#64748B]'}`} dir="ltr">
                      {message.location.lat.toFixed(4)}, {message.location.lng.toFixed(4)}
                    </p>
                  </div>
                </div>
              )}

              {message.kind === 'document' && message.attachment && (
                <div
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 min-w-[210px] ${
                    isMine ? 'bg-white/15' : 'bg-[#F5F7FA] dark:bg-[#0D131A] border border-[#E2E8F0] dark:border-[#1F2937]'
                  }`}
                >
                  <div className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${isMine ? 'bg-white/20' : 'bg-[#0B6E8A]/12 text-[#0B6E8A]'}`}>
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium truncate">{message.attachment.originalName}</p>
                    <p className={`text-[10px] tabular-nums ${isMine ? 'text-white/75' : 'text-[#64748B]'}`}>
                      {formatBytes(message.attachment.size)}
                      {message.attachment.encryptedBlob ? ' · E2EE' : ''}
                    </p>
                  </div>
                  {preventMediaSave ? (
                    <Shield className="h-4 w-4 opacity-70" />
                  ) : (
                    resolvedUrl && (
                      <a
                        href={resolvedUrl}
                        download={message.attachment.originalName}
                        title={t.download}
                        className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-black/10"
                      >
                        <Download className="h-4 w-4" />
                      </a>
                    )
                  )}
                </div>
              )}

              {message.text && (
                <p dir="auto" className="text-sm leading-relaxed whitespace-pre-wrap break-words script-leading">
                  {message.text}
                </p>
              )}
            </div>
          )}

          <div
            className={`mt-1 flex items-center justify-end gap-1 text-[10px] tabular-nums ${
              isMine && !message.deletedForAll ? 'text-white/75' : 'text-[#64748B]'
            }`}
          >
            {isStarred && <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />}
            {message.editedAt && <span>{t.edited}</span>}
            {message.expiresAt && !message.deletedForAll && <Timer className="h-2.5 w-2.5" />}
            {(message.encrypted || message.attachment?.encryptedBlob) && !message.deletedForAll && (
              <Lock className="h-2.5 w-2.5" />
            )}
            <span>{time}</span>
            {isMine && !message.deletedForAll && (
              message.status === 'read' ? (
                <CheckCheck className="h-3.5 w-3.5 text-cyan-200" />
              ) : message.status === 'delivered' ? (
                <CheckCheck className="h-3.5 w-3.5 opacity-80" />
              ) : (
                <Check className="h-3.5 w-3.5 opacity-80" />
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
