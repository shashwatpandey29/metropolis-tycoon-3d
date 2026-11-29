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
 * Resolves the authoritative Socket.io endpoint:
 * - If NEXT_PUBLIC_SOCKET_URL is explicitly configured (split Vercel + Render deploy), use it.
 * - Otherwise default to same-origin (window.location.origin) so unified single-origin
 *   cloud deployments and global HTTPS tunnels work seamlessly over WSS with zero CORS issues.
 */
function resolveSocketUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SOCKET_URL?.trim();
  if (configured && configured !== 'same-origin') {
    return configured;
  }
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return 'http://localhost:4000';
}

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(resolveSocketUrl(), {
      path: '/socket.io',
      autoConnect: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 5000,
    });
  }
  return socketInstance;
}

export function emitWithAck<T = Record<string, unknown>, R = ActionResponse>(
  event: string,
  payload?: T
): Promise<R> {
  return new Promise((resolve) => {
    const socket = getSocket();
    if (!socket.connected) {
      resolve({ ok: false, error: 'Disconnected from game server. Reconnecting...' } as R);
      return;
    }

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
