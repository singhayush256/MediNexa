# MediNexa — Video Call Controls & UX Report

> **Generated:** 2026-11-28  
> **Component:** `apps/web/components/telemedicine/TelemedicineVideoRoom.tsx`

---

## 1. Controls & Indicators Implemented

| Control / Indicator | Lucide Icon | Behavior |
|---------------------|-------------|----------|
| **Mute / Unmute** | `Mic` / `MicOff` | Toggles `audioTrack.enabled` on local `MediaStream`, emits `telemed:media-state`, displays local & remote muted badge. |
| **Turn Camera Off / On** | `Video` / `VideoOff` | Toggles `videoTrack.enabled` on local `MediaStream`, emits `telemed:media-state`, renders clean Camera-Off placeholder on both local preview and remote screen. |
| **Switch Camera** | `RefreshCw` | Enumerates `videoinput` devices; shown when `videoDevices.length > 1`; replaces video track via `RTCRtpSender.replaceTrack()` without dropping `RTCPeerConnection`. |
| **End Call / Leave Consultation** | `PhoneOff` | Doctor sees `End Call` with confirmation bar before finalizing; Patient sees `Leave Consultation` for safe exit. Emits `telemed:call-ended` & `telemed:leave`, stops all tracks, closes `RTCPeerConnection`. |
| **Fullscreen** | `Maximize2` / `Minimize2` | Toggles Fullscreen API on the video room container. |
| **Call Timer** | `Clock` | Live `MM:SS` duration counter active while `connectionState === 'connected'`. |
| **Connection & Retry** | `Wifi` / `AlertCircle` | Displays `initializing` / `waiting` / `connecting` / `reconnecting` / `connected` / `failed` state + Retry button on media/ICE errors. |

---

## 2. Layout & Accessibility

- **Desktop & Mobile Responsive:** Full-width `aspect-video` remote video container with floating bottom-right local self-preview (`muted`, `autoPlay`, `playsInline`) and accessible bottom control bar with `title` and `aria-label` attributes on every interactive button.
- **No Decorative Buttons:** Every button in `TelemedicineVideoRoom.tsx` is wired to a live WebRTC, device, fullscreen, or signaling action.
