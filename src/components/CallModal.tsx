import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Globe2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  ShieldCheck,
  Video,
  VideoOff,
} from 'lucide-react';
import type { Translations } from '../i18n/translations.ts';
import { computeSafetyNumber } from '../lib/crypto.ts';
import { playCallRingTone } from '../lib/sound.ts';
import { realtime } from '../lib/ws.ts';
import type { CallSession, User } from '../types.ts';
import { Avatar } from './Avatar.tsx';

interface CallModalProps {
  t: Translations;
  session: CallSession;
  currentUser: User;
  defaultRelayTurn: boolean;
  onAcceptIncoming: () => void;
  onClose: () => void;
}

const TURN_URL = import.meta.env.VITE_TURN_URL as string | undefined;
const TURN_USER = import.meta.env.VITE_TURN_USERNAME as string | undefined;
const TURN_PASS = import.meta.env.VITE_TURN_CREDENTIAL as string | undefined;

function buildRtcConfig(useRelay: boolean): RTCConfiguration {
  const iceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  const hasTurn = Boolean(TURN_URL);
  if (hasTurn && TURN_URL) {
    iceServers.push({
      urls: TURN_URL,
      ...(TURN_USER ? { username: TURN_USER } : {}),
      ...(TURN_PASS ? { credential: TURN_PASS } : {}),
    });
  }
  return {
    iceServers,
    ...(useRelay && hasTurn ? { iceTransportPolicy: 'relay' } : {}),
  };
}

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function CallModal({
  t,
  session,
  currentUser,
  defaultRelayTurn,
  onAcceptIncoming,
  onClose,
}: CallModalProps) {
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(session.mode === 'audio');
  const [relayTurn, setRelayTurn] = useState(defaultRelayTurn);
  const [elapsed, setElapsed] = useState(0);
  const [mediaWarning, setMediaWarning] = useState(false);
  const [captureAlert, setCaptureAlert] = useState(false);
  const [verifyCode, setVerifyCode] = useState('••••• •••••');
  const [callShielded, setCallShielded] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const startedOfferRef = useRef(false);
  const lastCaptureWarnRef = useRef(0);

  const targetUserIds = useMemo(() => {
    if (session.isGroup && session.groupPeers?.length) {
      return session.groupPeers.map((p) => p.id).filter((id) => id !== currentUser.id);
    }
    return [session.peer.id];
  }, [currentUser.id, session.groupPeers, session.isGroup, session.peer.id]);

  // Compute call verification fingerprint
  useEffect(() => {
    void computeSafetyNumber(
      currentUser.id,
      session.peer.id,
      currentUser.publicKeyJwk,
      session.peer.publicKeyJwk
    ).then((full) => setVerifyCode(full.split(' ').slice(0, 2).join(' ')));
  }, [currentUser.id, currentUser.publicKeyJwk, session.peer.id, session.peer.publicKeyJwk]);

  // Ringtone while ringing
  useEffect(() => {
    if (session.state !== 'ringing') return;
    const stop = playCallRingTone();
    return stop;
  }, [session.state]);

  // Call duration timer
  useEffect(() => {
    if (session.state !== 'connected') return;
    const id = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [session.state]);

  // Notify both users when capture or screen sharing attempt is detected during call
  useEffect(() => {
    const emitCaptureWarning = () => {
      const now = Date.now();
      setCaptureAlert(true);
      if (now - lastCaptureWarnRef.current > 3500) {
        lastCaptureWarnRef.current = now;
        realtime.send({
          type: 'call:capture-warning',
          callId: session.callId,
          ...(session.isGroup ? { targetUserIds } : { targetUserId: session.peer.id }),
        });
      }
    };

    const onBlurOrHidden = () => {
      if (document.hidden || !document.hasFocus()) {
        setCallShielded(true);
      }
    };
    const onFocus = () => {
      if (!document.hidden) setCallShielded(false);
    };
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (
        k === 'printscreen' ||
        e.code === 'PrintScreen' ||
        ((e.metaKey || e.ctrlKey) && e.shiftKey && ['3', '4', '5', 's'].includes(k)) ||
        ((e.metaKey || e.ctrlKey) && k === 'p')
      ) {
        e.preventDefault();
        setCallShielded(true);
        emitCaptureWarning();
      }
    };

    window.addEventListener('blur', onBlurOrHidden);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onBlurOrHidden);
    window.addEventListener('keydown', onKey, true);

    // Block in-app MediaRecorder capture attempts on remote call tracks
    const OriginalRecorder = window.MediaRecorder;
    if (OriginalRecorder) {
      const ProtectedRecorder = function (
        this: MediaRecorder,
        stream: MediaStream,
        opts?: MediaRecorderOptions
      ) {
        if (remoteStreamRef.current) {
          const remoteTrackIds = new Set(remoteStreamRef.current.getTracks().map((tr) => tr.id));
          if (stream.getTracks().some((tr) => remoteTrackIds.has(tr.id))) {
            emitCaptureWarning();
            throw new DOMException('Call recording is disabled in SecureChat.', 'NotAllowedError');
          }
        }
        return new OriginalRecorder(stream, opts);
      } as unknown as typeof MediaRecorder;
      ProtectedRecorder.isTypeSupported = OriginalRecorder.isTypeSupported.bind(OriginalRecorder);
      window.MediaRecorder = ProtectedRecorder;
    }

    // Intercept screen sharing requests during an active call and warn both users
    const mediaDevices = navigator.mediaDevices;
    const originalGetDisplayMedia: MediaDevices['getDisplayMedia'] | undefined =
      mediaDevices && typeof mediaDevices.getDisplayMedia === 'function'
        ? mediaDevices.getDisplayMedia.bind(mediaDevices)
        : undefined;
    if (mediaDevices && originalGetDisplayMedia) {
      mediaDevices.getDisplayMedia = async () => {
        emitCaptureWarning();
        throw new DOMException('Screen sharing and recording are disabled during SecureChat calls.', 'NotAllowedError');
      };
    }

    // Listen for incoming capture warning from the peer
    const unsubWarn = realtime.subscribe((evt) => {
      if (evt.type === 'call:capture-warning' && evt.callId === session.callId) {
        setCaptureAlert(true);
      }
    });

    return () => {
      unsubWarn();
      if (OriginalRecorder) window.MediaRecorder = OriginalRecorder;
      if (mediaDevices && originalGetDisplayMedia) {
        mediaDevices.getDisplayMedia = originalGetDisplayMedia;
      }
      window.removeEventListener('blur', onBlurOrHidden);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onBlurOrHidden);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [session.callId, session.isGroup, session.peer.id, targetUserIds]);

  // WebRTC PeerConnection & signaling (DTLS-SRTP P2P / optional TURN relay)
  useEffect(() => {
    if (session.state !== 'connecting' && session.state !== 'connected') return;
    if (pcRef.current) return;

    let cancelled = false;
    const pc = new RTCPeerConnection(buildRtcConfig(relayTurn));
    pcRef.current = pc;

    const remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;

    pc.ontrack = (ev) => {
      ev.streams[0]?.getTracks().forEach((tr) => remoteStream.addTrack(tr));
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
      if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remoteStream;
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        realtime.send({
          type: 'webrtc:ice-candidate',
          ...(session.isGroup ? { targetUserIds } : { targetUserId: session.peer.id }),
          callId: session.callId,
          candidate: ev.candidate,
        });
      }
    };

    const initMedia = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: session.mode === 'video',
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        stream.getTracks().forEach((tr) => pc.addTrack(tr, stream));
      } catch {
        setMediaWarning(true);
      }

      if (session.direction === 'outgoing' && !startedOfferRef.current) {
        startedOfferRef.current = true;
        try {
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: session.mode === 'video',
          });
          await pc.setLocalDescription(offer);
          realtime.send({
            type: 'webrtc:offer',
            ...(session.isGroup ? { targetUserIds } : { targetUserId: session.peer.id }),
            callId: session.callId,
            offer,
          });
        } catch {
          // Ignore SDP negotiation error in sandboxed mode
        }
      }
    };

    void initMedia();

    const unsub = realtime.subscribe((evt) => {
      if (evt.callId !== session.callId) return;
      if (evt.type === 'webrtc:offer' && evt.offer) {
        void (async () => {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(evt.offer as RTCSessionDescriptionInit));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            realtime.send({
              type: 'webrtc:answer',
              targetUserId: session.peer.id,
              callId: session.callId,
              answer,
            });
          } catch {
            // Ignore SDP failure
          }
        })();
      } else if (evt.type === 'webrtc:answer' && evt.answer) {
        void pc
          .setRemoteDescription(new RTCSessionDescription(evt.answer as RTCSessionDescriptionInit))
          .catch(() => undefined);
      } else if (evt.type === 'webrtc:ice-candidate' && evt.candidate) {
        void pc
          .addIceCandidate(new RTCIceCandidate(evt.candidate as RTCIceCandidateInit))
          .catch(() => undefined);
      }
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [relayTurn, session.callId, session.direction, session.isGroup, session.mode, session.peer.id, session.state, targetUserIds]);

  // Clean up tracks and peer connection on unmount (never store call audio/video)
  useEffect(() => {
    return () => {
      localStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      localStreamRef.current = null;
      pcRef.current?.close();
      pcRef.current = null;
    };
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((tr) => {
      tr.enabled = !next;
    });
  };

  const toggleCamera = () => {
    const next = !cameraOff;
    setCameraOff(next);
    localStreamRef.current?.getVideoTracks().forEach((tr) => {
      tr.enabled = !next;
    });
  };

  const handleEnd = () => {
    realtime.send({
      type: session.state === 'ringing' && session.direction === 'incoming' ? 'call:decline' : 'call:end',
      ...(session.isGroup ? { targetUserIds } : { targetUserId: session.peer.id }),
      callId: session.callId,
    });
    localStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    pcRef.current?.close();
    onClose();
  };

  const groupPeers = session.isGroup && session.groupPeers?.length ? session.groupPeers : null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-[#0A0F14] text-white flex flex-col justify-between overflow-hidden select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {session.mode === 'video' && !groupPeers && (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          disablePictureInPicture
          className={`absolute inset-0 h-full w-full object-cover protected-media transition-opacity ${
            callShielded ? 'opacity-0' : 'opacity-100'
          }`}
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-[#0A0F14]/88 via-[#07222E]/35 to-[#0A0F14]/92 pointer-events-none" />

      {/* Top protected call banner */}
      <div className="relative z-10 px-5 pt-6 flex flex-col items-center gap-2 text-center">
        <div className="inline-flex items-center gap-2 rounded-full bg-[#0B6E8A]/35 border border-[#22A6C9]/50 px-4 py-1.5 text-xs font-semibold text-[#C8F1FA] backdrop-blur-md">
          <ShieldCheck className="h-4 w-4 text-[#5BD2EE] shrink-0" />
          <span>{t.callProtected}</span>
        </div>
        <p className="text-[11px] text-slate-300/90 max-w-sm">
          {t.recordingBlockedNotice}
        </p>

        {relayTurn && (
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#5BD2EE]">
            <Globe2 className="h-3.5 w-3.5" />
            <span>
              {t.turnRelayActive}
              {!TURN_URL ? ' (configure VITE_TURN_URL for relay)' : ''}
            </span>
          </div>
        )}

        {captureAlert && (
          <div
            role="alert"
            className="mt-1 inline-flex items-center gap-2 rounded-xl bg-amber-950/90 border border-amber-500/60 px-4 py-2 text-xs font-semibold text-amber-200 max-w-md"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>{t.captureWarningBoth}</span>
            <button
              type="button"
              onClick={() => setCaptureAlert(false)}
              className="ms-1 underline text-amber-100 cursor-pointer"
            >
              OK
            </button>
          </div>
        )}
      </div>

      {/* Center caller identity or group participant grid */}
      <div
        className={`relative z-10 flex flex-col items-center text-center px-6 transition-all ${
          callShielded ? 'blur-2xl opacity-15' : ''
        }`}
      >
        {groupPeers ? (
          <div className="w-full max-w-lg">
            <h2 className="text-lg font-semibold mb-4">{t.groupCall} · {session.peer.displayName}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[currentUser, ...groupPeers.filter((p) => p.id !== currentUser.id)].slice(0, 6).map((member) => (
                <div
                  key={member.id}
                  className="rounded-2xl border border-white/15 bg-white/5 backdrop-blur-sm p-4 flex flex-col items-center gap-2"
                >
                  <Avatar src={member.avatarUrl} name={member.displayName} size="lg" protectedMedia />
                  <p className="text-xs font-medium truncate max-w-full">
                    {member.id === currentUser.id ? `${member.displayName} (You)` : member.displayName}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <Avatar src={session.peer.avatarUrl} name={session.peer.displayName} size="xl" protectedMedia />
            <h2 className="mt-5 text-2xl font-semibold tracking-tight">{session.peer.displayName}</h2>
          </>
        )}

        <p className="mt-3 text-sm text-slate-300 font-mono-nums">
          {session.state === 'ringing'
            ? session.direction === 'incoming'
              ? `${t.incomingCall} · ${session.mode === 'video' ? t.videoCall : t.voiceCall}`
              : t.calling
            : session.state === 'connecting'
              ? t.connecting
              : formatTimer(elapsed)}
        </p>
        <p className="mt-1.5 text-[11px] text-slate-400 font-mono-nums" dir="ltr">
          {t.safetyNumber}: {verifyCode}
        </p>
        {mediaWarning && (
          <p className="mt-3 max-w-xs text-[11px] text-amber-300/90 bg-amber-950/50 border border-amber-500/30 rounded-lg px-3 py-1.5">
            {t.mediaFallbackNote}
          </p>
        )}
      </div>

      {/* Local PiP preview for video calls */}
      {session.mode === 'video' && !cameraOff && !callShielded && (
        <div className="relative sm:absolute sm:bottom-28 sm:end-6 z-20 mx-auto sm:mx-0 w-28 sm:w-36 aspect-[3/4] rounded-2xl overflow-hidden border border-white/20 bg-slate-900 shadow-2xl">
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            disablePictureInPicture
            className="h-full w-full object-cover scale-x-[-1] protected-media"
          />
        </div>
      )}

      {/* Privacy blank veil when unfocused or screenshot attempted during call */}
      {callShielded && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#0A0F14]/96 px-6 text-center">
          <ShieldCheck className="h-12 w-12 text-[#5BD2EE] mb-3" />
          <p className="text-lg font-semibold">{t.screenshotsDisabled}</p>
          <p className="mt-1 text-xs text-slate-400">{t.callProtected}</p>
          <button
            type="button"
            onClick={() => setCallShielded(false)}
            className="mt-5 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0B6E8A] hover:bg-[#095A71] text-xs font-semibold cursor-pointer"
          >
            {t.dismissShield}
          </button>
        </div>
      )}

      {/* Bottom controls — STRICTLY NO RECORD BUTTON */}
      <div className="relative z-20 pb-10 pt-4 px-6 flex items-center justify-center gap-3 sm:gap-4">
        {session.state === 'ringing' && session.direction === 'incoming' ? (
          <>
            <button
              type="button"
              onClick={handleEnd}
              className="h-14 px-7 rounded-full bg-[#DC2626] hover:bg-red-700 text-white text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <PhoneOff className="h-5 w-5" />
              <span>{t.decline}</span>
            </button>
            <button
              type="button"
              onClick={onAcceptIncoming}
              className="h-14 px-7 rounded-full bg-[#0B6E8A] hover:bg-[#095A71] text-white text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Phone className="h-5 w-5" />
              <span>{t.accept}</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleMute}
              title={muted ? t.unmute : t.mute}
              className={`h-14 w-14 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                muted ? 'bg-white text-[#0A0F14]' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>
            {session.mode === 'video' && (
              <button
                type="button"
                onClick={toggleCamera}
                title={cameraOff ? t.cameraOn : t.cameraOff}
                className={`h-14 w-14 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  cameraOff ? 'bg-white text-[#0A0F14]' : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
              >
                {cameraOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setRelayTurn((v) => !v)}
              title={t.turnRelayActive}
              className={`h-14 w-14 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                relayTurn ? 'bg-[#0B6E8A] text-white' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              <Globe2 className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={handleEnd}
              title={t.endCall}
              className="h-14 px-7 rounded-full bg-[#DC2626] hover:bg-red-700 text-white flex items-center justify-center gap-2 text-sm font-semibold transition-colors cursor-pointer"
            >
              <PhoneOff className="h-5 w-5" />
              <span className="hidden sm:inline">{t.endCall}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
