'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import { getApiBaseUrl } from '@/lib/api-config';
import { Video, VideoOff, Mic, MicOff, PhoneOff, RefreshCw, AlertCircle, Wifi } from 'lucide-react';

interface TelemedicineVideoRoomProps {
  sessionId: string;
  localRole: 'DOCTOR' | 'PATIENT';
  localLabel: string;
  remoteLabel: string;
  onEndCall?: () => void;
}

function getIceServers(): RTCIceServer[] {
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
  onEndCall,
}: TelemedicineVideoRoomProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  const [isMicOn, setIsMicOn] = useState(true);
  const [isCamOn, setIsCamOn] = useState(true);
  const [connectionState, setConnectionState] = useState<'initializing' | 'waiting' | 'connecting' | 'connected' | 'disconnected' | 'failed'>('initializing');
  const [hasRemoteStream, setHasRemoteStream] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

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
    pendingIceRef.current = [];
    setHasRemoteStream(false);
  }, [sessionId]);

  useEffect(() => {
    let cancelled = false;

    const startRtc = async () => {
      cleanupRtc();
      setMediaError(null);
      setConnectionState('initializing');

      const token =
        typeof window !== 'undefined'
          ? localStorage.getItem('medinexa_token') || localStorage.getItem('token')
          : null;

      if (!token) {
        setMediaError('Authentication required to connect to consultation room.');
        setConnectionState('failed');
        return;
      }

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setMediaError('Camera and microphone access requires a modern browser over HTTPS or localhost.');
        setConnectionState('failed');
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } catch (err: any) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
          setIsCamOn(false);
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

      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      const pc = new RTCPeerConnection({ iceServers: getIceServers() });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.ontrack = (event) => {
        const [remoteStream] = event.streams;
        if (remoteStream && remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
          setHasRemoteStream(true);
          setConnectionState('connected');
        }
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') setConnectionState('connected');
        else if (st === 'connecting') setConnectionState('connecting');
        else if (st === 'disconnected') setConnectionState('disconnected');
        else if (st === 'failed') setConnectionState('failed');
      };

      const apiUrl = getApiBaseUrl();
      const wsUrl = apiUrl.replace(/\/api\/v1$/, '');
      const socket = io(`${wsUrl}/events`, {
        auth: { token },
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 5,
      });
      socketRef.current = socket;

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('telemed:ice-candidate', {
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
        setMediaError(payload?.message || 'Unable to authorize video consultation room.');
        setConnectionState('failed');
      });

      socket.on('telemed:peer-joined', async () => {
        if (localRole === 'DOCTOR') {
          try {
            setConnectionState('connecting');
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            socket.emit('telemed:offer', { sessionId, sdp: offer });
          } catch {}
        }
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

      socket.on('telemed:peer-left', () => {
        setHasRemoteStream(false);
        setConnectionState('waiting');
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = null;
        }
      });
    };

    startRtc();
    return () => {
      cancelled = true;
      cleanupRtc();
    };
  }, [sessionId, localRole, retryCounter, cleanupRtc]);

  const toggleMic = () => {
    const next = !isMicOn;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setIsMicOn(next);
  };

  const toggleCam = () => {
    const next = !isCamOn;
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    setIsCamOn(next);
  };

  return (
    <div className="space-y-4">
      <div className="relative aspect-video rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden flex items-center justify-center">
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className={`w-full h-full object-cover ${hasRemoteStream ? 'block' : 'hidden'}`}
        />

        {!hasRemoteStream && (
          <div className="text-center px-6 space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-800 text-xs font-semibold text-slate-300">
              <Wifi className="w-3.5 h-3.5 text-sky-400" />
              <span>
                {connectionState === 'failed'
                  ? 'Connection failed'
                  : connectionState === 'connecting'
                    ? `Connecting to ${remoteLabel}...`
                    : `Waiting for ${remoteLabel} to join...`}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Live remote camera video will appear automatically once {remoteLabel} connects.
            </p>
          </div>
        )}

        {/* Local Camera Self-View */}
        <div className="absolute bottom-4 right-4 w-40 sm:w-52 aspect-video rounded-xl bg-slate-800 border-2 border-slate-700 overflow-hidden shadow-xl">
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className="w-full h-full object-cover"
          />
          <span className="absolute bottom-1.5 left-2 px-2 py-0.5 rounded bg-slate-950/75 text-[10px] font-bold text-white">
            {localLabel} {!isCamOn ? '(Cam Off)' : ''}
          </span>
        </div>

        {/* Status Pill */}
        <div className="absolute top-3 left-3 px-3 py-1 rounded-full bg-slate-950/80 border border-slate-800 text-[11px] font-bold text-white flex items-center gap-1.5">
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

      <div className="flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={toggleMic}
          className={`p-3 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer transition ${
            isMicOn ? 'bg-slate-800 hover:bg-slate-700 text-white' : 'bg-rose-600 text-white'
          }`}
        >
          {isMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          <span>{isMicOn ? 'Mute' : 'Unmute'}</span>
        </button>

        <button
          type="button"
          onClick={toggleCam}
          className={`p-3 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer transition ${
            isCamOn ? 'bg-slate-800 hover:bg-slate-700 text-white' : 'bg-rose-600 text-white'
          }`}
        >
          {isCamOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
          <span>{isCamOn ? 'Stop Video' : 'Start Video'}</span>
        </button>

        {onEndCall && (
          <button
            type="button"
            onClick={() => {
              cleanupRtc();
              onEndCall();
            }}
            className="px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition"
          >
            <PhoneOff className="w-4 h-4" />
            <span>End Call</span>
          </button>
        )}
      </div>
    </div>
  );
}

