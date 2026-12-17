'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import { getApiBaseUrl } from '@/lib/api-config';
import { LiveKitRoomView } from './LiveKitRoomView';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  AlertCircle,
  Wifi,
  Maximize2,
  Minimize2,
  Clock,
  User,
} from 'lucide-react';

interface TelemedicineVideoRoomProps {
  sessionId: string;
  localRole: 'DOCTOR' | 'PATIENT';
  localLabel: string;
  remoteLabel: string;
  livekitUrl?: string | null;
  livekitToken?: string | null;
  onEndCall?: () => void;
}

function getFallbackIceServers(): RTCIceServer[] {
  const configured = process.env.NEXT_PUBLIC_WEBRTC_ICE_SERVERS;
  if (configured) {
    try {
      const parsed = JSON.parse(configured);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {}
  }
  return [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
}

export function TelemedicineVideoRoom({
  sessionId,
  localRole,
  localLabel,
  remoteLabel,
  livekitUrl,
  livekitToken,
  onEndCall,
}: TelemedicineVideoRoomProps) {
  if (livekitUrl && livekitToken) {
    return (
      <LiveKitRoomView
        livekitUrl={livekitUrl}
        token={livekitToken}
        localRole={localRole}
        localLabel={localLabel}
        remoteLabel={remoteLabel}
        onEndCall={onEndCall}
      />
    );
  }
  return (
    <WebRtcFallbackRoom
      sessionId={sessionId}
      localRole={localRole}
      localLabel={localLabel}
      remoteLabel={remoteLabel}
      onEndCall={onEndCall}
    />
  );
}

function WebRtcFallbackRoom({
  sessionId,
  localRole,
  localLabel,
  remoteLabel,
  onEndCall,
}: TelemedicineVideoRoomProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  const [isMicOn, setIsMicOn] = useState(true);
  const [isCamOn, setIsCamOn] = useState(true);
  const [remoteMicOn, setRemoteMicOn] = useState(true);
  const [remoteCamOn, setRemoteCamOn] = useState(true);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [activeDeviceIndex, setActiveDeviceIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [durationSeconds, setDurationSeconds] = useState(0);

  const [connectionState, setConnectionState] = useState<
    'initializing' | 'waiting' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'failed'
  >('initializing');
  const [hasRemoteStream, setHasRemoteStream] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);
  const videoStageRef = useRef<HTMLDivElement | null>(null);
  const pipRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{ dragging: boolean; startX: number; startY: number; origX: number; origY: number }>({
    dragging: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });
  const [pipPos, setPipPos] = useState<{ x: number; y: number } | null>(null);

  const cleanupRtc = useCallback(() => {
    try {
      if (socketRef.current) {
        socketRef.current.emit('telemed:leave', { sessionId });
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    } catch {}
    try {
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
    } catch {}
    try {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
    } catch {}
    remoteStreamRef.current = null;
    pendingIceRef.current = [];
    setHasRemoteStream(false);
  }, [sessionId]);

  useEffect(() => {
    if (connectionState !== 'connected') return;
    const timer = setInterval(() => {
      setDurationSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [connectionState]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const startRtc = async () => {
      cleanupRtc();
      setMediaError(null);
      setConnectionState('initializing');
      setDurationSeconds(0);

      const rawToken =
        typeof window !== 'undefined'
          ? localStorage.getItem('medinexa_token') || localStorage.getItem('token')
          : null;
      const realJwt = rawToken && !rawToken.startsWith('demo_patient_token_') ? rawToken : null;

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setMediaError('Camera and microphone access requires a modern browser over HTTPS or localhost.');
        setConnectionState('failed');
        return;
      }

      const apiUrl = getApiBaseUrl();
      let iceServers = getFallbackIceServers();
      try {
        const iceRes = await fetch(`${apiUrl}/telemedicine/ice-servers`, {
          credentials: 'include',
          headers: realJwt ? { Authorization: `Bearer ${realJwt}` } : {},
        });
        if (iceRes.ok) {
          const iceData = await iceRes.json();
          if (Array.isArray(iceData?.iceServers) && iceData.iceServers.length > 0) {
            iceServers = iceData.iceServers;
          }
        }
      } catch {}

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        setIsCamOn(true);
        setIsMicOn(true);
      } catch (err: any) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
          setIsCamOn(false);
          setIsMicOn(true);
          setMediaError('Camera permission denied or unavailable. Joined with audio only.');
        } catch {
          setMediaError(
            err?.name === 'NotAllowedError'
              ? 'Camera and microphone permissions were denied. Please allow access in browser settings and retry.'
              : 'Unable to access camera or microphone.',
          );
          setConnectionState('failed');
          return;
        }
      }

      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        setVideoDevices(devices.filter((d) => d.kind === 'videoinput'));
      } catch {}

      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        localVideoRef.current.play().catch(() => {});
      }

      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;
      remoteStreamRef.current = new MediaStream();

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.ontrack = (event) => {
        const targetStream = remoteStreamRef.current || new MediaStream();
        remoteStreamRef.current = targetStream;

        if (event.streams && event.streams[0]) {
          event.streams[0].getTracks().forEach((track) => {
            if (!targetStream.getTracks().some((t) => t.id === track.id)) {
              targetStream.addTrack(track);
            }
          });
        } else if (event.track) {
          if (!targetStream.getTracks().some((t) => t.id === event.track.id)) {
            targetStream.addTrack(event.track);
          }
        }

        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = targetStream;
          remoteVideoRef.current.play().catch(() => {});
          setHasRemoteStream(true);
          setConnectionState('connected');
        }
      };

      const wsUrl = apiUrl.replace(/\/api\/v1$/, '');
      const isDemoSession = !realJwt && (sessionId.startsWith('demo-') || Boolean(rawToken?.startsWith('demo_patient_token_')));

      // Optional local BroadcastChannel relay for demo/same-browser testing alongside Socket.IO
      let bc: BroadcastChannel | null = null;
      try {
        if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
          bc = new BroadcastChannel(`telemed_rtc_${sessionId}`);
        }
      } catch {}

      const socket = io(`${wsUrl}/events`, {
        auth: realJwt ? { token: realJwt } : {},
        withCredentials: true,
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 5,
      });
      socketRef.current = socket;

      const emitSignal = (event: string, payload: Record<string, any>) => {
        if (socket.connected) {
          socket.emit(event, payload);
        }
        try {
          bc?.postMessage({ event, senderRole: localRole, ...payload });
        } catch {}
      };

      const createAndSendOffer = async (iceRestart = false) => {
        if (pc.signalingState !== 'stable' && !iceRestart) return;
        try {
          setConnectionState(iceRestart ? 'reconnecting' : 'connecting');
          const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
          await pc.setLocalDescription(offer);
          emitSignal('telemed:offer', { sessionId, sdp: offer });
        } catch {}
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') setConnectionState('connected');
        else if (st === 'connecting') setConnectionState('connecting');
        else if (st === 'disconnected') {
          setConnectionState('reconnecting');
          if (localRole === 'DOCTOR') {
            createAndSendOffer(true);
          }
        } else if (st === 'failed') {
          setConnectionState('failed');
          setMediaError('Peer-to-peer connection lost. Click Retry to reconnect.');
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          emitSignal('telemed:ice-candidate', {
            sessionId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      const flushPendingIce = async () => {
        while (pendingIceRef.current.length > 0) {
          const cand = pendingIceRef.current.shift();
          if (cand) {
            await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
        }
      };

      socket.on('connect', () => {
        setConnectionState('waiting');
        socket.emit('telemed:join', { sessionId });
      });

      socket.on('telemed:error', (payload: any) => {
        if (isDemoSession) {
          // Demo session falls back gracefully to waiting state + BroadcastChannel peer signaling
          setConnectionState('waiting');
          return;
        }
        setMediaError(payload?.message || 'Unable to authorize video consultation room.');
        setConnectionState('failed');
      });

      if (bc) {
        setConnectionState((prev) => (prev === 'initializing' ? 'waiting' : prev));
        bc.postMessage({ event: 'telemed:peer-joined', senderRole: localRole, sessionId });
        bc.onmessage = async (ev) => {
          const msg = ev.data;
          if (!msg || msg.senderRole === localRole) return;
          if (msg.event === 'telemed:peer-joined') {
            if (localRole === 'DOCTOR') {
              await createAndSendOffer(false);
            }
          } else if (msg.event === 'telemed:offer' && msg.sdp) {
            try {
              setConnectionState('connecting');
              await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
              await flushPendingIce();
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              bc?.postMessage({ event: 'telemed:answer', senderRole: localRole, sessionId, sdp: answer });
            } catch {}
          } else if (msg.event === 'telemed:answer' && msg.sdp) {
            try {
              await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
              await flushPendingIce();
            } catch {}
          } else if (msg.event === 'telemed:ice-candidate' && msg.candidate) {
            if (pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
            } else {
              pendingIceRef.current.push(msg.candidate);
            }
          } else if (msg.event === 'telemed:call-ended') {
            cleanupRtc();
            onEndCall?.();
          }
        };
      }

      // Handles the case where Patient joined BEFORE Doctor
      socket.on('telemed:room-peers', async (payload: { peers?: Array<{ userId?: string; role?: string }> }) => {
        if (localRole === 'DOCTOR' && Array.isArray(payload?.peers) && payload.peers.length > 0) {
          await createAndSendOffer(false);
        }
      });

      // Handles the case where Doctor joined BEFORE Patient
      socket.on('telemed:peer-joined', async () => {
        if (localRole === 'DOCTOR') {
          await createAndSendOffer(false);
        }
        socket.emit('telemed:media-state', {
          sessionId,
          isMicOn: localStreamRef.current?.getAudioTracks().some((t) => t.enabled) ?? true,
          isCamOn: localStreamRef.current?.getVideoTracks().some((t) => t.enabled) ?? true,
        });
      });

      socket.on('telemed:offer', async (payload: { sdp: RTCSessionDescriptionInit }) => {
        if (!payload?.sdp) return;
        try {
          setConnectionState('connecting');
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          await flushPendingIce();
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('telemed:answer', { sessionId, sdp: answer });
        } catch {}
      });

      socket.on('telemed:answer', async (payload: { sdp: RTCSessionDescriptionInit }) => {
        if (!payload?.sdp) return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          await flushPendingIce();
        } catch {}
      });

      socket.on('telemed:ice-candidate', async (payload: { candidate: RTCIceCandidateInit }) => {
        if (!payload?.candidate) return;
        if (pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
        } else {
          pendingIceRef.current.push(payload.candidate);
        }
      });

      socket.on('telemed:media-state', (payload: { isMicOn?: boolean; isCamOn?: boolean }) => {
        if (typeof payload?.isMicOn === 'boolean') setRemoteMicOn(payload.isMicOn);
        if (typeof payload?.isCamOn === 'boolean') setRemoteCamOn(payload.isCamOn);
      });

      socket.on('telemed:peer-left', () => {
        setHasRemoteStream(false);
        setConnectionState('waiting');
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = null;
        }
        remoteStreamRef.current = new MediaStream();
      });

      socket.on('telemed:call-ended', () => {
        setHasRemoteStream(false);
        setConnectionState('disconnected');
        setMediaError(`${remoteLabel} ended the consultation session.`);
      });
    };

    startRtc();
    return () => {
      cancelled = true;
      cleanupRtc();
    };
  }, [sessionId, localRole, remoteLabel, retryCounter, cleanupRtc]);

  const emitMediaState = (nextMic: boolean, nextCam: boolean) => {
    socketRef.current?.emit('telemed:media-state', {
      sessionId,
      isMicOn: nextMic,
      isCamOn: nextCam,
    });
  };

  const toggleMic = () => {
    const next = !isMicOn;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setIsMicOn(next);
    emitMediaState(next, isCamOn);
  };

  const toggleCam = () => {
    const next = !isCamOn;
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    setIsCamOn(next);
    emitMediaState(isMicOn, next);
  };

  const handleSwitchCamera = async () => {
    if (videoDevices.length < 2 || !localStreamRef.current) return;
    const nextIndex = (activeDeviceIndex + 1) % videoDevices.length;
    const targetDevice = videoDevices[nextIndex];
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: targetDevice.deviceId } },
        audio: false,
      });
      const newVideoTrack = newStream.getVideoTracks()[0];
      if (!newVideoTrack) return;

      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(newVideoTrack);
      }

      const oldTracks = localStreamRef.current.getVideoTracks();
      oldTracks.forEach((t) => {
        localStreamRef.current?.removeTrack(t);
        t.stop();
      });
      newVideoTrack.enabled = isCamOn;
      localStreamRef.current.addTrack(newVideoTrack);

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
        localVideoRef.current.play().catch(() => {});
      }
      setActiveDeviceIndex(nextIndex);
    } catch {
      setMediaError('Unable to switch camera. Please verify browser camera permissions.');
    }
  };

  const handleToggleFullscreen = async () => {
    if (!containerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {}
  };

  const executeEndCall = () => {
    socketRef.current?.emit('telemed:call-ended', { sessionId, endedBy: localRole });
    cleanupRtc();
    setConfirmEndOpen(false);
    onEndCall?.();
  };

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const s = sec % 60;
    return `${mins.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div ref={containerRef} className="space-y-4">
      <div ref={videoStageRef} className="relative aspect-video rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden flex items-center justify-center">
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className={`w-full h-full object-cover ${hasRemoteStream && remoteCamOn ? 'block' : 'hidden'}`}
        />

        {(!hasRemoteStream || !remoteCamOn) && (
          <div className="text-center px-6 space-y-3">
            {hasRemoteStream && !remoteCamOn ? (
              <div className="flex flex-col items-center gap-2">
                <div className="w-16 h-16 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300">
                  <VideoOff className="w-7 h-7" />
                </div>
                <p className="text-sm font-bold text-white">{remoteLabel}</p>
                <p className="text-xs text-slate-400">Camera is turned off</p>
              </div>
            ) : (
              <>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-800 text-xs font-semibold text-slate-300">
                  <Wifi className="w-3.5 h-3.5 text-sky-400" />
                  <span>
                    {connectionState === 'failed'
                      ? 'Connection failed'
                      : connectionState === 'connecting' || connectionState === 'reconnecting'
                        ? `Connecting to ${remoteLabel}...`
                        : `Waiting for ${remoteLabel} to join...`}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Live remote camera video will appear automatically once {remoteLabel} connects.
                </p>
              </>
            )}
          </div>
        )}

        {/* Top-Left Status & Duration Pill */}
        <div className="absolute top-3 left-3 flex items-center gap-2">
          <div className="px-3 py-1 rounded-full bg-slate-950/80 border border-slate-800 text-[11px] font-bold text-white flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                connectionState === 'connected'
                  ? 'bg-emerald-500'
                  : connectionState === 'failed'
                    ? 'bg-rose-500'
                    : 'bg-amber-400 animate-pulse'
              }`}
            />
            <span>
              {connectionState === 'connected'
                ? `Connected (${remoteLabel})`
                : connectionState.toUpperCase()}
            </span>
          </div>

          {connectionState === 'connected' && (
            <div className="px-2.5 py-1 rounded-full bg-slate-950/80 border border-slate-800 text-[11px] font-mono font-bold text-emerald-300 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              <span>{formatDuration(durationSeconds)}</span>
            </div>
          )}

          {hasRemoteStream && !remoteMicOn && (
            <div className="px-2.5 py-1 rounded-full bg-rose-950/90 border border-rose-700 text-[11px] font-bold text-rose-200 flex items-center gap-1">
              <MicOff className="w-3 h-3" />
              <span>{remoteLabel} Muted</span>
            </div>
          )}
        </div>

        {/* Fullscreen Button */}
        <button
          type="button"
          onClick={handleToggleFullscreen}
          title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          className="absolute top-3 right-3 p-2 rounded-xl bg-slate-950/80 hover:bg-slate-800 border border-slate-800 text-white cursor-pointer transition"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>

        {/* Draggable Local Camera Self-View (drag anywhere inside video screen) */}
        <div
          ref={pipRef}
          onPointerDown={(e) => {
            if (!videoStageRef.current || !pipRef.current) return;
            const stageRect = videoStageRef.current.getBoundingClientRect();
            const pipRect = pipRef.current.getBoundingClientRect();
            const currentX = pipPos ? pipPos.x : pipRect.left - stageRect.left;
            const currentY = pipPos ? pipPos.y : pipRect.top - stageRect.top;
            dragStateRef.current = {
              dragging: true,
              startX: e.clientX,
              startY: e.clientY,
              origX: currentX,
              origY: currentY,
            };
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!dragStateRef.current.dragging || !videoStageRef.current || !pipRef.current) return;
            const stageRect = videoStageRef.current.getBoundingClientRect();
            const pipRect = pipRef.current.getBoundingClientRect();
            const maxX = Math.max(0, stageRect.width - pipRect.width - 8);
            const maxY = Math.max(0, stageRect.height - pipRect.height - 8);
            const nextX = Math.min(Math.max(8, dragStateRef.current.origX + (e.clientX - dragStateRef.current.startX)), maxX);
            const nextY = Math.min(Math.max(8, dragStateRef.current.origY + (e.clientY - dragStateRef.current.startY)), maxY);
            setPipPos({ x: nextX, y: nextY });
          }}
          onPointerUp={() => {
            dragStateRef.current.dragging = false;
          }}
          onPointerCancel={() => {
            dragStateRef.current.dragging = false;
          }}
          style={pipPos ? { left: `${pipPos.x}px`, top: `${pipPos.y}px` } : undefined}
          title="Drag anywhere on screen"
          className={`absolute ${pipPos ? '' : 'bottom-4 right-4'} w-36 sm:w-52 aspect-video rounded-xl bg-slate-800 border-2 border-slate-700 overflow-hidden shadow-xl flex items-center justify-center cursor-grab active:cursor-grabbing touch-none select-none z-20`}
        >
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className={`w-full h-full object-cover ${isCamOn ? 'block' : 'hidden'}`}
          />
          {!isCamOn && (
            <div className="flex flex-col items-center gap-1 text-slate-400">
              <User className="w-5 h-5" />
              <span className="text-[10px] font-bold">Camera Off</span>
            </div>
          )}
          <span className="absolute bottom-1.5 left-2 px-2 py-0.5 rounded bg-slate-950/75 text-[10px] font-bold text-white flex items-center gap-1">
            {!isMicOn && <MicOff className="w-2.5 h-2.5 text-rose-400" />}
            <span>{localLabel}</span>
          </span>
        </div>
      </div>

      {mediaError && (
        <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs text-amber-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {mediaError}
          </span>
          <button
            type="button"
            onClick={() => setRetryCounter((c) => c + 1)}
            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-1 cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3 h-3" /> Retry
          </button>
        </div>
      )}

      {/* Control Bar */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={toggleMic}
          title={isMicOn ? 'Mute Microphone' : 'Unmute Microphone'}
          aria-label={isMicOn ? 'Mute' : 'Unmute'}
          className={`px-4 py-3 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer transition ${
            isMicOn ? 'bg-slate-800 hover:bg-slate-700 text-white' : 'bg-rose-600 hover:bg-rose-700 text-white'
          }`}
        >
          {isMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          <span>{isMicOn ? 'Mute' : 'Unmute'}</span>
        </button>

        <button
          type="button"
          onClick={toggleCam}
          title={isCamOn ? 'Turn Camera Off' : 'Turn Camera On'}
          aria-label={isCamOn ? 'Turn Camera Off' : 'Turn Camera On'}
          className={`px-4 py-3 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer transition ${
            isCamOn ? 'bg-slate-800 hover:bg-slate-700 text-white' : 'bg-rose-600 hover:bg-rose-700 text-white'
          }`}
        >
          {isCamOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
          <span>{isCamOn ? 'Turn Camera Off' : 'Turn Camera On'}</span>
        </button>

        <button
          type="button"
          onClick={handleSwitchCamera}
          disabled={videoDevices.length < 2}
          title={videoDevices.length < 2 ? 'Switch Camera (only 1 camera detected)' : 'Switch Camera'}
          aria-label="Switch Camera"
          className={`px-4 py-3 rounded-xl font-bold text-xs flex items-center gap-1.5 transition ${
            videoDevices.length < 2
              ? 'bg-slate-800/50 text-slate-400 cursor-not-allowed border border-slate-700/60'
              : 'bg-slate-800 hover:bg-slate-700 text-white cursor-pointer'
          }`}
        >
          <RefreshCw className="w-4 h-4" />
          <span>Switch Camera</span>
        </button>

        {onEndCall && (
          <button
            type="button"
            onClick={() => {
              if (localRole === 'DOCTOR') {
                setConfirmEndOpen(true);
              } else {
                executeEndCall();
              }
            }}
            title={localRole === 'DOCTOR' ? 'End Call' : 'Leave Consultation'}
            aria-label={localRole === 'DOCTOR' ? 'End Call' : 'Leave Consultation'}
            className="px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition"
          >
            <PhoneOff className="w-4 h-4" />
            <span>{localRole === 'DOCTOR' ? 'End Call' : 'Leave Consultation'}</span>
          </button>
        )}
      </div>

      {confirmEndOpen && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-rose-500/40 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-semibold text-slate-200">
            End and finalize this video consultation for both participants?
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmEndOpen(false)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={executeEndCall}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-xs font-bold text-white cursor-pointer"
            >
              Confirm End Call
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
