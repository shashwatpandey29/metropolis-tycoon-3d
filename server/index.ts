import 'dotenv/config';
import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server, type Socket } from 'socket.io';
import { createPersistenceAdapter, type PersistenceAdapter } from './db.js';
import { GameRoom, type RoomBroadcaster } from './GameRoom.js';
import { generateRoomCode } from './rulesEngine.js';
import type {
  ActionResponse,
  GameState,
  PlayerProfile,
  PublicRoomSummary,
  RoomPreview,
  RoomSettings,
  TokenType,
  VoicePeer,
} from './types.js';

const PORT = Number(process.env.PORT || 4000);
const RAW_CLIENT_URL = (process.env.CLIENT_URL || '*').trim();
const CLIENT_URLS = RAW_CLIENT_URL.split(',').map((s) => s.trim()).filter(Boolean);
const ALLOW_ANY_ORIGIN = CLIENT_URLS.includes('*');

const corsOrigin = ALLOW_ANY_ORIGIN ? true : CLIENT_URLS;

const app = express();
app.use(
  cors({
    origin: corsOrigin,
    credentials: true,
  })
);
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: corsOrigin,
    methods: ['GET', 'POST'],
    credentials: true,
  },
  pingTimeout: 20000,
  pingInterval: 10000,
});

const rooms = new Map<string, GameRoom>();
const socketToRoom = new Map<string, string>();
const voiceRooms = new Map<string, Map<string, VoicePeer>>();
let persistence: PersistenceAdapter;

function broadcastVoicePeers(roomCode: string): void {
  const peers = voiceRooms.get(roomCode);
  io.to(roomCode).emit('VOICE_PEERS_UPDATE', peers ? Array.from(peers.values()) : []);
}

function removeSocketFromVoice(socketId: string, roomCode?: string): void {
  const code = roomCode ?? socketToRoom.get(socketId);
  if (!code) return;
  const peers = voiceRooms.get(code);
  if (peers && peers.delete(socketId)) {
    if (peers.size === 0) voiceRooms.delete(code);
    io.to(code).emit('VOICE_PEER_LEFT', { socketId });
    broadcastVoicePeers(code);
  }
}

function computeUnlockedTokens(profile: PlayerProfile): TokenType[] {
  const unlocked = new Set<TokenType>(profile.unlockedTokens ?? []);
  if (profile.wins >= 1) unlocked.add('golden_crown');
  if (profile.gamesPlayed >= 3) unlocked.add('vintage_biplane');
  if (profile.lifetimeRentCollected >= 2000) unlocked.add('luxury_yacht');
  if (profile.lifetimeTradesCompleted >= 3) unlocked.add('cyber_drone');
  return Array.from(unlocked);
}

async function getOrCreateProfile(profileId: string, displayName?: string): Promise<PlayerProfile> {
  const existing = persistence ? await persistence.getProfile(profileId) : null;
  if (existing) {
    if (displayName?.trim() && existing.displayName !== displayName.trim()) {
      existing.displayName = displayName.trim().slice(0, 20);
      existing.updatedAt = Date.now();
      await persistence?.saveProfile(existing);
    }
    return existing;
  }
  const fresh: PlayerProfile = {
    profileId,
    displayName: displayName?.trim().slice(0, 20) || 'Tycoon',
    gamesPlayed: 0,
    wins: 0,
    lifetimeRentCollected: 0,
    lifetimeTradesCompleted: 0,
    highestNetWorth: 0,
    biggestSingleRent: 0,
    unlockedTokens: [],
    updatedAt: Date.now(),
  };
  await persistence?.saveProfile(fresh);
  return fresh;
}

async function recordMatchFinishedToProfiles(state: GameState): Promise<void> {
  if (!persistence) return;
  for (const p of state.players) {
    if (!p.profileId) continue;
    const prof = await getOrCreateProfile(p.profileId, p.name);
    const stats = state.matchStats?.[p.id];
    prof.displayName = p.name;
    prof.gamesPlayed += 1;
    if (state.winnerId === p.id) prof.wins += 1;
    prof.lifetimeRentCollected += stats?.rentCollected ?? 0;
    prof.lifetimeTradesCompleted += stats?.tradesCompleted ?? 0;
    prof.highestNetWorth = Math.max(prof.highestNetWorth, p.netWorth);
    prof.biggestSingleRent = Math.max(prof.biggestSingleRent, stats?.biggestSingleRent ?? 0);
    prof.unlockedTokens = computeUnlockedTokens(prof);
    prof.updatedAt = Date.now();
    await persistence.saveProfile(prof);
    io.to(state.roomCode).emit('PROFILE_UPDATED', prof);
  }
  const top = await persistence.getTopProfiles(15);
  io.emit('LEADERBOARD_LIST', top);
}

const broadcaster: RoomBroadcaster = {
  emitState: (roomCode, state) => {
    io.to(roomCode).emit('STATE_UPDATE', state);
  },
  emitEmote: (roomCode, emote) => {
    io.to(roomCode).emit('EMOTE_BROADCAST', emote);
  },
  emitPublicRooms: () => {
    io.emit('PUBLIC_ROOMS_LIST', getPublicRooms());
  },
  persistRoom: (record) => {
    if (persistence) {
      void persistence.saveRoom(record);
    }
  },
  onPlayerKicked: (socketId, reason) => {
    const sock = io.sockets.sockets.get(socketId);
    const code = socketToRoom.get(socketId);
    if (sock && code) {
      removeSocketFromVoice(socketId, code);
      void sock.leave(code);
      socketToRoom.delete(socketId);
      sock.emit('KICKED_FROM_ROOM', { message: reason });
    }
  },
  onSpectatorPromoted: (socketId, payload) => {
    const sock = io.sockets.sockets.get(socketId);
    if (sock) {
      sock.emit('ROOM_JOINED', payload);
    }
  },
  emitPrivateMission: (socketId, mission) => {
    const sock = io.sockets.sockets.get(socketId);
    if (sock) {
      sock.emit('PRIVATE_MISSION_UPDATE', mission);
    }
  },
  onMatchFinished: (state) => {
    void recordMatchFinishedToProfiles(state);
  },
};

function getPublicRooms(): PublicRoomSummary[] {
  const list: PublicRoomSummary[] = [];
  for (const room of rooms.values()) {
    if (!room.state.settings.isPublic) continue;
    if (room.state.phase === 'GAME_OVER') continue;
    if (room.state.players.length === 0) continue;
    list.push(room.getSummary());
  }
  return list.sort((a, b) => (a.phase === 'LOBBY' ? -1 : 1) - (b.phase === 'LOBBY' ? -1 : 1));
}

function getSocketContext(socket: Socket): { room: GameRoom; playerId: string } | null {
  const code = socketToRoom.get(socket.id);
  if (!code) return null;
  const room = rooms.get(code);
  if (!room) return null;
  const playerId = room.getPlayerIdBySocket(socket.id);
  if (!playerId) return null;
  return { room, playerId };
}

function respond(
  socket: Socket,
  ack: ((res: ActionResponse) => void) | undefined,
  res: ActionResponse
): void {
  if (!res.ok && res.error) {
    socket.emit('ACTION_ERROR', { message: res.error });
  }
  if (typeof ack === 'function') {
    ack(res);
  }
}

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'metropolis-tycoon-3d-server',
    mode: 'humans-only',
    persistence: persistence?.mode ?? 'initializing',
    activeRooms: rooms.size,
    publicRooms: getPublicRooms().length,
    uptimeSeconds: Math.round(process.uptime()),
  });
});

app.get('/rooms', (_req, res) => {
  res.json({ rooms: getPublicRooms() });
});

app.get('/api/room/:code', (req, res) => {
  const code = (req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) {
    res.status(404).json({ ok: false, error: 'Room not found' });
    return;
  }
  res.json({ ok: true, preview: room.getPreview() });
});

app.get('/api/leaderboard', async (_req, res) => {
  const top = persistence ? await persistence.getTopProfiles(15) : [];
  res.json({ ok: true, leaderboard: top });
});

io.on('connection', (socket) => {
  socket.emit('PUBLIC_ROOMS_LIST', getPublicRooms());

  socket.on('LIST_PUBLIC_ROOMS', () => {
    socket.emit('PUBLIC_ROOMS_LIST', getPublicRooms());
  });

  socket.on('GET_PROFILE', async (payload: { profileId?: string; displayName?: string }) => {
    const pid = payload?.profileId?.trim().slice(0, 48);
    if (!pid) return;
    const prof = await getOrCreateProfile(pid, payload?.displayName);
    socket.emit('PROFILE_UPDATED', prof);
  });

  socket.on('GET_LEADERBOARD', async () => {
    const top = persistence ? await persistence.getTopProfiles(15) : [];
    socket.emit('LEADERBOARD_LIST', top);
  });

  socket.on(
    'GET_ROOM_PREVIEW',
    (
      payload: { roomCode: string },
      ack?: (res: { ok: boolean; preview?: RoomPreview; error?: string }) => void
    ) => {
      const code = (payload?.roomCode || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        if (typeof ack === 'function') ack({ ok: false, error: `Room "${code}" not found.` });
        return;
      }
      if (typeof ack === 'function') ack({ ok: true, preview: room.getPreview() });
    }
  );

  socket.on(
    'CREATE_ROOM',
    (
      payload: {
        playerName: string;
        token?: TokenType;
        color?: string;
        settings?: Partial<RoomSettings>;
        profileId?: string;
      },
      ack?: (res: ActionResponse) => void
    ) => {
      let code = generateRoomCode();
      while (rooms.has(code)) code = generateRoomCode();

      const room = new GameRoom(code, broadcaster, payload?.settings);
      rooms.set(code, room);

      const join = room.joinPlayer(
        socket.id,
        payload?.playerName || 'Host',
        payload?.token,
        payload?.color,
        payload?.profileId
      );
      if (!join.ok) {
        rooms.delete(code);
        respond(socket, ack, { ok: false, error: join.error });
        return;
      }

      socketToRoom.set(socket.id, code);
      void socket.join(code);
      socket.emit('ROOM_JOINED', join.payload);
      respond(socket, ack, {
        ok: true,
        roomCode: code,
        playerId: join.payload.playerId,
        sessionToken: join.payload.sessionToken,
      });
    }
  );

  socket.on(
    'JOIN_ROOM',
    (
      payload: {
        roomCode: string;
        playerName: string;
        token?: TokenType;
        color?: string;
        profileId?: string;
      },
      ack?: (res: ActionResponse) => void
    ) => {
      const code = (payload?.roomCode || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        respond(socket, ack, { ok: false, error: `Room "${code}" was not found.` });
        return;
      }

      const join = room.joinPlayer(
        socket.id,
        payload?.playerName || 'Player',
        payload?.token,
        payload?.color,
        payload?.profileId
      );
      if (!join.ok) {
        respond(socket, ack, { ok: false, error: join.error });
        return;
      }

      socketToRoom.set(socket.id, code);
      void socket.join(code);
      socket.emit('ROOM_JOINED', join.payload);
      respond(socket, ack, {
        ok: true,
        roomCode: code,
        playerId: join.payload.playerId,
        sessionToken: join.payload.sessionToken,
      });
    }
  );

  socket.on(
    'RECONNECT_SESSION',
    (
      payload: { roomCode: string; sessionToken: string },
      ack?: (res: ActionResponse) => void
    ) => {
      const code = (payload?.roomCode || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        respond(socket, ack, { ok: false, error: 'Saved room is no longer active.' });
        return;
      }

      const res = room.reconnectSession(socket.id, payload?.sessionToken || '');
      if (!res.ok) {
        respond(socket, ack, { ok: false, error: res.error });
        return;
      }

      socketToRoom.set(socket.id, code);
      void socket.join(code);
      socket.emit('ROOM_JOINED', res.payload);
      respond(socket, ack, {
        ok: true,
        roomCode: code,
        playerId: res.payload.playerId,
        sessionToken: res.payload.sessionToken,
      });
    }
  );

  socket.on('LEAVE_ROOM', (ack?: (res: ActionResponse) => void) => {
    const code = socketToRoom.get(socket.id);
    if (!code) {
      respond(socket, ack, { ok: true });
      return;
    }
    removeSocketFromVoice(socket.id, code);
    const room = rooms.get(code);
    if (!room) {
      socketToRoom.delete(socket.id);
      respond(socket, ack, { ok: true });
      return;
    }

    const playerId = room.getPlayerIdBySocket(socket.id);
    if (playerId) {
      const res = room.leavePlayer(playerId);
      void socket.leave(code);
      socketToRoom.delete(socket.id);

      if (room.state.players.length === 0) {
        room.destroy();
        rooms.delete(code);
        void persistence.deleteRoom(code);
        broadcaster.emitPublicRooms();
      }
      respond(socket, ack, res);
      return;
    }

    room.leaveSpectator(socket.id);
    void socket.leave(code);
    socketToRoom.delete(socket.id);
    respond(socket, ack, { ok: true });
  });

  socket.on(
    'JOIN_SPECTATOR',
    (
      payload: { roomCode: string; name?: string },
      ack?: (res: ActionResponse & { spectatorId?: string }) => void
    ) => {
      const code = (payload?.roomCode || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        respond(socket, ack, { ok: false, error: `Room "${code}" not found.` });
        return;
      }
      const res = room.joinSpectator(socket.id, payload?.name || 'Spectator');
      if (!res.ok) {
        respond(socket, ack, { ok: false, error: res.error });
        return;
      }
      socketToRoom.set(socket.id, code);
      void socket.join(code);
      socket.emit('SPECTATOR_JOINED', {
        roomCode: code,
        spectatorId: res.spectatorId,
        state: res.state,
      });
      broadcastVoicePeers(code);
      if (typeof ack === 'function') {
        ack({ ok: true, roomCode: code, spectatorId: res.spectatorId });
      }
    }
  );

  socket.on(
    'SET_SPECTATOR_QUEUE',
    (payload: { wantsNextMatch: boolean }, ack?: (res: ActionResponse) => void) => {
      const code = socketToRoom.get(socket.id);
      const room = code ? rooms.get(code) : undefined;
      const specId = room?.getSpectatorIdBySocket(socket.id);
      if (!room || !specId) {
        respond(socket, ack, { ok: false, error: 'Not spectating a room.' });
        return;
      }
      respond(socket, ack, room.setSpectatorQueue(specId, Boolean(payload?.wantsNextMatch)));
    }
  );

  // --- Lobby & Richup.io Host Controls (Humans-Only) ---
  socket.on('UPDATE_SETTINGS', (patch: Partial<RoomSettings>, ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.updateSettings(ctx.playerId, patch || {}));
  });

  socket.on('SELECT_TOKEN', (payload: { token: TokenType }, ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.selectToken(ctx.playerId, payload?.token));
  });

  socket.on('SELECT_COLOR', (payload: { color: string }, ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.selectColor(ctx.playerId, payload?.color));
  });

  socket.on('KICK_PLAYER', (payload: { playerId: string }, ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.kickPlayer(ctx.playerId, payload?.playerId));
  });

  socket.on('START_GAME', (ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.startGame(ctx.playerId));
  });

  socket.on('REMATCH', (ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.rematch(ctx.playerId));
  });

  // --- Authoritative Game Actions ---
  socket.on('ROLL_DICE', (ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.rollDice(ctx.playerId));
  });

  socket.on(
    'CHOOSE_BUS_MOVE',
    (payload: { steps: number }, ack?: (res: ActionResponse) => void) => {
      const ctx = getSocketContext(socket);
      if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
      respond(socket, ack, ctx.room.chooseBusMove(ctx.playerId, payload?.steps));
    }
  );

  socket.on(
    'CHOOSE_SPEED_TELEPORT',
    (payload: { tileId: number }, ack?: (res: ActionResponse) => void) => {
      const ctx = getSocketContext(socket);
      if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
      respond(socket, ack, ctx.room.chooseSpeedTeleport(ctx.playerId, payload?.tileId));
    }
  );

  socket.on('BUY_PROPERTY', (ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.buyProperty(ctx.playerId));
  });

  socket.on('DECLINE_PROPERTY', (ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.declineProperty(ctx.playerId));
  });

  socket.on('PLACE_BID', (payload: { amount: number }, ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.placeBid(ctx.playerId, payload?.amount));
  });

  socket.on('PASS_AUCTION', (ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.passAuction(ctx.playerId));
  });

  socket.on('BUILD_STRUCTURE', (payload: { tileId: number }, ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.buildStructure(ctx.playerId, payload?.tileId));
  });

  socket.on('SELL_STRUCTURE', (payload: { tileId: number }, ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.sellStructure(ctx.playerId, payload?.tileId));
  });

  socket.on('MORTGAGE_PROPERTY', (payload: { tileId: number }, ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.mortgageProperty(ctx.playerId, payload?.tileId));
  });

  socket.on('UNMORTGAGE_PROPERTY', (payload: { tileId: number }, ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.unmortgageProperty(ctx.playerId, payload?.tileId));
  });

  socket.on(
    'PROPOSE_TRADE',
    (
      payload: {
        toPlayerId: string;
        offerCash: number;
        requestCash: number;
        offerTileIds: number[];
        requestTileIds: number[];
        offerJailCards: number;
        requestJailCards: number;
        note?: string;
      },
      ack?: (res: ActionResponse) => void
    ) => {
      const ctx = getSocketContext(socket);
      if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
      respond(socket, ack, ctx.room.proposeTrade(ctx.playerId, payload));
    }
  );

  socket.on(
    'COUNTER_TRADE',
    (
      payload: {
        originalTradeId: string;
        offerCash: number;
        requestCash: number;
        offerTileIds: number[];
        requestTileIds: number[];
        offerJailCards: number;
        requestJailCards: number;
        note?: string;
      },
      ack?: (res: ActionResponse) => void
    ) => {
      const ctx = getSocketContext(socket);
      if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
      respond(socket, ack, ctx.room.counterTrade(ctx.playerId, payload?.originalTradeId, payload));
    }
  );

  socket.on('ACCEPT_TRADE', (payload: { tradeId: string }, ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.acceptTrade(ctx.playerId, payload?.tradeId));
  });

  socket.on('DECLINE_TRADE', (payload: { tradeId: string }, ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.declineTrade(ctx.playerId, payload?.tradeId));
  });

  socket.on('CANCEL_TRADE', (payload: { tradeId: string }, ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.cancelTrade(ctx.playerId, payload?.tradeId));
  });

  socket.on('PAY_BAIL', (ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.payBail(ctx.playerId));
  });

  socket.on('USE_JAIL_CARD', (ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.useJailCard(ctx.playerId));
  });

  socket.on('PAY_DEBT', (ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.payDebt(ctx.playerId));
  });

  socket.on('DECLARE_BANKRUPTCY', (ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.declareBankruptcy(ctx.playerId));
  });

  socket.on('END_TURN', (ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.endTurn(ctx.playerId));
  });

  // --- Social (Players & Live Spectators) ---
  socket.on('SEND_CHAT', (payload: { message: string }, ack?: (res: ActionResponse) => void) => {
    const code = socketToRoom.get(socket.id);
    const room = code ? rooms.get(code) : undefined;
    const partId = room?.getPlayerIdBySocket(socket.id) ?? room?.getSpectatorIdBySocket(socket.id);
    if (!room || !partId) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, room.sendChat(partId, payload?.message || ''));
  });

  socket.on('SEND_EMOTE', (payload: { emote: string }, ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.sendEmote(ctx.playerId, payload?.emote || ''));
  });

  // --- Peer-to-Peer WebRTC Voice Chat Signaling (Zero Server Media Bandwidth) ---
  socket.on('VOICE_JOIN', (ack?: (res: { ok: boolean; peers?: VoicePeer[] }) => void) => {
    const code = socketToRoom.get(socket.id);
    const room = code ? rooms.get(code) : undefined;
    const info = room?.getParticipantInfo(socket.id);
    if (!code || !room || !info) {
      if (typeof ack === 'function') ack({ ok: false });
      return;
    }
    let peers = voiceRooms.get(code);
    if (!peers) {
      peers = new Map<string, VoicePeer>();
      voiceRooms.set(code, peers);
    }
    const existing = Array.from(peers.values()).filter((p) => p.socketId !== socket.id);
    const mePeer: VoicePeer = {
      socketId: socket.id,
      participantId: info.id,
      name: info.name,
      color: info.color,
      muted: false,
      speaking: false,
    };
    peers.set(socket.id, mePeer);
    socket.to(code).emit('VOICE_PEER_JOINED', mePeer);
    broadcastVoicePeers(code);
    if (typeof ack === 'function') ack({ ok: true, peers: existing });
  });

  socket.on('VOICE_LEAVE', () => {
    removeSocketFromVoice(socket.id);
  });

  socket.on(
    'VOICE_SIGNAL',
    (payload: { targetSocketId: string; signal: unknown }) => {
      const code = socketToRoom.get(socket.id);
      if (!code || !payload?.targetSocketId) return;
      const targetCode = socketToRoom.get(payload.targetSocketId);
      if (targetCode !== code) return; // strictly same-room peers only
      io.to(payload.targetSocketId).emit('VOICE_SIGNAL', {
        fromSocketId: socket.id,
        signal: payload.signal,
      });
    }
  );

  socket.on('VOICE_STATE', (payload: { muted?: boolean; speaking?: boolean }) => {
    const code = socketToRoom.get(socket.id);
    if (!code) return;
    const peers = voiceRooms.get(code);
    const peer = peers?.get(socket.id);
    if (!peer) return;
    if (typeof payload?.muted === 'boolean') peer.muted = payload.muted;
    if (typeof payload?.speaking === 'boolean') peer.speaking = payload.speaking;
    broadcastVoicePeers(code);
  });

  socket.on('disconnect', () => {
    const code = socketToRoom.get(socket.id);
    removeSocketFromVoice(socket.id, code);
    socketToRoom.delete(socket.id);
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;
    room.handleDisconnect(socket.id);
    room.leaveSpectator(socket.id);
  });
});

async function bootstrap(): Promise<void> {
  persistence = await createPersistenceAdapter();
  const saved = await persistence.loadAllRooms();
  for (const record of saved) {
    if (record.state.phase !== 'GAME_OVER') {
      rooms.set(record.roomCode, new GameRoom(record.roomCode, broadcaster, undefined, record));
    }
  }

  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      const stale = !room.hasConnectedHumans() && now - room.state.serverTime > 30 * 60 * 1000;
      if (stale) {
        room.destroy();
        rooms.delete(code);
        void persistence.deleteRoom(code);
      }
    }
  }, 5 * 60 * 1000);

  httpServer.listen(PORT, () => {
    console.log(
      `[METROPOLIS TYCOON 3D] Authoritative Humans-Only Socket.io server listening on http://localhost:${PORT} (persistence: ${persistence.mode})`
    );
  });
}

async function shutdown(): Promise<void> {
  console.log('\n[Server] Graceful shutdown...');
  for (const room of rooms.values()) {
    await persistence.saveRoom(room.toPersistedRecord());
    room.destroy();
  }
  await persistence.close();
  httpServer.close(() => process.exit(0));
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

void bootstrap();
