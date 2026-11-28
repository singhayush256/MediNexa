# MediNexa — WebRTC Two-Way Video Architecture & Signaling Report

> **Generated:** 2026-11-28  
> **Scope:** `TelemedicineVideoRoom.tsx`, `BedGateway` (`/events` namespace), STUN/TURN ICE configuration, and session lifecycle

---

## 1. Existing Architecture Inspected

- `apps/web/components/telemedicine/TelemedicineVideoRoom.tsx`
- `apps/web/app/dashboard/telemedicine/page.tsx` & `[sessionId]/page.tsx`
- `apps/web/app/portal/telemedicine/page.tsx`
- `apps/api/src/bed/events/bed.gateway.ts` (WebSocket signaling on `/events`)
- `apps/api/src/telemedicine/telemedicine.service.ts` & `telemedicine.controller.ts`

---

## 2. Root Causes of Two-Way Video Failures

1. **Join-Order Race Condition:** `BedGateway.handleTelemedJoin` only emitted `telemed:peer-joined` to existing sockets in the room (`client.to(room).emit(...)`), and only the `DOCTOR` created an offer on `telemed:peer-joined`. If the **Patient joined first** and the **Doctor joined second**, the Doctor never received `telemed:peer-joined`, so no WebRTC `offer` was ever created and both participants remained stuck on "Waiting".
2. **Remote `ontrack` Stream Attachment:** `TelemedicineVideoRoom.tsx` assumed `event.streams[0]` was always populated on a single `ontrack` event and did not call `.play()` on `remoteVideoRef.current`, risking blank remote video when audio and video tracks arrive separately.
3. **Doctor Main Telemedicine Page Disconnected:** `/dashboard/telemedicine/page.tsx` rendered a static simulated patient avatar instead of linking doctors to real `/telemedicine/my-sessions` rooms (`TelemedicineVideoRoom`).
4. **No Media-State Sync or ICE Restart:** Toggling mic/camera did not notify the remote peer, and `disconnected` ICE states did not trigger `iceRestart`.

---

## 3. Repairs Implemented

| Component | Repair |
|-----------|--------|
| `apps/api/src/bed/events/bed.gateway.ts` | `handleTelemedJoin` inspects `this.server.in(room).fetchSockets()` before joining and emits `telemed:room-peers` to the joining socket. Added authenticated `telemed:media-state` and `telemed:call-ended` handlers scoped to `telemed_${sessionId}`. |
| `apps/api/src/telemedicine/telemedicine.controller.ts` & `service.ts` | Added `GET /telemedicine/ice-servers` (`JwtAuthGuard`) returning Google STUN servers plus optional TURN servers from `WEBRTC_TURN_URL`, `WEBRTC_TURN_USERNAME`, `WEBRTC_TURN_CREDENTIAL` env vars (no hardcoded credentials). |
| `apps/web/components/telemedicine/TelemedicineVideoRoom.tsx` | Handles both `telemed:room-peers` (Patient-first) and `telemed:peer-joined` (Doctor-first) with `signalingState` guard; accumulates tracks into persistent `remoteStreamRef.current` and calls `.play().catch(() => {})`; triggers `iceRestart` on `disconnected`. |

---

## 4. Remaining STUN/TURN Requirements

- In restrictive corporate/mobile symmetric NAT environments, configure `WEBRTC_TURN_URL`, `WEBRTC_TURN_USERNAME`, and `WEBRTC_TURN_CREDENTIAL` in `apps/api/.env` (or `NEXT_PUBLIC_WEBRTC_ICE_SERVERS` on web).
- Without TURN env vars configured, the system falls back to STUN (`stun.l.google.com:19302`) and displays a Retry control if peer-to-peer ICE fails.
