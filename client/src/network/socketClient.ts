import { io, type Socket } from 'socket.io-client';
import type { ActionResponse } from './types';

export const SESSION_STORAGE_KEY = 'metropolis_tycoon_session_v2';

export interface StoredSession {
  roomCode: string;
  sessionToken: string;
  playerId: string;
  playerName: string;
  savedAt: number;
}

/**
 * Resolves the authoritative backend base URL:
 * - If NEXT_PUBLIC_SOCKET_URL is explicitly configured (split deploy), use it.
 * - Otherwise default to same-origin (window.location.origin) so Vercel Services
 *   and single-origin deployments route cleanly with zero CORS overhead.
 */
export function resolveApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SOCKET_URL?.trim();
  if (configured && configured !== 'same-origin') {
    return configured.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return 'http://localhost:4000';
}

let socketInstance: Socket | null = null;

/**
 * Returns the shared Socket.IO client configured for Vercel Fluid Compute:
 * - `transports: ['websocket']` (required on Vercel Functions — HTTP long-polling is incompatible)
 * - `autoConnect: false` (home screen uses lightweight HTTP REST so idle tabs hold zero WebSocket memory)
 * - Fast exponential reconnect so Hobby 300s WebSocket refreshes feel completely seamless
 */
export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(resolveApiBaseUrl(), {
      path: '/socket.io',
      autoConnect: false,
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 350,
      reconnectionDelayMax: 3000,
    });
  }
  return socketInstance;
}

export function ensureSocketConnected(timeoutMs = 8000): Promise<boolean> {
  const socket = getSocket();
  if (socket.connected) return Promise.resolve(true);

  return new Promise((resolve) => {
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.off('connect', onConnect);
      socket.off('connect_error', onError);
      resolve(ok);
    };

    const onConnect = () => done(true);
    const onError = () => {
      // Allow Socket.IO reconnection retries until timeout expires
    };

    const timer = setTimeout(() => done(false), timeoutMs);
    socket.on('connect', onConnect);
    socket.on('connect_error', onError);
    if (!socket.active) {
      socket.connect();
    }
  });
}

export function disconnectSocket(): void {
  if (socketInstance && (socketInstance.connected || socketInstance.active)) {
    socketInstance.disconnect();
  }
}

export async function emitWithAck<T = Record<string, unknown>, R = ActionResponse>(
  event: string,
  payload?: T
): Promise<R> {
  const socket = getSocket();
  if (!socket.connected) {
    const ok = await ensureSocketConnected(7000);
    if (!ok || !socket.connected) {
      return { ok: false, error: 'Unable to reach game server. Please try again.' } as R;
    }
  }

  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      resolve({ ok: false, error: 'Server did not respond in time.' } as R);
    }, 8000);

    const callback = (res: R) => {
      clearTimeout(timeout);
      resolve(res ?? ({ ok: true } as R));
    };

    if (payload === undefined) {
      socket.emit(event, callback);
    } else {
      socket.emit(event, payload, callback);
    }
  });
}

export function loadStoredSession(): StoredSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed?.roomCode || !parsed?.sessionToken) return null;
    if (Date.now() - (parsed.savedAt || 0) > 24 * 60 * 60 * 1000) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: StoredSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
