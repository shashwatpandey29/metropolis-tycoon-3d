'use client';

import { create } from 'zustand';
import { tabletopAudio } from '../audio/tabletopAudio';
import {
  clearStoredSession,
  emitWithAck,
  getSocket,
  loadStoredSession,
  saveStoredSession,
  type StoredSession,
} from './socketClient';
import type {
  ActionResponse,
  CameraMode,
  EmoteEvent,
  GameState,
  PublicRoomSummary,
  RoomJoinedPayload,
  RoomPreview,
  RoomSettings,
  TokenType,
} from './types';

export interface ToastNotice {
  id: string;
  text: string;
  tone: 'info' | 'error' | 'success';
}

interface GameStoreState {
  initialized: boolean;
  connectionStatus: 'disconnected' | 'connecting' | 'connected';
  roomCode: string | null;
  playerId: string | null;
  sessionToken: string | null;
  savedSession: StoredSession | null;
  gameState: GameState | null;
  publicRooms: PublicRoomSummary[];
  roomPreview: RoomPreview | null;
  roomPreviewError: string | null;
  serverClockOffsetMs: number;

  // UI & 3D Viewport state
  selectedTileId: number | null;
  hoveredPlayerId: string | null;
  tradeModalOpen: boolean;
  chatOpen: boolean;
  unreadChatCount: number;
  cameraMode: CameraMode;
  soundMuted: boolean;
  diceSettledRollId: string | null;
  activeEmotes: Record<string, EmoteEvent>;
  toasts: ToastNotice[];
  busyAction: boolean;

  // Lifecycle
  initSocket: () => void;
  setSelectedTileId: (tileId: number | null) => void;
  setHoveredPlayerId: (playerId: string | null) => void;
  setTradeModalOpen: (open: boolean) => void;
  setChatOpen: (open: boolean) => void;
  setCameraMode: (mode: CameraMode) => void;
  toggleSoundMuted: () => void;
  markDiceSettled: (rollId: string) => void;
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

  const newlyJailed = next.players.some((np) => {
    const op = prev.players.find((p) => p.id === np.id);
    return np.inJail && op && !op.inJail;
  });
  if (newlyJailed) {
    tabletopAudio.playJailClank();
  }

  let builtHotel = false;
  let builtHouse = false;
  for (const key of Object.keys(next.properties)) {
    const id = Number(key);
    const prevH = prev.properties[id]?.houses ?? 0;
    const nextH = next.properties[id]?.houses ?? 0;
    if (nextH > prevH) {
      if (nextH === 5) builtHotel = true;
      else builtHouse = true;
    }
  }
  if (builtHotel) tabletopAudio.playBuildThud(true);
  else if (builtHouse) tabletopAudio.playBuildThud(false);

  if (myId && !builtHouse && !builtHotel) {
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

export const useGameStore = create<GameStoreState>((set, get) => ({
  initialized: false,
  connectionStatus: 'connecting',
  roomCode: null,
  playerId: null,
  sessionToken: null,
  savedSession: null,
  gameState: null,
  publicRooms: [],
  roomPreview: null,
  roomPreviewError: null,
  serverClockOffsetMs: 0,

  selectedTileId: null,
  hoveredPlayerId: null,
  tradeModalOpen: false,
  chatOpen: false,
  unreadChatCount: 0,
  cameraMode: 'overview',
  soundMuted: false,
  diceSettledRollId: null,
  activeEmotes: {},
  toasts: [],
  busyAction: false,

  initSocket: () => {
    if (get().initialized) return;
    set({ initialized: true, savedSession: loadStoredSession() });

    const socket = getSocket();

    socket.on('connect', () => {
      set({ connectionStatus: 'connected' });
      socket.emit('LIST_PUBLIC_ROOMS');

      const currentRoom = get().roomCode;
      const currentToken = get().sessionToken;
      if (currentRoom && currentToken) {
        void emitWithAck('RECONNECT_SESSION', {
          roomCode: currentRoom,
          sessionToken: currentToken,
        });
      } else {
        const stored = loadStoredSession();
        const urlParams =
          typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const urlRoom = urlParams?.get('room')?.trim().toUpperCase();

        if (stored && (!urlRoom || urlRoom === stored.roomCode)) {
          set({ savedSession: stored });
          void get().reconnectSavedSession(stored);
        } else if (urlRoom) {
          void get().fetchRoomPreview(urlRoom);
        }
      }
    });

    socket.on('disconnect', () => {
      set({ connectionStatus: 'disconnected' });
    });

    socket.on('connect_error', () => {
      set({ connectionStatus: 'disconnected' });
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

      set({
        roomCode: payload.roomCode,
        playerId: payload.playerId,
        sessionToken: payload.sessionToken,
        savedSession: session,
        gameState: payload.state,
        roomPreview: null,
        roomPreviewError: null,
        serverClockOffsetMs: payload.state.serverTime - Date.now(),
        diceSettledRollId: payload.state.lastRoll?.rollId ?? null,
      });
    });

    socket.on('KICKED_FROM_ROOM', (payload: { message?: string }) => {
      clearStoredSession();
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.toString());
      }
      set({
        roomCode: null,
        playerId: null,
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

      set((s) => ({
        gameState: nextState,
        serverClockOffsetMs: nextState.serverTime - Date.now(),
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

    if (socket.connected) {
      set({ connectionStatus: 'connected' });
      socket.emit('LIST_PUBLIC_ROOMS');
    }
  },

  setSelectedTileId: (tileId) => set({ selectedTileId: tileId }),
  setHoveredPlayerId: (playerId) => set({ hoveredPlayerId: playerId }),
  setTradeModalOpen: (open) => set({ tradeModalOpen: open }),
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
    const res = await emitWithAck<
      { roomCode: string },
      { ok: boolean; preview?: RoomPreview; error?: string }
    >('GET_ROOM_PREVIEW', { roomCode: code });
    if (res.ok && res.preview) {
      set({ roomPreview: res.preview, roomPreviewError: null });
    } else {
      set({ roomPreview: null, roomPreviewError: res.error ?? 'Room not found.' });
    }
  },

  clearRoomPreview: () => set({ roomPreview: null, roomPreviewError: null }),

  createRoom: async (playerName, token, color, settings) => {
    tabletopAudio.unlock();
    set({ busyAction: true });
    const res = await emitWithAck('CREATE_ROOM', { playerName, token, color, settings });
    set({ busyAction: false });
    return res;
  },

  joinRoom: async (roomCode, playerName, token, color) => {
    tabletopAudio.unlock();
    set({ busyAction: true });
    const res = await emitWithAck('JOIN_ROOM', { roomCode, playerName, token, color });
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
      set({ savedSession: null });
    }
    return res;
  },

  leaveRoom: async () => {
    await emitWithAck('LEAVE_ROOM');
    clearStoredSession();
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    }
    set({
      roomCode: null,
      playerId: null,
      sessionToken: null,
      savedSession: null,
      gameState: null,
      selectedTileId: null,
      hoveredPlayerId: null,
      tradeModalOpen: false,
      chatOpen: false,
    });
  },

  refreshPublicRooms: () => {
    getSocket().emit('LIST_PUBLIC_ROOMS');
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
