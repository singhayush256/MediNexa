import { io, Socket } from 'socket.io-client';
import { fetchWithTimeout } from './api-config';

export interface DepartmentStatus {
  name: string;
  total: number;
  available: number;
  occupied: number;
  status: 'AVAILABLE' | 'LIMITED' | 'FULL';
  indicator: 'green' | 'yellow' | 'red';
}

export interface FacilityBedCard {
  id: string;
  facilityId?: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  totalBeds: number;
  availableBeds: number;
  occupiedBeds: number;
  reservedBeds?: number;
  cleaningBeds?: number;
  maintenanceBeds?: number;
  outOfServiceBeds?: number;
  inventoryRegistered?: boolean;
  hasActiveHospitals?: boolean;
  availabilityStatus?: string;
  icuBeds?: number;
  icuAvailable: number;
  generalBeds?: number;
  generalAvailable: number;
  emergencyBeds?: number;
  emergencyAvailable: number;
  status: string;
  indicator: 'green' | 'yellow' | 'red';
  lastUpdated: string;
}

export interface LiveBedData {
  hospitalName: string;
  facilityId?: string;
  address?: string | null;
  phone?: string | null;
  totalBeds: number;
  occupiedBeds: number;
  availableBeds: number;
  reservedBeds?: number;
  cleaningBeds?: number;
  maintenanceBeds?: number;
  outOfServiceBeds?: number;
  inventoryRegistered?: boolean;
  hasActiveHospitals?: boolean;
  availabilityStatus?: string;
  occupancyRate: number;
  status: 'AVAILABLE' | 'LIMITED' | 'FULL' | 'UNREGISTERED';
  indicator: 'green' | 'yellow' | 'red';
  lastUpdated: string;
  icu?: { total: number; available: number; occupied: number };
  general?: { total: number; available: number; occupied: number };
  emergency?: { total: number; available: number; occupied: number };
  departments?: DepartmentStatus[];
  facilities?: FacilityBedCard[];
}

export function isUnregisteredBedInventory(
  data: Pick<LiveBedData, 'inventoryRegistered' | 'status' | 'availabilityStatus'> | null | undefined,
): boolean {
  if (!data) return false;
  return (
    data.inventoryRegistered === false ||
    data.status === 'UNREGISTERED' ||
    data.availabilityStatus === 'BED_INVENTORY_NOT_REGISTERED' ||
    data.availabilityStatus === 'NO_ACTIVE_HOSPITALS'
  );
}

/**
 * Checks if a stored token is a real, non-expired JWT (skipping client-only demo tokens).
 */
export function getOptionalValidJwt(): string | null {
  if (typeof window === 'undefined') return null;
  const rawToken =
    localStorage.getItem('medinexa_token') ||
    localStorage.getItem('token') ||
    (typeof document !== 'undefined'
      ? document.cookie.match(/medinexa_token=([^;]+)/)?.[1] || null
      : null);

  if (!rawToken) return null;
  const trimmed = rawToken.trim();
  if (
    !trimmed ||
    trimmed.startsWith('demo_') ||
    trimmed.endsWith('.demo_session_signature')
  ) {
    return null;
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3) return null;

  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64));
    if (typeof payload?.exp === 'number' && payload.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
  } catch {
    return null;
  }

  return trimmed;
}

function unwrapBedAvailabilityPayload(json: any): LiveBedData {
  const candidate =
    json?.data && typeof json.data.totalBeds === 'number'
      ? json.data
      : json?.result && typeof json.result.totalBeds === 'number'
      ? json.result
      : json;

  if (!candidate || typeof candidate.totalBeds !== 'number') {
    throw new Error('Live bed data unavailable');
  }
  return candidate as LiveBedData;
}

/**
 * Shared loader for GET /bed-availability/live used across Patient, Doctor, Receptionist, Nurse, Hospital Admin, and Super Admin portals.
 * Sends clean requests without stale/demo tokens and recovers if an auth header causes 401/403 on this public route.
 */
export async function fetchLiveBedAvailability(apiUrl: string, facilityId?: string): Promise<LiveBedData> {
  const endpoint = facilityId
    ? `${apiUrl}/bed-availability/live?facilityId=${encodeURIComponent(facilityId)}`
    : `${apiUrl}/bed-availability/live`;
  const validJwt = getOptionalValidJwt();

  let res = await fetchWithTimeout(
    endpoint,
    {
      headers: validJwt ? { Authorization: `Bearer ${validJwt}` } : {},
    },
    45000,
  );

  // If a backend deployment rejected a token with 401/403 on this public telemetry endpoint,
  // retry cleanly once without Authorization rather than misreporting database/API failure.
  if (!res.ok && (res.status === 401 || res.status === 403) && validJwt) {
    res = await fetchWithTimeout(endpoint, {}, 45000);
  }

  if (!res.ok) {
    throw new Error(`Live bed data unavailable (HTTP ${res.status})`);
  }

  const json = await res.json();
  return unwrapBedAvailabilityPayload(json);
}

/**
 * Subscribes to real-time network-wide bed availability updates via authenticated WebSocket,
 * BroadcastChannel, and custom window events.
 */
export function subscribeNetworkBedAvailability(
  apiUrl: string,
  onUpdate: () => void,
  onConnectionChange?: (connected: boolean) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};

  let bc: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('medinexa_telemetry_channel');
      bc.onmessage = (msg) => {
        if (msg.data?.type === 'TELEMETRY_UPDATED') {
          onUpdate();
        }
      };
    }
  } catch {
    // BroadcastChannel unavailable
  }

  const handleWindowEvent = () => onUpdate();
  window.addEventListener('medinexa:telemetry:updated', handleWindowEvent);

  const wsUrl = apiUrl.replace(/\/api\/v1$/, '');
  const validJwt = getOptionalValidJwt();
  let socket: Socket | null = null;
  try {
    socket = io(`${wsUrl}/events`, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
      ...(validJwt ? { auth: { token: validJwt } } : {}),
    });

    socket.on('connect', () => {
      onConnectionChange?.(true);
      socket?.emit('join_network_bed_availability');
    });

    socket.on('disconnect', () => {
      onConnectionChange?.(false);
    });

    socket.on('network.bed.availability.updated', onUpdate);
    socket.on('bed.status.changed', onUpdate);
    socket.on('bed.occupancy.updated', onUpdate);
    socket.on('bed.transfer.completed', onUpdate);
    socket.on('admission.created', onUpdate);
    socket.on('admission.discharged', onUpdate);
  } catch {
    // Fallback to polling
  }

  return () => {
    if (bc) bc.close();
    window.removeEventListener('medinexa:telemetry:updated', handleWindowEvent);
    if (socket) socket.disconnect();
  };
}

