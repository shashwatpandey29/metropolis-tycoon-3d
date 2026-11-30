import 'dotenv/config';
import http from 'node:http';
import { createAdapter } from '@socket.io/redis-adapter';
import cors from 'cors';
import express from 'express';
import { Redis as IoRedis } from 'ioredis';
import { Server, type Socket } from 'socket.io';
import {
  createPersistenceAdapter,
  getRedisTcpUrl,
  type PersistenceAdapter,
} from './db.js';
import { GameRoom, type RoomBroadcaster } from './GameRoom.js';
import { generateRoomCode } from './rulesEngine.js';
import type {
  ActionResponse,
  EmoteEvent,
  GameState,
  PersistedRoomRecord,
  PlayerProfile,
  PublicRoomSummary,
  RoomJoinedPayload,
  RoomPreview,
  RoomSettings,
  SecretMission,
  TokenType,
  VoicePeer,
} from './types.js';

const PORT = Number(process.env.PORT || 4000);
const IS_VERCEL = Boolean(process.env.VERCEL);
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
  path: '/socket.io',
  cors: {
    origin: corsOrigin,
    methods: ['GET', 'POST'],
    credentials: true,
  },
  pingTimeout: 20000,
  pingInterval: 25000,
});

// Local in-process room cache (used in local dev without Redis)
const localRooms = new Map<string, GameRoom>();
// Per-instance map for sockets currently connected to THIS process
const socketToRoom = new Map<string, string>();
const socketToParticipant = new Map<string, string>();

let persistence!: PersistenceAdapter;
let redisPubClient: IoRedis | null = null;
let redisSubClient: IoRedis | null = null;
let redisAdapterActive = false;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function initBackend(): Promise<void> {
  persistence = await createPersistenceAdapter();

  const redisTcpUrl = getRedisTcpUrl();
  if (redisTcpUrl) {
    try {
      const tlsOpt = redisTcpUrl.startsWith('rediss://') ? {} : undefined;
      redisPubClient = new IoRedis(redisTcpUrl, {
        tls: tlsOpt,
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
      });
      redisSubClient = redisPubClient.duplicate();
      redisPubClient.on('error', (err) => {
        console.warn('[Socket.IO Redis Pub] warning:', err.message);
      });
      redisSubClient.on('error', (err) => {
        console.warn('[Socket.IO Redis Sub] warning:', err.message);
      });
      io.adapter(createAdapter(redisPubClient, redisSubClient));
      redisAdapterActive = true;
      console.log('[Socket.IO] Redis Pub/Sub cross-instance adapter enabled.');
    } catch (err) {
      console.warn('[Socket.IO] Redis adapter setup warning (continuing single-instance):', err);
    }
  }

  // Restore saved rooms into memory when running locally (non-distributed mode)
  if (!persistence.isDistributed) {
    const saved = await persistence.loadAllRooms();
    for (const record of saved) {
      if (record.state.phase !== 'GAME_OVER') {
        localRooms.set(
          record.roomCode,
          new GameRoom(record.roomCode, localBroadcaster, undefined, record, {
            preserveLiveConnections: false,
            disableTickLoop: IS_VERCEL,
          })
        );
      }
    }
  }
}

const readyPromise = initBackend();

// Ensure persistence + Redis adapter finish initializing before any HTTP route or socket connects
app.use(async (_req, _res, next) => {
  try {
    await readyPromise;
    next();
  } catch (err) {
    next(err);
  }
});

io.use(async (_socket, next) => {
  try {
    await readyPromise;
    next();
  } catch (err) {
    next(err instanceof Error ? err : new Error('Server initialization failed'));
  }
});

// =========================================================================
// PROFILES & LEADERBOARD
// =========================================================================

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
      await persistence.saveProfile(existing);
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
  await persistence.saveProfile(fresh);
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

// =========================================================================
// PUBLIC ROOMS & VOICE HELPERS
// =========================================================================

function recordToPublicSummary(record: PersistedRoomRecord): PublicRoomSummary | null {
  const st = record.state;
  if (!st.settings.isPublic) return null;
  if (st.phase === 'GAME_OVER') return null;
  if (st.players.length === 0) return null;
  const host = st.players.find((p) => p.isHost) ?? st.players[0];
  return {
    roomCode: st.roomCode,
    roomName: st.settings.roomName,
    phase: st.phase,
    playerCount: st.players.length,
    maxPlayers: st.settings.maxPlayers,
    startingCash: st.settings.startingCash,
    turnTimerSeconds: st.settings.turnTimerSeconds,
    hostName: host?.name ?? 'Open Table',
  };
}

async function getPublicRooms(): Promise<PublicRoomSummary[]> {
  if (persistence.isDistributed) {
    const records = await persistence.loadAllRooms();
    const list: PublicRoomSummary[] = [];
    for (const rec of records) {
      const summary = recordToPublicSummary(rec);
      if (summary) list.push(summary);
    }
    return list.sort((a, b) => (a.phase === 'LOBBY' ? -1 : 1) - (b.phase === 'LOBBY' ? -1 : 1));
  }

  const list: PublicRoomSummary[] = [];
  for (const room of localRooms.values()) {
    if (!room.state.settings.isPublic) continue;
    if (room.state.phase === 'GAME_OVER') continue;
    if (room.state.players.length === 0) continue;
    list.push(room.getSummary());
  }
  return list.sort((a, b) => (a.phase === 'LOBBY' ? -1 : 1) - (b.phase === 'LOBBY' ? -1 : 1));
}

async function broadcastPublicRooms(): Promise<void> {
  const list = await getPublicRooms();
  io.emit('PUBLIC_ROOMS_LIST', list);
}

async function broadcastVoicePeers(roomCode: string, peersOverride?: VoicePeer[]): Promise<void> {
  const peers = peersOverride ?? (await persistence.getVoicePeers(roomCode));
  io.to(roomCode).emit('VOICE_PEERS_UPDATE', peers);
}

async function removeSocketFromVoice(socketId: string, roomCode?: string): Promise<void> {
  const code = roomCode ?? socketToRoom.get(socketId);
  if (!code) return;
  const participantKey = socketToParticipant.get(socketId) ?? socketId;
  const { removed, peers } = await persistence.removeVoicePeer(code, participantKey);
  if (removed) {
    io.to(code).emit('VOICE_PEER_LEFT', {
      socketId: removed.socketId,
      participantId: removed.participantId,
    });
    await broadcastVoicePeers(code, peers);
  }
}

// =========================================================================
// ATOMIC ROOM EXECUTION (DISTRIBUTED REDIS LOCK OR LOCAL IN-MEMORY)
// =========================================================================

const localBroadcaster: RoomBroadcaster = {
  emitState: (roomCode, state) => {
    io.to(roomCode).emit('STATE_UPDATE', state);
  },
  emitEmote: (roomCode, emote) => {
    io.to(roomCode).emit('EMOTE_BROADCAST', emote);
  },
  emitPublicRooms: () => {
    void broadcastPublicRooms();
  },
  persistRoom: (record) => {
    if (persistence) {
      void persistence.saveRoom(record);
    }
  },
  onPlayerKicked: (socketId, reason) => {
    const code = socketToRoom.get(socketId);
    if (code) {
      void removeSocketFromVoice(socketId, code);
      io.in(socketId).socketsLeave(code);
      socketToRoom.delete(socketId);
      socketToParticipant.delete(socketId);
    }
    io.to(socketId).emit('KICKED_FROM_ROOM', { message: reason });
  },
  onSpectatorPromoted: (socketId, payload) => {
    io.to(socketId).emit('ROOM_JOINED', payload);
  },
  emitPrivateMission: (socketId, mission) => {
    io.to(socketId).emit('PRIVATE_MISSION_UPDATE', mission);
  },
  onMatchFinished: (state) => {
    void recordMatchFinishedToProfiles(state);
  },
};

interface BufferedEvents {
  latestState: { roomCode: string; state: GameState } | null;
  latestRecord: PersistedRoomRecord | null;
  emotes: { roomCode: string; emote: EmoteEvent }[];
  missions: { socketId: string; mission: SecretMission | null }[];
  kicks: { socketId: string; reason: string }[];
  promotions: { socketId: string; payload: RoomJoinedPayload }[];
  updatePublicRooms: boolean;
  finishedState: GameState | null;
}

function createBufferedBroadcaster(): {
  broadcaster: RoomBroadcaster;
  events: BufferedEvents;
} {
  const events: BufferedEvents = {
    latestState: null,
    latestRecord: null,
    emotes: [],
    missions: [],
    kicks: [],
    promotions: [],
    updatePublicRooms: false,
    finishedState: null,
  };

  const broadcaster: RoomBroadcaster = {
    emitState: (roomCode, state) => {
      events.latestState = { roomCode, state };
    },
    emitEmote: (roomCode, emote) => {
      events.emotes.push({ roomCode, emote });
    },
    emitPublicRooms: () => {
      events.updatePublicRooms = true;
    },
    persistRoom: (record) => {
      events.latestRecord = record;
    },
    onPlayerKicked: (socketId, reason) => {
      events.kicks.push({ socketId, reason });
    },
    onSpectatorPromoted: (socketId, payload) => {
      events.promotions.push({ socketId, payload });
    },
    emitPrivateMission: (socketId, mission) => {
      events.missions.push({ socketId, mission });
    },
    onMatchFinished: (state) => {
      events.finishedState = state;
    },
  };

  return { broadcaster, events };
}

async function flushBufferedEvents(
  roomCode: string,
  events: BufferedEvents,
  deleteRoom = false
): Promise<void> {
  // 1. Commit state to Redis BEFORE broadcasting so any instance receiving STATE_UPDATE sees fresh state
  if (deleteRoom) {
    await persistence.deleteRoom(roomCode);
  } else if (events.latestRecord) {
    await persistence.saveRoom(events.latestRecord);
  }

  // 2. Emit cross-instance Socket.IO events (routed via @socket.io/redis-adapter)
  for (const kick of events.kicks) {
    await removeSocketFromVoice(kick.socketId, roomCode);
    io.in(kick.socketId).socketsLeave(roomCode);
    socketToRoom.delete(kick.socketId);
    socketToParticipant.delete(kick.socketId);
    io.to(kick.socketId).emit('KICKED_FROM_ROOM', { message: kick.reason });
  }
  for (const promo of events.promotions) {
    io.to(promo.socketId).emit('ROOM_JOINED', promo.payload);
  }
  for (const m of events.missions) {
    io.to(m.socketId).emit('PRIVATE_MISSION_UPDATE', m.mission);
  }
  if (events.latestState) {
    io.to(events.latestState.roomCode).emit('STATE_UPDATE', events.latestState.state);
  }
  for (const em of events.emotes) {
    io.to(em.roomCode).emit('EMOTE_BROADCAST', em.emote);
  }
  if (events.updatePublicRooms) {
    void broadcastPublicRooms();
  }
  if (events.finishedState) {
    void recordMatchFinishedToProfiles(events.finishedState);
  }
}

async function acquireLockWithRetry(roomCode: string, maxWaitMs = 3000): Promise<string | null> {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    const token = await persistence.acquireRoomLock(roomCode, 5000);
    if (token) return token;
    await sleep(25 + Math.floor(Math.random() * 25));
  }
  return null;
}

interface RoomExecResult<T> {
  found: boolean;
  value?: T;
  lockTimeout?: boolean;
}

async function withRoom<T>(
  roomCode: string,
  fn: (room: GameRoom) => { result: T; deleteRoom?: boolean },
  options?: { skipDeadlines?: boolean }
): Promise<RoomExecResult<T>> {
  const code = roomCode.trim().toUpperCase();
  if (!code) return { found: false };

  if (!persistence.isDistributed) {
    const room = localRooms.get(code);
    if (!room) return { found: false };
    if (!options?.skipDeadlines) {
      room.checkDeadlines();
    }
    const { result, deleteRoom } = fn(room);
    if (deleteRoom) {
      room.destroy();
      localRooms.delete(code);
      await persistence.deleteRoom(code);
      void broadcastPublicRooms();
    }
    return { found: true, value: result };
  }

  const lockToken = await acquireLockWithRetry(code);
  if (!lockToken) {
    return { found: true, lockTimeout: true };
  }

  try {
    const record = await persistence.getRoom(code);
    if (!record) return { found: false };

    const { broadcaster, events } = createBufferedBroadcaster();
    const room = new GameRoom(code, broadcaster, undefined, record, {
      preserveLiveConnections: true,
      disableTickLoop: true,
    });

    if (!options?.skipDeadlines) {
      room.checkDeadlines();
    }

    const { result, deleteRoom } = fn(room);
    await flushBufferedEvents(code, events, Boolean(deleteRoom));
    return { found: true, value: result };
  } finally {
    await persistence.releaseRoomLock(code, lockToken);
  }
}

async function withPlayerAction(
  socket: Socket,
  ack: ((res: ActionResponse) => void) | undefined,
  action: (room: GameRoom, playerId: string) => ActionResponse
): Promise<void> {
  const code = socketToRoom.get(socket.id);
  if (!code) {
    respond(socket, ack, { ok: false, error: 'Not in a room.' });
    return;
  }

  const exec = await withRoom<ActionResponse>(code, (room) => {
    const playerId = room.getPlayerIdBySocket(socket.id);
    if (!playerId) {
      return { result: { ok: false, error: 'Not seated in this room.' } };
    }
    return { result: action(room, playerId) };
  });

  if (exec.lockTimeout) {
    respond(socket, ack, { ok: false, error: 'Table busy — please try again.' });
    return;
  }
  if (!exec.found || !exec.value) {
    respond(socket, ack, { ok: false, error: 'Room is no longer active.' });
    return;
  }
  respond(socket, ack, exec.value);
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

// =========================================================================
// HTTP REST ENDPOINTS (ZERO-WEBSOCKET HOME SCREEN & HEALTH)
// =========================================================================

app.get('/health', async (_req, res) => {
  const publicList = await getPublicRooms();
  const activeCount = persistence.isDistributed
    ? (await persistence.loadAllRooms()).length
    : localRooms.size;
  res.json({
    status: 'ok',
    service: 'metropolis-tycoon-3d-server',
    mode: 'humans-only',
    platform: IS_VERCEL ? 'vercel-fluid' : 'node-standalone',
    persistence: persistence?.mode ?? 'initializing',
    redisAdapter: redisAdapterActive,
    activeRooms: activeCount,
    publicRooms: publicList.length,
    uptimeSeconds: Math.round(process.uptime()),
  });
});

app.get('/rooms', async (_req, res) => {
  res.json({ rooms: await getPublicRooms() });
});

app.get('/api/room/:code', async (req, res) => {
  const code = (req.params.code || '').trim().toUpperCase();
  if (!code) {
    res.status(404).json({ ok: false, error: 'Room not found' });
    return;
  }
  if (persistence.isDistributed) {
    const record = await persistence.getRoom(code);
    if (!record) {
      res.status(404).json({ ok: false, error: 'Room not found' });
      return;
    }
    const tmp = new GameRoom(code, createBufferedBroadcaster().broadcaster, undefined, record, {
      preserveLiveConnections: true,
      disableTickLoop: true,
    });
    res.json({ ok: true, preview: tmp.getPreview() });
    return;
  }

  const room = localRooms.get(code);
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

app.get('/api/profile/:profileId', async (req, res) => {
  const pid = (req.params.profileId || '').trim().slice(0, 48);
  if (!pid) {
    res.status(400).json({ ok: false, error: 'Invalid profile ID' });
    return;
  }
  const displayName =
    typeof req.query.displayName === 'string' ? req.query.displayName : undefined;
  const profile = await getOrCreateProfile(pid, displayName);
  res.json({ ok: true, profile });
});

// =========================================================================
// SOCKET.IO REAL-TIME MULTIPLAYER HANDLERS
// =========================================================================

io.on('connection', (socket) => {
  socket.on('LIST_PUBLIC_ROOMS', async () => {
    socket.emit('PUBLIC_ROOMS_LIST', await getPublicRooms());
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
    async (
      payload: { roomCode: string },
      ack?: (res: { ok: boolean; preview?: RoomPreview; error?: string }) => void
    ) => {
      const code = (payload?.roomCode || '').trim().toUpperCase();
      if (persistence.isDistributed) {
        const record = await persistence.getRoom(code);
        if (!record) {
          if (typeof ack === 'function') ack({ ok: false, error: `Room "${code}" not found.` });
          return;
        }
        const tmp = new GameRoom(code, createBufferedBroadcaster().broadcaster, undefined, record, {
          preserveLiveConnections: true,
          disableTickLoop: true,
        });
        if (typeof ack === 'function') ack({ ok: true, preview: tmp.getPreview() });
        return;
      }

      const room = localRooms.get(code);
      if (!room) {
        if (typeof ack === 'function') ack({ ok: false, error: `Room "${code}" not found.` });
        return;
      }
      if (typeof ack === 'function') ack({ ok: true, preview: room.getPreview() });
    }
  );

  socket.on(
    'CREATE_ROOM',
    async (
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
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const exists = persistence.isDistributed
          ? Boolean(await persistence.getRoom(code))
          : localRooms.has(code);
        if (!exists) break;
        code = generateRoomCode();
      }

      if (persistence.isDistributed) {
        const { broadcaster, events } = createBufferedBroadcaster();
        const room = new GameRoom(code, broadcaster, payload?.settings, undefined, {
          disableTickLoop: true,
        });
        const join = room.joinPlayer(
          socket.id,
          payload?.playerName || 'Host',
          payload?.token,
          payload?.color,
          payload?.profileId
        );
        if (!join.ok) {
          respond(socket, ack, { ok: false, error: join.error });
          return;
        }
        await flushBufferedEvents(code, events, false);
        socketToRoom.set(socket.id, code);
        socketToParticipant.set(socket.id, join.payload.playerId);
        await socket.join(code);
        socket.emit('ROOM_JOINED', join.payload);
        respond(socket, ack, {
          ok: true,
          roomCode: code,
          playerId: join.payload.playerId,
          sessionToken: join.payload.sessionToken,
        });
        return;
      }

      const room = new GameRoom(code, localBroadcaster, payload?.settings, undefined, {
        disableTickLoop: IS_VERCEL,
      });
      localRooms.set(code, room);
      const join = room.joinPlayer(
        socket.id,
        payload?.playerName || 'Host',
        payload?.token,
        payload?.color,
        payload?.profileId
      );
      if (!join.ok) {
        localRooms.delete(code);
        respond(socket, ack, { ok: false, error: join.error });
        return;
      }

      socketToRoom.set(socket.id, code);
      socketToParticipant.set(socket.id, join.payload.playerId);
      await socket.join(code);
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
    async (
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
      const exec = await withRoom(code, (room) => {
        const join = room.joinPlayer(
          socket.id,
          payload?.playerName || 'Player',
          payload?.token,
          payload?.color,
          payload?.profileId
        );
        return { result: join };
      });

      if (exec.lockTimeout) {
        respond(socket, ack, { ok: false, error: 'Room busy — please retry.' });
        return;
      }
      if (!exec.found || !exec.value) {
        respond(socket, ack, { ok: false, error: `Room "${code}" was not found.` });
        return;
      }
      if (!exec.value.ok) {
        respond(socket, ack, { ok: false, error: exec.value.error });
        return;
      }

      socketToRoom.set(socket.id, code);
      socketToParticipant.set(socket.id, exec.value.payload.playerId);
      await socket.join(code);
      socket.emit('ROOM_JOINED', exec.value.payload);
      await broadcastVoicePeers(code);
      respond(socket, ack, {
        ok: true,
        roomCode: code,
        playerId: exec.value.payload.playerId,
        sessionToken: exec.value.payload.sessionToken,
      });
    }
  );

  socket.on(
    'RECONNECT_SESSION',
    async (
      payload: { roomCode: string; sessionToken: string },
      ack?: (res: ActionResponse) => void
    ) => {
      const code = (payload?.roomCode || '').trim().toUpperCase();
      const exec = await withRoom(code, (room) => {
        const res = room.reconnectSession(socket.id, payload?.sessionToken || '');
        return { result: res };
      });

      if (exec.lockTimeout) {
        respond(socket, ack, { ok: false, error: 'Reconnecting — retrying...' });
        return;
      }
      if (!exec.found || !exec.value) {
        respond(socket, ack, { ok: false, error: 'Saved room is no longer active.' });
        return;
      }
      if (!exec.value.ok) {
        respond(socket, ack, { ok: false, error: exec.value.error });
        return;
      }

      socketToRoom.set(socket.id, code);
      socketToParticipant.set(socket.id, exec.value.payload.playerId);
      await socket.join(code);
      socket.emit('ROOM_JOINED', exec.value.payload);
      socket.emit('VOICE_PEERS_UPDATE', await persistence.getVoicePeers(code));
      respond(socket, ack, {
        ok: true,
        roomCode: code,
        playerId: exec.value.payload.playerId,
        sessionToken: exec.value.payload.sessionToken,
      });
    }
  );

  socket.on(
    'RECONNECT_SPECTATOR',
    async (
      payload: { roomCode: string; spectatorId: string; name?: string },
      ack?: (res: ActionResponse & { spectatorId?: string }) => void
    ) => {
      const code = (payload?.roomCode || '').trim().toUpperCase();
      const exec = await withRoom(code, (room) => {
        const res = room.reconnectSpectator(
          socket.id,
          payload?.spectatorId || '',
          payload?.name || 'Spectator'
        );
        return { result: res };
      });

      if (!exec.found || !exec.value || !exec.value.ok) {
        respond(socket, ack, { ok: false, error: 'Room is no longer active.' });
        return;
      }

      socketToRoom.set(socket.id, code);
      socketToParticipant.set(socket.id, exec.value.spectatorId);
      await socket.join(code);
      socket.emit('SPECTATOR_JOINED', {
        roomCode: code,
        spectatorId: exec.value.spectatorId,
        state: exec.value.state,
      });
      socket.emit('VOICE_PEERS_UPDATE', await persistence.getVoicePeers(code));
      if (typeof ack === 'function') {
        ack({ ok: true, roomCode: code, spectatorId: exec.value.spectatorId });
      }
    }
  );

  socket.on('LEAVE_ROOM', async (ack?: (res: ActionResponse) => void) => {
    const code = socketToRoom.get(socket.id);
    if (!code) {
      respond(socket, ack, { ok: true });
      return;
    }
    await removeSocketFromVoice(socket.id, code);

    const exec = await withRoom<ActionResponse>(code, (room) => {
      const playerId = room.getPlayerIdBySocket(socket.id);
      if (playerId) {
        const res = room.leavePlayer(playerId);
        const isEmpty = room.state.players.length === 0;
        return { result: res, deleteRoom: isEmpty };
      }
      room.leaveSpectator(socket.id);
      return { result: { ok: true } };
    });

    await socket.leave(code);
    socketToRoom.delete(socket.id);
    socketToParticipant.delete(socket.id);
    respond(socket, ack, exec.value ?? { ok: true });
  });

  socket.on(
    'JOIN_SPECTATOR',
    async (
      payload: { roomCode: string; name?: string },
      ack?: (res: ActionResponse & { spectatorId?: string }) => void
    ) => {
      const code = (payload?.roomCode || '').trim().toUpperCase();
      const exec = await withRoom(code, (room) => {
        const res = room.joinSpectator(socket.id, payload?.name || 'Spectator');
        return { result: res };
      });

      if (!exec.found || !exec.value) {
        respond(socket, ack, { ok: false, error: `Room "${code}" not found.` });
        return;
      }
      if (!exec.value.ok) {
        respond(socket, ack, { ok: false, error: exec.value.error });
        return;
      }

      socketToRoom.set(socket.id, code);
      socketToParticipant.set(socket.id, exec.value.spectatorId);
      await socket.join(code);
      socket.emit('SPECTATOR_JOINED', {
        roomCode: code,
        spectatorId: exec.value.spectatorId,
        state: exec.value.state,
      });
      await broadcastVoicePeers(code);
      if (typeof ack === 'function') {
        ack({ ok: true, roomCode: code, spectatorId: exec.value.spectatorId });
      }
    }
  );

  socket.on(
    'SET_SPECTATOR_QUEUE',
    async (payload: { wantsNextMatch: boolean }, ack?: (res: ActionResponse) => void) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return respond(socket, ack, { ok: false, error: 'Not spectating a room.' });
      const exec = await withRoom<ActionResponse>(code, (room) => {
        const specId = room.getSpectatorIdBySocket(socket.id);
        if (!specId) return { result: { ok: false, error: 'Not spectating a room.' } };
        return { result: room.setSpectatorQueue(specId, Boolean(payload?.wantsNextMatch)) };
      });
      respond(socket, ack, exec.value ?? { ok: false, error: 'Room not found.' });
    }
  );

  // --- Serverless Deadline Sync (Replaces 24/7 idle server setInterval) ---
  socket.on('SYNC_TIMERS', async (ack?: (res: ActionResponse) => void) => {
    const code = socketToRoom.get(socket.id);
    if (!code) {
      if (typeof ack === 'function') ack({ ok: true });
      return;
    }
    await withRoom(code, () => ({ result: { ok: true } }));
    if (typeof ack === 'function') ack({ ok: true });
  });

  // --- Lobby & Richup.io Host Controls (Humans-Only) ---
  socket.on('UPDATE_SETTINGS', (patch: Partial<RoomSettings>, ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.updateSettings(pid, patch || {}));
  });

  socket.on('SELECT_TOKEN', (payload: { token: TokenType }, ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.selectToken(pid, payload?.token));
  });

  socket.on('SELECT_COLOR', (payload: { color: string }, ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.selectColor(pid, payload?.color));
  });

  socket.on('KICK_PLAYER', (payload: { playerId: string }, ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.kickPlayer(pid, payload?.playerId));
  });

  socket.on('START_GAME', (ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.startGame(pid));
  });

  socket.on('REMATCH', (ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.rematch(pid));
  });

  // --- Authoritative Game Actions ---
  socket.on('ROLL_DICE', (ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.rollDice(pid));
  });

  socket.on('CHOOSE_BUS_MOVE', (payload: { steps: number }, ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.chooseBusMove(pid, payload?.steps));
  });

  socket.on(
    'CHOOSE_SPEED_TELEPORT',
    (payload: { tileId: number }, ack?: (res: ActionResponse) => void) => {
      void withPlayerAction(socket, ack, (room, pid) =>
        room.chooseSpeedTeleport(pid, payload?.tileId)
      );
    }
  );

  socket.on('BUY_PROPERTY', (ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.buyProperty(pid));
  });

  socket.on('DECLINE_PROPERTY', (ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.declineProperty(pid));
  });

  socket.on('PLACE_BID', (payload: { amount: number }, ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.placeBid(pid, payload?.amount));
  });

  socket.on('PASS_AUCTION', (ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.passAuction(pid));
  });

  socket.on('BUILD_STRUCTURE', (payload: { tileId: number }, ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.buildStructure(pid, payload?.tileId));
  });

  socket.on('SELL_STRUCTURE', (payload: { tileId: number }, ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.sellStructure(pid, payload?.tileId));
  });

  socket.on('MORTGAGE_PROPERTY', (payload: { tileId: number }, ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.mortgageProperty(pid, payload?.tileId));
  });

  socket.on(
    'UNMORTGAGE_PROPERTY',
    (payload: { tileId: number }, ack?: (res: ActionResponse) => void) => {
      void withPlayerAction(socket, ack, (room, pid) =>
        room.unmortgageProperty(pid, payload?.tileId)
      );
    }
  );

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
      void withPlayerAction(socket, ack, (room, pid) => room.proposeTrade(pid, payload));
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
      void withPlayerAction(socket, ack, (room, pid) =>
        room.counterTrade(pid, payload?.originalTradeId, payload)
      );
    }
  );

  socket.on('ACCEPT_TRADE', (payload: { tradeId: string }, ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.acceptTrade(pid, payload?.tradeId));
  });

  socket.on('DECLINE_TRADE', (payload: { tradeId: string }, ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.declineTrade(pid, payload?.tradeId));
  });

  socket.on('CANCEL_TRADE', (payload: { tradeId: string }, ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.cancelTrade(pid, payload?.tradeId));
  });

  socket.on('PAY_BAIL', (ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.payBail(pid));
  });

  socket.on('USE_JAIL_CARD', (ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.useJailCard(pid));
  });

  socket.on('PAY_DEBT', (ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.payDebt(pid));
  });

  socket.on('DECLARE_BANKRUPTCY', (ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.declareBankruptcy(pid));
  });

  socket.on('END_TURN', (ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.endTurn(pid));
  });

  // --- Social (Players & Live Spectators) ---
  socket.on('SEND_CHAT', async (payload: { message: string }, ack?: (res: ActionResponse) => void) => {
    const code = socketToRoom.get(socket.id);
    if (!code) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    const exec = await withRoom<ActionResponse>(code, (room) => {
      const partId = room.getPlayerIdBySocket(socket.id) ?? room.getSpectatorIdBySocket(socket.id);
      if (!partId) return { result: { ok: false, error: 'Not in a room.' } };
      return { result: room.sendChat(partId, payload?.message || '') };
    });
    respond(socket, ack, exec.value ?? { ok: false, error: 'Room not found.' });
  });

  socket.on('SEND_EMOTE', (payload: { emote: string }, ack?: (res: ActionResponse) => void) => {
    void withPlayerAction(socket, ack, (room, pid) => room.sendEmote(pid, payload?.emote || ''));
  });

  // --- Peer-to-Peer WebRTC Voice Chat Signaling (Cross-Instance via Redis) ---
  socket.on(
    'VOICE_JOIN',
    async (
      payloadOrAck?:
        | { silentRefresh?: boolean }
        | ((res: { ok: boolean; peers?: VoicePeer[] }) => void),
      maybeAck?: (res: { ok: boolean; peers?: VoicePeer[] }) => void
    ) => {
      const ack = typeof payloadOrAck === 'function' ? payloadOrAck : maybeAck;
      const silentRefresh =
        typeof payloadOrAck === 'object' && payloadOrAck !== null
          ? Boolean(payloadOrAck.silentRefresh)
          : false;

      const code = socketToRoom.get(socket.id);
      if (!code) {
        if (typeof ack === 'function') ack({ ok: false });
        return;
      }

      const exec = await withRoom(
        code,
        (room) => ({ result: room.getParticipantInfo(socket.id) }),
        { skipDeadlines: true }
      );
      const info = exec.value;
      if (!info) {
        if (typeof ack === 'function') ack({ ok: false });
        return;
      }

      const existingPeers = await persistence.getVoicePeers(code);
      const existingOthers = existingPeers.filter((p) => p.participantId !== info.id);
      const mePeer: VoicePeer = {
        socketId: socket.id,
        participantId: info.id,
        name: info.name,
        color: info.color,
        muted: false,
        speaking: false,
      };
      const updatedPeers = await persistence.upsertVoicePeer(code, mePeer);
      if (!silentRefresh) {
        socket.to(code).emit('VOICE_PEER_JOINED', mePeer);
      }
      await broadcastVoicePeers(code, updatedPeers);
      if (typeof ack === 'function') ack({ ok: true, peers: existingOthers });
    }
  );

  socket.on('VOICE_LEAVE', async () => {
    await removeSocketFromVoice(socket.id);
  });

  socket.on(
    'VOICE_SIGNAL',
    async (payload: { targetSocketId: string; signal: unknown }) => {
      const code = socketToRoom.get(socket.id);
      if (!code || !payload?.targetSocketId) return;
      const validTarget = await persistence.isVoiceSocketInRoom(code, payload.targetSocketId);
      if (!validTarget) return; // strictly same-room peers only
      io.to(payload.targetSocketId).emit('VOICE_SIGNAL', {
        fromSocketId: socket.id,
        signal: payload.signal,
      });
    }
  );

  socket.on('VOICE_STATE', async (payload: { muted?: boolean; speaking?: boolean }) => {
    const code = socketToRoom.get(socket.id);
    if (!code) return;
    const updated = await persistence.updateVoicePeerState(code, socket.id, {
      muted: payload?.muted,
      speaking: payload?.speaking,
    });
    if (updated) {
      await broadcastVoicePeers(code, updated);
    }
  });

  socket.on('disconnect', async () => {
    const code = socketToRoom.get(socket.id);
    const keepForSeamlessRefresh = IS_VERCEL || persistence.isDistributed;

    // On standalone local server, remove voice/spectator immediately; on Vercel Fluid, keep
    // voice roster + spectator slot intact so silent 300s Hobby refreshes never drop P2P audio!
    if (!keepForSeamlessRefresh) {
      await removeSocketFromVoice(socket.id, code);
    }
    socketToRoom.delete(socket.id);
    socketToParticipant.delete(socket.id);
    if (!code) return;

    await withRoom(
      code,
      (room) => {
        room.handleDisconnect(socket.id, keepForSeamlessRefresh);
        if (!keepForSeamlessRefresh) {
          room.leaveSpectator(socket.id);
        }
        return { result: true };
      },
      { skipDeadlines: true }
    );
  });
});

// =========================================================================
// STANDALONE NODE STARTUP (LOCAL DEV) + VERCEL FLUID COMPUTE EXPORT
// =========================================================================

async function startStandalone(): Promise<void> {
  await readyPromise;

  if (!persistence.isDistributed) {
    setInterval(() => {
      const now = Date.now();
      for (const [code, room] of localRooms.entries()) {
        const stale = !room.hasConnectedHumans() && now - room.state.serverTime > 30 * 60 * 1000;
        if (stale) {
          room.destroy();
          localRooms.delete(code);
          void persistence.deleteRoom(code);
        }
      }
    }, 5 * 60 * 1000);
  }

  httpServer.listen(PORT, () => {
    console.log(
      `[METROPOLIS TYCOON 3D] Authoritative Humans-Only Socket.io server listening on http://localhost:${PORT} (persistence: ${persistence.mode}, redisAdapter: ${redisAdapterActive})`
    );
  });
}

async function shutdown(): Promise<void> {
  console.log('\n[Server] Graceful shutdown...');
  for (const room of localRooms.values()) {
    await persistence?.saveRoom(room.toPersistedRecord());
    room.destroy();
  }
  await redisPubClient?.quit().catch(() => {});
  await redisSubClient?.quit().catch(() => {});
  await persistence?.close().catch(() => {});
  if (!IS_VERCEL) {
    httpServer.close(() => process.exit(0));
  }
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

if (!IS_VERCEL) {
  void startStandalone();
}

export default httpServer;
