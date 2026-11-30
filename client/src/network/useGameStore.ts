'use client';

import { create } from 'zustand';
import { tabletopAudio } from '../audio/tabletopAudio';
import {
  clearStoredSession,
  disconnectSocket,
  emitWithAck,
  getSocket,
  loadStoredSession,
  resolveApiBaseUrl,
  saveStoredSession,
  type StoredSession,
} from './socketClient';
import type {
  ActionResponse,
  CameraMode,
  EmoteEvent,
  GameState,
  PlayerProfile,
  PublicRoomSummary,
  RoomJoinedPayload,
  RoomPreview,
  RoomSettings,
  SecretMission,
  TokenType,
  VoicePeer,
} from './types';
import { voiceClient } from './voiceClient';

export interface ToastNotice {
  id: string;
  text: string;
  tone: 'info' | 'error' | 'success';
}

interface GameStoreState {
  initialized: boolean;
  connectionStatus: 'disconnected' | 'connecting' | 'ready' | 'connected';
  roomCode: string | null;
  playerId: string | null;
  spectatorId: string | null;
  spectatorName: string | null;
  sessionToken: string | null;
  savedSession: StoredSession | null;
  gameState: GameState | null;
  publicRooms: PublicRoomSummary[];
  roomPreview: RoomPreview | null;
  roomPreviewError: string | null;
  serverClockOffsetMs: number;
  voicePeers: VoicePeer[];
  tradePreviewTiles: { offered: number[]; requested: number[] };
  mySecretMission: SecretMission | null;
  myProfile: PlayerProfile | null;
  leaderboard: PlayerProfile[];
  analyticsModalOpen: boolean;

  // UI & 3D Viewport state
  selectedTileId: number | null;
  hoveredPlayerId: string | null;
  tradeModalOpen: boolean;
  chatOpen: boolean;
  unreadChatCount: number;
  cameraMode: CameraMode;
  soundMuted: boolean;
  diceSettledRollId: string | null;
  cameraShakeSignal: { id: number; intensity: number };
  activeEmotes: Record<string, EmoteEvent>;
  toasts: ToastNotice[];
  busyAction: boolean;

  // Lifecycle
  initSocket: () => void;
  setSelectedTileId: (tileId: number | null) => void;
  setHoveredPlayerId: (playerId: string | null) => void;
  setTradeModalOpen: (open: boolean) => void;
  setTradePreviewTiles: (offered: number[], requested: number[]) => void;
  setAnalyticsModalOpen: (open: boolean) => void;
  setChatOpen: (open: boolean) => void;
  refreshProfile: (displayName?: string) => void;
  refreshLeaderboard: () => void;
  setCameraMode: (mode: CameraMode) => void;
  toggleSoundMuted: () => void;
  markDiceSettled: (rollId: string) => void;
  triggerCameraShake: (intensity: number) => void;
  dismissToast: (id: string) => void;
  pushToast: (text: string, tone?: ToastNotice['tone']) => void;

  // Lobby & Matchmaking Actions (Humans-Only)
  fetchRoomPreview: (roomCode: string) => Promise<void>;
  clearRoomPreview: () => void;
  createRoom: (
    playerName: string,
    token?: TokenType,
    color?: string,
    settings?: Partial<RoomSettings>
  ) => Promise<ActionResponse>;
  joinRoom: (
    roomCode: string,
    playerName: string,
    token?: TokenType,
    color?: string
  ) => Promise<ActionResponse>;
  joinSpectator: (roomCode: string, name?: string) => Promise<ActionResponse>;
  setSpectatorQueue: (wantsNextMatch: boolean) => Promise<ActionResponse>;
  reconnectSavedSession: (override?: StoredSession) => Promise<ActionResponse>;
  leaveRoom: () => Promise<void>;
  refreshPublicRooms: () => void;
  updateSettings: (patch: Partial<RoomSettings>) => Promise<ActionResponse>;
  selectToken: (token: TokenType) => Promise<ActionResponse>;
  selectColor: (color: string) => Promise<ActionResponse>;
  kickPlayer: (targetPlayerId: string) => Promise<ActionResponse>;
  startGame: () => Promise<ActionResponse>;
  rematch: () => Promise<ActionResponse>;

  // Gameplay Actions
  rollDice: () => Promise<ActionResponse>;
  chooseBusMove: (steps: number) => Promise<ActionResponse>;
  chooseSpeedTeleport: (tileId: number) => Promise<ActionResponse>;
  buyProperty: () => Promise<ActionResponse>;
  declineProperty: () => Promise<ActionResponse>;
  placeBid: (amount: number) => Promise<ActionResponse>;
  passAuction: () => Promise<ActionResponse>;
  buildStructure: (tileId: number) => Promise<ActionResponse>;
  sellStructure: (tileId: number) => Promise<ActionResponse>;
  mortgageProperty: (tileId: number) => Promise<ActionResponse>;
  unmortgageProperty: (tileId: number) => Promise<ActionResponse>;
  proposeTrade: (payload: {
    toPlayerId: string;
    offerCash: number;
    requestCash: number;
    offerTileIds: number[];
    requestTileIds: number[];
    offerJailCards: number;
    requestJailCards: number;
    note?: string;
  }) => Promise<ActionResponse>;
  counterTrade: (payload: {
    originalTradeId: string;
    offerCash: number;
    requestCash: number;
    offerTileIds: number[];
    requestTileIds: number[];
    offerJailCards: number;
    requestJailCards: number;
    note?: string;
  }) => Promise<ActionResponse>;
  acceptTrade: (tradeId: string) => Promise<ActionResponse>;
  declineTrade: (tradeId: string) => Promise<ActionResponse>;
  cancelTrade: (tradeId: string) => Promise<ActionResponse>;
  payBail: () => Promise<ActionResponse>;
  useJailCard: () => Promise<ActionResponse>;
  payDebt: () => Promise<ActionResponse>;
  declareBankruptcy: () => Promise<ActionResponse>;
  endTurn: () => Promise<ActionResponse>;
  sendChat: (message: string) => Promise<ActionResponse>;
  sendEmote: (emote: string) => Promise<ActionResponse>;
}

function triggerTransitionAudio(prev: GameState | null, next: GameState, myId: string | null) {
  if (!prev) return;

  if (
    next.phase === 'AWAITING_ROLL' &&
    next.activePlayerId === myId &&
    (prev.activePlayerId !== myId || prev.phase !== 'AWAITING_ROLL')
  ) {
    tabletopAudio.playTurnAlert();
  }

  if (prev.phase === 'AUCTION' && next.phase !== 'AUCTION') {
    tabletopAudio.playAuctionGavel();
  }

  if (
    prev.auction &&
    next.auction &&
    next.auction.bidHistory.length > prev.auction.bidHistory.length
  ) {
    tabletopAudio.playAuctionBid();
  }

  if (next.lastCard && next.lastCard.eventId !== prev.lastCard?.eventId) {
    tabletopAudio.playCardFlip();
  }

  if (
    next.activeMarketEvent &&
    next.activeMarketEvent.id !== prev.activeMarketEvent?.id
  ) {
    tabletopAudio.playNewsChime();
  }

  const newlyJailed = next.players.some((np) => {
    const op = prev.players.find((p) => p.id === np.id);
    return np.inJail && op && !op.inJail;
  });
  if (newlyJailed) {
    tabletopAudio.playJailClank();
    tabletopAudio.playJailSiren();
  }

  let builtSkyscraper = false;
  let builtHotel = false;
  let builtHouse = false;
  for (const key of Object.keys(next.properties)) {
    const id = Number(key);
    const prevH = prev.properties[id]?.houses ?? 0;
    const nextH = next.properties[id]?.houses ?? 0;
    if (nextH > prevH) {
      if (nextH >= 6) builtSkyscraper = true;
      else if (nextH === 5) builtHotel = true;
      else builtHouse = true;
    }
  }
  if (builtSkyscraper) tabletopAudio.playSkyscraperBoom();
  else if (builtHotel) tabletopAudio.playBuildThud(true);
  else if (builtHouse) tabletopAudio.playBuildThud(false);

  // Inspect newly added server FX events for celebratory audio & camera punch
  const prevFxIds = new Set((prev.fxEvents ?? []).map((e) => e.id));
  const newFx = (next.fxEvents ?? []).filter((e) => !prevFxIds.has(e.id));
  let shakeIntensity = 0;
  for (const fx of newFx) {
    if (fx.kind === 'JACKPOT_BURST') {
      tabletopAudio.playConfettiFanfare();
      shakeIntensity = Math.max(shakeIntensity, 0.22);
    } else if (fx.kind === 'CASH_TRANSFER' && fx.amount >= 150) {
      tabletopAudio.playCoinShower();
      if (fx.amount >= 400) shakeIntensity = Math.max(shakeIntensity, 0.25);
    } else if (fx.kind === 'JAIL_SLAM') {
      shakeIntensity = Math.max(shakeIntensity, 0.28);
    } else if (fx.kind === 'STRUCTURE_SLAM' && fx.level >= 5) {
      shakeIntensity = Math.max(shakeIntensity, fx.level >= 6 ? 0.34 : 0.22);
    }
  }
  if (shakeIntensity > 0) {
    useGameStore.getState().triggerCameraShake(shakeIntensity);
  }

  if (myId && !builtHouse && !builtHotel && !builtSkyscraper) {
    const prevMe = prev.players.find((p) => p.id === myId);
    const nextMe = next.players.find((p) => p.id === myId);
    if (prevMe && nextMe && prevMe.cash !== nextMe.cash) {
      tabletopAudio.playCashChime(nextMe.cash > prevMe.cash);
    }
  }

  if (prev.phase !== 'GAME_OVER' && next.phase === 'GAME_OVER') {
    tabletopAudio.playVictoryFanfare();
  }
}

function getOrCreateProfileId(): string {
  if (typeof window === 'undefined') return 'prof_ssr';
  const key = 'metropolis_profile_id_v2';
  let id = window.localStorage.getItem(key);
  if (!id) {
    id = `prof_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(key, id);
  }
  return id;
}

let disconnectGraceTimer: ReturnType<typeof setTimeout> | null = null;
let deadlineSyncTimer: ReturnType<typeof setTimeout> | null = null;

function clearDeadlineSync(): void {
  if (deadlineSyncTimer) {
    clearTimeout(deadlineSyncTimer);
    deadlineSyncTimer = null;
  }
}

function scheduleDeadlineSync(state: GameState | null, clockOffsetMs: number): void {
  clearDeadlineSync();
  if (!state || state.phase === 'LOBBY' || state.phase === 'GAME_OVER') return;

  const candidates: number[] = [];
  if (state.phase === 'AUCTION' && state.auction?.endsAt) {
    candidates.push(state.auction.endsAt);
  }
  if (state.phase === 'AWAITING_BUY_DECISION' && state.buyDecisionEndsAt) {
    candidates.push(state.buyDecisionEndsAt);
  }
  if (state.turnEndsAt) {
    candidates.push(state.turnEndsAt);
  }
  if (candidates.length === 0) return;

  const earliest = Math.min(...candidates);
  const serverNow = Date.now() + clockOffsetMs;
  // Stagger slightly per client so 6 friends don't all hit SYNC_TIMERS on the same millisecond
  const jitter = Math.floor(Math.random() * 400);
  const delayMs = Math.max(250, earliest - serverNow + 350 + jitter);
  const expectedVersion = state.stateVersion;

  deadlineSyncTimer = setTimeout(() => {
    deadlineSyncTimer = null;
    const store = useGameStore.getState();
    if (!store.roomCode || store.gameState?.stateVersion !== expectedVersion) return;
    const sock = getSocket();
    if (sock.connected) {
      sock.emit('SYNC_TIMERS');
    }
  }, delayMs);
}

async function fetchJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${resolveApiBaseUrl()}${path}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  initialized: false,
  connectionStatus: 'connecting',
  roomCode: null,
  playerId: null,
  spectatorId: null,
  spectatorName: null,
  sessionToken: null,
  savedSession: null,
  gameState: null,
  publicRooms: [],
  roomPreview: null,
  roomPreviewError: null,
  serverClockOffsetMs: 0,
  voicePeers: [],
  tradePreviewTiles: { offered: [], requested: [] },
  mySecretMission: null,
  myProfile: null,
  leaderboard: [],
  analyticsModalOpen: false,

  selectedTileId: null,
  hoveredPlayerId: null,
  tradeModalOpen: false,
  chatOpen: false,
  unreadChatCount: 0,
  cameraMode: 'overview',
  soundMuted: false,
  diceSettledRollId: null,
  cameraShakeSignal: { id: 0, intensity: 0 },
  activeEmotes: {},
  toasts: [],
  busyAction: false,

  triggerCameraShake: (intensity) =>
    set((s) => ({ cameraShakeSignal: { id: s.cameraShakeSignal.id + 1, intensity } })),
  setTradePreviewTiles: (offered, requested) =>
    set({ tradePreviewTiles: { offered, requested } }),

  initSocket: () => {
    if (get().initialized) return;
    const stored = loadStoredSession();
    set({ initialized: true, savedSession: stored });

    const socket = getSocket();

    socket.on('connect', () => {
      if (disconnectGraceTimer) {
        clearTimeout(disconnectGraceTimer);
        disconnectGraceTimer = null;
      }
      set({ connectionStatus: 'connected' });

      const currentRoom = get().roomCode;
      const currentToken = get().sessionToken;
      const currentSpectatorId = get().spectatorId;
      const currentSpectatorName = get().spectatorName;

      if (currentRoom && currentToken) {
        void emitWithAck('RECONNECT_SESSION', {
          roomCode: currentRoom,
          sessionToken: currentToken,
        }).then(() => {
          voiceClient.handleSocketReconnect();
        });
      } else if (currentRoom && currentSpectatorId) {
        void emitWithAck('RECONNECT_SPECTATOR', {
          roomCode: currentRoom,
          spectatorId: currentSpectatorId,
          name: currentSpectatorName ?? 'Spectator',
        }).then(() => {
          voiceClient.handleSocketReconnect();
        });
      }
    });

    socket.on('disconnect', () => {
      // If sitting on the home screen (not in a room), stay in clean HTTP standby ('ready')
      if (!get().roomCode) {
        set({ connectionStatus: 'ready' });
        return;
      }
      // Grace period hides brief ~300ms Vercel Hobby 5-minute WebSocket refreshes
      if (disconnectGraceTimer) clearTimeout(disconnectGraceTimer);
      disconnectGraceTimer = setTimeout(() => {
        disconnectGraceTimer = null;
        if (!getSocket().connected && get().roomCode) {
          set({ connectionStatus: 'disconnected' });
        }
      }, 2500);
    });

    socket.on('connect_error', () => {
      if (get().roomCode) {
        set({ connectionStatus: 'disconnected' });
      }
    });

    socket.on('PUBLIC_ROOMS_LIST', (rooms: PublicRoomSummary[]) => {
      set({ publicRooms: Array.isArray(rooms) ? rooms : [] });
    });

    socket.on('ROOM_JOINED', (payload: RoomJoinedPayload) => {
      const me = payload.state.players.find((p) => p.id === payload.playerId);
      const session: StoredSession = {
        roomCode: payload.roomCode,
        sessionToken: payload.sessionToken,
        playerId: payload.playerId,
        playerName: me?.name ?? 'Player',
        savedAt: Date.now(),
      };
      saveStoredSession(session);

      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.set('room', payload.roomCode);
        window.history.replaceState({}, '', url.toString());
      }

      const clockOffset = payload.state.serverTime - Date.now();
      scheduleDeadlineSync(payload.state, clockOffset);

      set({
        roomCode: payload.roomCode,
        playerId: payload.playerId,
        spectatorId: null,
        spectatorName: null,
        sessionToken: payload.sessionToken,
        savedSession: session,
        gameState: payload.state,
        roomPreview: null,
        roomPreviewError: null,
        serverClockOffsetMs: clockOffset,
        diceSettledRollId: payload.state.lastRoll?.rollId ?? null,
      });
    });

    socket.on(
      'SPECTATOR_JOINED',
      (payload: { roomCode: string; spectatorId: string; state: GameState }) => {
        if (typeof window !== 'undefined') {
          const url = new URL(window.location.href);
          url.searchParams.set('room', payload.roomCode);
          window.history.replaceState({}, '', url.toString());
        }
        const clockOffset = payload.state.serverTime - Date.now();
        scheduleDeadlineSync(payload.state, clockOffset);
        set((s) => ({
          roomCode: payload.roomCode,
          playerId: null,
          spectatorId: payload.spectatorId,
          spectatorName: s.spectatorName ?? 'Spectator',
          sessionToken: null,
          gameState: payload.state,
          roomPreview: null,
          roomPreviewError: null,
          serverClockOffsetMs: clockOffset,
          diceSettledRollId: payload.state.lastRoll?.rollId ?? null,
        }));
      }
    );

    socket.on('VOICE_PEERS_UPDATE', (peers: VoicePeer[]) => {
      set({ voicePeers: Array.isArray(peers) ? peers : [] });
    });

    socket.on('PRIVATE_MISSION_UPDATE', (mission: SecretMission | null) => {
      set({ mySecretMission: mission ?? null });
    });

    socket.on('PROFILE_UPDATED', (profile: PlayerProfile) => {
      if (profile && profile.profileId === getOrCreateProfileId()) {
        set({ myProfile: profile });
      }
    });

    socket.on('LEADERBOARD_LIST', (list: PlayerProfile[]) => {
      set({ leaderboard: Array.isArray(list) ? list : [] });
    });

    socket.on('KICKED_FROM_ROOM', (payload: { message?: string }) => {
      clearDeadlineSync();
      clearStoredSession();
      disconnectSocket();
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.toString());
      }
      set({
        connectionStatus: 'ready',
        roomCode: null,
        playerId: null,
        spectatorId: null,
        spectatorName: null,
        sessionToken: null,
        savedSession: null,
        gameState: null,
      });
      get().pushToast(payload?.message || 'Removed from room by host.', 'error');
    });

    socket.on('STATE_UPDATE', (nextState: GameState) => {
      const prev = get().gameState;
      const myId = get().playerId;
      triggerTransitionAudio(prev, nextState, myId);

      let unreadDelta = 0;
      if (prev && !get().chatOpen) {
        const prevIds = new Set(prev.logs.map((l) => l.id));
        for (const entry of nextState.logs) {
          if (entry.type === 'chat' && !prevIds.has(entry.id) && entry.playerId !== myId) {
            unreadDelta += 1;
          }
        }
      }

      const clockOffset = nextState.serverTime - Date.now();
      scheduleDeadlineSync(nextState, clockOffset);

      set((s) => ({
        gameState: nextState,
        serverClockOffsetMs: clockOffset,
        unreadChatCount: s.unreadChatCount + unreadDelta,
      }));
    });

    socket.on('EMOTE_BROADCAST', (emote: EmoteEvent) => {
      set((s) => ({
        activeEmotes: { ...s.activeEmotes, [emote.playerId]: emote },
      }));
      setTimeout(() => {
        set((s) => {
          if (s.activeEmotes[emote.playerId]?.id !== emote.id) return s;
          const copy = { ...s.activeEmotes };
          delete copy[emote.playerId];
          return { activeEmotes: copy };
        });
      }, 3200);
    });

    socket.on('ACTION_ERROR', (err: { message?: string }) => {
      if (err?.message) {
        get().pushToast(err.message, 'error');
      }
    });

    // Hydrate home screen via lightweight HTTP REST (holds ZERO idle WebSocket memory!)
    const urlParams =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const urlRoom = urlParams?.get('room')?.trim().toUpperCase();

    void Promise.all([
      fetchJson<{ rooms?: PublicRoomSummary[] }>('/rooms'),
      fetchJson<{ leaderboard?: PlayerProfile[] }>('/api/leaderboard'),
      fetchJson<{ profile?: PlayerProfile }>(
        `/api/profile/${encodeURIComponent(getOrCreateProfileId())}`
      ),
    ]).then(([roomsRes, lbRes, profRes]) => {
      const patch: Partial<GameStoreState> = {};
      if (roomsRes?.rooms) patch.publicRooms = roomsRes.rooms;
      if (lbRes?.leaderboard) patch.leaderboard = lbRes.leaderboard;
      if (profRes?.profile) patch.myProfile = profRes.profile;
      if (!get().roomCode && get().connectionStatus === 'connecting') {
        patch.connectionStatus = roomsRes || lbRes || profRes ? 'ready' : 'disconnected';
      }
      set(patch);
    });

    // Only auto-open a WebSocket on page load if resuming an active saved seat
    if (stored && (!urlRoom || urlRoom === stored.roomCode)) {
      void get().reconnectSavedSession(stored);
    } else if (urlRoom) {
      void get().fetchRoomPreview(urlRoom);
    }
  },

  setSelectedTileId: (tileId) => set({ selectedTileId: tileId }),
  setHoveredPlayerId: (playerId) => set({ hoveredPlayerId: playerId }),
  setTradeModalOpen: (open) => set({ tradeModalOpen: open }),
  setAnalyticsModalOpen: (open) => set({ analyticsModalOpen: open }),
  refreshProfile: (displayName) => {
    const pid = getOrCreateProfileId();
    const sock = getSocket();
    if (sock.connected) {
      sock.emit('GET_PROFILE', { profileId: pid, displayName });
      return;
    }
    const qs = displayName ? `?displayName=${encodeURIComponent(displayName)}` : '';
    void fetchJson<{ profile?: PlayerProfile }>(`/api/profile/${encodeURIComponent(pid)}${qs}`).then(
      (res) => {
        if (res?.profile) set({ myProfile: res.profile });
      }
    );
  },
  refreshLeaderboard: () => {
    const sock = getSocket();
    if (sock.connected) {
      sock.emit('GET_LEADERBOARD');
      return;
    }
    void fetchJson<{ leaderboard?: PlayerProfile[] }>('/api/leaderboard').then((res) => {
      if (res?.leaderboard) set({ leaderboard: res.leaderboard });
    });
  },
  setChatOpen: (open) =>
    set((s) => ({
      chatOpen: open,
      unreadChatCount: open ? 0 : s.unreadChatCount,
    })),
  setCameraMode: (mode) => set({ cameraMode: mode }),
  toggleSoundMuted: () =>
    set((s) => {
      const next = !s.soundMuted;
      tabletopAudio.setMuted(next);
      return { soundMuted: next };
    }),
  markDiceSettled: (rollId) => set({ diceSettledRollId: rollId }),

  pushToast: (text, tone = 'info') => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 4200);
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  fetchRoomPreview: async (roomCode) => {
    const code = roomCode.trim().toUpperCase();
    if (!code) return;
    // Prefer lightweight HTTP GET so invite previews load instantly without opening a WebSocket
    const res = await fetchJson<{ ok?: boolean; preview?: RoomPreview; error?: string }>(
      `/api/room/${encodeURIComponent(code)}`
    );
    if (res?.ok && res.preview) {
      set({ roomPreview: res.preview, roomPreviewError: null });
    } else {
      set({ roomPreview: null, roomPreviewError: res?.error ?? `Room "${code}" not found.` });
    }
  },

  clearRoomPreview: () => set({ roomPreview: null, roomPreviewError: null }),

  createRoom: async (playerName, token, color, settings) => {
    tabletopAudio.unlock();
    set({ busyAction: true });
    const res = await emitWithAck('CREATE_ROOM', {
      playerName,
      token,
      color,
      settings,
      profileId: getOrCreateProfileId(),
    });
    set({ busyAction: false });
    return res;
  },

  joinRoom: async (roomCode, playerName, token, color) => {
    tabletopAudio.unlock();
    set({ busyAction: true });
    const res = await emitWithAck('JOIN_ROOM', {
      roomCode,
      playerName,
      token,
      color,
      profileId: getOrCreateProfileId(),
    });
    set({ busyAction: false });
    return res;
  },

  reconnectSavedSession: async (override) => {
    const sess = override ?? get().savedSession ?? loadStoredSession();
    if (!sess) return { ok: false, error: 'No saved session found.' };
    const res = await emitWithAck('RECONNECT_SESSION', {
      roomCode: sess.roomCode,
      sessionToken: sess.sessionToken,
    });
    if (!res.ok) {
      clearStoredSession();
      disconnectSocket();
      set({ savedSession: null, connectionStatus: 'ready' });
    }
    return res;
  },

  leaveRoom: async () => {
    voiceClient.leave();
    clearDeadlineSync();
    if (getSocket().connected) {
      await emitWithAck('LEAVE_ROOM');
    }
    disconnectSocket();
    clearStoredSession();
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    }
    set({
      connectionStatus: 'ready',
      roomCode: null,
      playerId: null,
      spectatorId: null,
      spectatorName: null,
      sessionToken: null,
      savedSession: null,
      gameState: null,
      voicePeers: [],
      tradePreviewTiles: { offered: [], requested: [] },
      mySecretMission: null,
      analyticsModalOpen: false,
      selectedTileId: null,
      hoveredPlayerId: null,
      tradeModalOpen: false,
      chatOpen: false,
    });
    get().refreshPublicRooms();
    get().refreshLeaderboard();
  },

  joinSpectator: async (roomCode, name) => {
    tabletopAudio.unlock();
    const clean = name?.trim() || 'Spectator';
    set({ busyAction: true, spectatorName: clean });
    const res = await emitWithAck('JOIN_SPECTATOR', {
      roomCode: roomCode.trim().toUpperCase(),
      name: clean,
    });
    set({ busyAction: false });
    return res;
  },

  setSpectatorQueue: (wantsNextMatch) => emitWithAck('SET_SPECTATOR_QUEUE', { wantsNextMatch }),

  refreshPublicRooms: () => {
    const sock = getSocket();
    if (sock.connected) {
      sock.emit('LIST_PUBLIC_ROOMS');
      return;
    }
    void fetchJson<{ rooms?: PublicRoomSummary[] }>('/rooms').then((res) => {
      if (res?.rooms) {
        set({ publicRooms: res.rooms, connectionStatus: 'ready' });
      }
    });
  },

  updateSettings: (patch) => emitWithAck('UPDATE_SETTINGS', patch),
  selectToken: (token) => emitWithAck('SELECT_TOKEN', { token }),
  selectColor: (color) => emitWithAck('SELECT_COLOR', { color }),
  kickPlayer: (targetPlayerId) => emitWithAck('KICK_PLAYER', { playerId: targetPlayerId }),
  startGame: () => {
    tabletopAudio.unlock();
    return emitWithAck('START_GAME');
  },
  rematch: () => emitWithAck('REMATCH'),

  rollDice: () => {
    tabletopAudio.unlock();
    return emitWithAck('ROLL_DICE');
  },
  chooseBusMove: (steps) => {
    tabletopAudio.unlock();
    return emitWithAck('CHOOSE_BUS_MOVE', { steps });
  },
  chooseSpeedTeleport: (tileId) => {
    tabletopAudio.unlock();
    return emitWithAck('CHOOSE_SPEED_TELEPORT', { tileId });
  },
  buyProperty: () => {
    tabletopAudio.unlock();
    return emitWithAck('BUY_PROPERTY');
  },
  declineProperty: () => {
    tabletopAudio.unlock();
    return emitWithAck('DECLINE_PROPERTY');
  },
  placeBid: (amount) => {
    tabletopAudio.unlock();
    return emitWithAck('PLACE_BID', { amount });
  },
  passAuction: () => emitWithAck('PASS_AUCTION'),
  buildStructure: (tileId) => {
    tabletopAudio.unlock();
    return emitWithAck('BUILD_STRUCTURE', { tileId });
  },
  sellStructure: (tileId) => emitWithAck('SELL_STRUCTURE', { tileId }),
  mortgageProperty: (tileId) => emitWithAck('MORTGAGE_PROPERTY', { tileId }),
  unmortgageProperty: (tileId) => emitWithAck('UNMORTGAGE_PROPERTY', { tileId }),
  proposeTrade: (payload) => emitWithAck('PROPOSE_TRADE', payload),
  counterTrade: (payload) => emitWithAck('COUNTER_TRADE', payload),
  acceptTrade: (tradeId) => emitWithAck('ACCEPT_TRADE', { tradeId }),
  declineTrade: (tradeId) => emitWithAck('DECLINE_TRADE', { tradeId }),
  cancelTrade: (tradeId) => emitWithAck('CANCEL_TRADE', { tradeId }),
  payBail: () => emitWithAck('PAY_BAIL'),
  useJailCard: () => emitWithAck('USE_JAIL_CARD'),
  payDebt: () => emitWithAck('PAY_DEBT'),
  declareBankruptcy: () => emitWithAck('DECLARE_BANKRUPTCY'),
  endTurn: () => emitWithAck('END_TURN'),
  sendChat: (message) => emitWithAck('SEND_CHAT', { message }),
  sendEmote: (emote) => emitWithAck('SEND_EMOTE', { emote }),
}));
