'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Room,
  RoomEvent,
  Track,
  ConnectionQuality,
  RemoteParticipant,
  RemoteTrack,
  TrackPublication,
  Participant,
} from 'livekit-client';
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

interface LiveKitRoomViewProps {
  livekitUrl: string;
  token: string;
  localRole: 'DOCTOR' | 'PATIENT';
  localLabel: string;
  remoteLabel: string;
  onEndCall?: () => void;
}

export function LiveKitRoomView({
  livekitUrl,
  token,
  localRole,
  localLabel,
  remoteLabel,
  onEndCall,
}: LiveKitRoomViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const roomRef = useRef<Room | null>(null);

  const [isMicOn, setIsMicOn] = useState(true);
  const [isCamOn, setIsCamOn] = useState(true);
  const [remoteJoined, setRemoteJoined] = useState(false);
  const [remoteCamOn, setRemoteCamOn] = useState(true);
  const [connState, setConnState] = useState<'connecting' | 'connected' | 'reconnecting' | 'error'>('connecting');
  const [qualityLabel, setQualityLabel] = useState<'Excellent' | 'Good' | 'Poor' | 'Checking'>('Checking');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceIdx, setDeviceIdx] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const attachRemoteTrack = useCallback((track: RemoteTrack) => {
    if (track.kind === Track.Kind.Video && remoteVideoRef.current) {
      track.attach(remoteVideoRef.current);
      setRemoteCamOn(!track.isMuted);
    } else if (track.kind === Track.Kind.Audio && remoteAudioRef.current) {
      track.attach(remoteAudioRef.current);
    }
  }, []);

  const connectRoom = useCallback(async () => {
    setConnState('connecting');
    setErrorMsg(null);

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
    });
    roomRef.current = room;

    room.on(RoomEvent.ParticipantConnected, () => {
      setRemoteJoined(true);
    });
    room.on(RoomEvent.ParticipantDisconnected, () => {
      setRemoteJoined(room.remoteParticipants.size > 0);
    });
    room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      setRemoteJoined(true);
      attachRemoteTrack(track);
    });
    room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      track.detach();
    });
    room.on(RoomEvent.TrackMuted, (pub: TrackPublication, participant: Participant) => {
      if (pub.kind === Track.Kind.Video && !participant.isLocal) {
        setRemoteCamOn(false);
      }
    });
    room.on(RoomEvent.TrackUnmuted, (pub: TrackPublication, participant: Participant) => {
      if (pub.kind === Track.Kind.Video && !participant.isLocal) {
        setRemoteCamOn(true);
      }
    });
    room.on(RoomEvent.Reconnecting, () => setConnState('reconnecting'));
    room.on(RoomEvent.Reconnected, () => setConnState('connected'));
    room.on(RoomEvent.ConnectionQualityChanged, (quality: ConnectionQuality, participant) => {
      if (participant.isLocal) {
        setQualityLabel(
          quality === ConnectionQuality.Excellent
            ? 'Excellent'
            : quality === ConnectionQuality.Good
            ? 'Good'
            : quality === ConnectionQuality.Poor
            ? 'Poor'
            : 'Checking',
        );
      }
    });
    room.on(RoomEvent.Disconnected, () => {
      setRemoteJoined(false);
    });

    try {
      await room.connect(livekitUrl, token);
      setConnState('connected');

      try {
        await room.localParticipant.enableCameraAndMicrophone();
        const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
        if (camPub?.track && localVideoRef.current) {
          camPub.track.attach(localVideoRef.current);
        }
        setIsMicOn(true);
        setIsCamOn(true);
      } catch (mediaErr: any) {
        const msg =
          mediaErr?.name === 'NotAllowedError'
            ? 'Camera/Microphone permission denied. Please allow browser media access to continue.'
            : mediaErr?.name === 'NotFoundError'
            ? 'No camera or microphone device was detected on this device.'
            : mediaErr?.message || 'Unable to access camera or microphone.';
        setErrorMsg(msg);
      }

      const cams = await Room.getLocalDevices('videoinput').catch(() => []);
      setVideoDevices(cams);

      if (room.remoteParticipants.size > 0) {
        setRemoteJoined(true);
        room.remoteParticipants.forEach((p: RemoteParticipant) => {
          p.trackPublications.forEach((pub) => {
            if (pub.track && pub.isSubscribed) {
              attachRemoteTrack(pub.track as RemoteTrack);
            }
          });
        });
      }
    } catch (err: any) {
      setConnState('error');
      setErrorMsg(err?.message || 'Unable to connect to LiveKit video consultation room.');
    }
  }, [attachRemoteTrack, livekitUrl, token]);

  useEffect(() => {
    connectRoom();
    return () => {
      roomRef.current?.disconnect();
      roomRef.current = null;
    };
  }, [connectRoom]);

  useEffect(() => {
    if (!remoteJoined && connState !== 'connected') return;
    const t = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [remoteJoined, connState]);

  const toggleMic = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !isMicOn;
    await room.localParticipant.setMicrophoneEnabled(next);
    setIsMicOn(next);
  };

  const toggleCam = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !isCamOn;
    await room.localParticipant.setCameraEnabled(next);
    const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
    if (next && camPub?.track && localVideoRef.current) {
      camPub.track.attach(localVideoRef.current);
    }
    setIsCamOn(next);
  };

  const switchCamera = async () => {
    const room = roomRef.current;
    if (!room || videoDevices.length < 2) return;
    const nextIdx = (deviceIdx + 1) % videoDevices.length;
    await room.switchActiveDevice('videoinput', videoDevices[nextIdx].deviceId);
    setDeviceIdx(nextIdx);
  };

  const handleEnd = async () => {
    await roomRef.current?.disconnect();
    onEndCall?.();
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => null);
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => null);
    }
  };

  const mins = String(Math.floor(elapsedSeconds / 60)).padStart(2, '0');
  const secs = String(elapsedSeconds % 60).padStart(2, '0');

  return (
    <div
      ref={containerRef}
      className="relative w-full rounded-3xl overflow-hidden bg-slate-950 border border-slate-800 shadow-2xl text-white"
    >
      <audio ref={remoteAudioRef} autoPlay />

      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-900/90 border-b border-slate-800">
        <div className="flex items-center gap-2.5 text-xs font-bold">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              connState === 'connected'
                ? 'bg-emerald-500'
                : connState === 'reconnecting'
                ? 'bg-amber-400 animate-pulse'
                : connState === 'error'
                ? 'bg-rose-500'
                : 'bg-sky-400 animate-pulse'
            }`}
          />
          <span>{remoteLabel}</span>
          <span className="text-slate-400 font-normal">
            {connState === 'reconnecting' ? 'Reconnecting…' : remoteJoined ? 'Live' : 'Waiting Room'}
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-300">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-800">
            <Wifi className="w-3.5 h-3.5 text-emerald-400" />
            {qualityLabel}
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-800 font-mono">
            <Clock className="w-3.5 h-3.5 text-sky-400" />
            {mins}:{secs}
          </span>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Toggle fullscreen"
            className="p-1.5 rounded-lg hover:bg-slate-800 transition"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="px-4 py-2.5 bg-rose-950/90 border-b border-rose-800 text-xs text-rose-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={connectRoom}
            className="px-2.5 py-1 rounded-lg bg-rose-800 hover:bg-rose-700 text-white font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      <div className="relative h-[380px] sm:h-[460px] w-full bg-slate-950 flex items-center justify-center">
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className={`w-full h-full object-cover ${remoteJoined && remoteCamOn ? 'block' : 'hidden'}`}
        />

        {(!remoteJoined || !remoteCamOn) && (
          <div className="flex flex-col items-center justify-center text-center p-6 space-y-2">
            <div className="w-16 h-16 rounded-full bg-slate-800 flex items-center justify-center">
              <User className="w-8 h-8 text-slate-400" />
            </div>
            <p className="text-sm font-bold text-slate-200">
              {!remoteJoined
                ? localRole === 'PATIENT'
                  ? `Waiting for ${remoteLabel} to join the room…`
                  : `Waiting for ${remoteLabel} to join…`
                : `${remoteLabel} turned camera off`}
            </p>
            <p className="text-xs text-slate-400">Encrypted LiveKit consultation room</p>
          </div>
        )}

        <div className="absolute bottom-4 right-4 w-32 sm:w-44 h-24 sm:h-32 rounded-2xl overflow-hidden bg-slate-900 border-2 border-slate-700 shadow-xl flex items-center justify-center">
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${isCamOn ? 'block' : 'hidden'}`}
          />
          {!isCamOn && <VideoOff className="w-6 h-6 text-slate-400" />}
          <span className="absolute bottom-1.5 left-2 text-[10px] font-semibold bg-black/60 px-2 py-0.5 rounded-md">
            {localLabel}
          </span>
        </div>
      </div>

      <div className="px-4 py-4 bg-slate-900/95 border-t border-slate-800 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={toggleMic}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition ${
            isMicOn ? 'bg-slate-800 hover:bg-slate-700 text-white' : 'bg-rose-600 hover:bg-rose-700 text-white'
          }`}
        >
          {isMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          <span>{isMicOn ? 'Mute' : 'Unmute'}</span>
        </button>

        <button
          type="button"
          onClick={toggleCam}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition ${
            isCamOn ? 'bg-slate-800 hover:bg-slate-700 text-white' : 'bg-rose-600 hover:bg-rose-700 text-white'
          }`}
        >
          {isCamOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
          <span>{isCamOn ? 'Camera Off' : 'Camera On'}</span>
        </button>

        {videoDevices.length > 1 && (
          <button
            type="button"
            onClick={switchCamera}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Switch Camera</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleEnd}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition"
        >
          <PhoneOff className="w-4 h-4" />
          <span>{localRole === 'DOCTOR' ? 'End Consultation' : 'Leave Call'}</span>
        </button>
      </div>
    </div>
  );
}
