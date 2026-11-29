import 'dotenv/config';
import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server, type Socket } from 'socket.io';
import { createPersistenceAdapter, type PersistenceAdapter } from './db.js';
import { GameRoom, type RoomBroadcaster } from './GameRoom.js';
import { generateRoomCode } from './rulesEngine.js';
import type { ActionResponse, PublicRoomSummary, RoomPreview, RoomSettings, TokenType } from './types.js';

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
let persistence: PersistenceAdapter;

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
      void sock.leave(code);
      socketToRoom.delete(socketId);
      sock.emit('KICKED_FROM_ROOM', { message: reason });
    }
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

io.on('connection', (socket) => {
  socket.emit('PUBLIC_ROOMS_LIST', getPublicRooms());

  socket.on('LIST_PUBLIC_ROOMS', () => {
    socket.emit('PUBLIC_ROOMS_LIST', getPublicRooms());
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
        payload?.color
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
      payload: { roomCode: string; playerName: string; token?: TokenType; color?: string },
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
        payload?.color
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
    const ctx = getSocketContext(socket);
    if (!ctx) {
      respond(socket, ack, { ok: true });
      return;
    }
    const res = ctx.room.leavePlayer(ctx.playerId);
    void socket.leave(ctx.room.roomCode);
    socketToRoom.delete(socket.id);

    if (ctx.room.state.players.length === 0) {
      ctx.room.destroy();
      rooms.delete(ctx.room.roomCode);
      void persistence.deleteRoom(ctx.room.roomCode);
      broadcaster.emitPublicRooms();
    }
    respond(socket, ack, res);
  });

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
      },
      ack?: (res: ActionResponse) => void
    ) => {
      const ctx = getSocketContext(socket);
      if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
      respond(socket, ack, ctx.room.proposeTrade(ctx.playerId, payload));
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

  // --- Social ---
  socket.on('SEND_CHAT', (payload: { message: string }, ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.sendChat(ctx.playerId, payload?.message || ''));
  });

  socket.on('SEND_EMOTE', (payload: { emote: string }, ack?: (res: ActionResponse) => void) => {
    const ctx = getSocketContext(socket);
    if (!ctx) return respond(socket, ack, { ok: false, error: 'Not in a room.' });
    respond(socket, ack, ctx.room.sendEmote(ctx.playerId, payload?.emote || ''));
  });

  socket.on('disconnect', () => {
    const code = socketToRoom.get(socket.id);
    socketToRoom.delete(socket.id);
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;
    room.handleDisconnect(socket.id);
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
