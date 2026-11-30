import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Redis as UpstashRedis } from '@upstash/redis';
import { Redis as IoRedis } from 'ioredis';
import { MongoClient, type Collection } from 'mongodb';
import type { PersistedRoomRecord, PlayerProfile, VoicePeer } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_STORE_DIR = path.join(__dirname, 'data');
const LOCAL_ROOMS_FILE = path.join(LOCAL_STORE_DIR, 'rooms.json');
const LOCAL_PROFILES_FILE = path.join(LOCAL_STORE_DIR, 'profiles.json');

const ROOM_TTL_SECONDS = 12 * 60 * 60; // 12 hours
const VOICE_TTL_SECONDS = 2 * 60 * 60; // 2 hours
const ROOM_INDEX_KEY = 'mt:rooms:index';
const PROFILES_HASH_KEY = 'mt:profiles';

const RELEASE_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;

export type PersistenceMode = 'upstash-redis' | 'redis' | 'mongodb' | 'local-json' | 'memory';

export interface PersistenceAdapter {
  readonly mode: PersistenceMode;
  readonly isDistributed: boolean;
  init(): Promise<void>;
  getRoom(roomCode: string): Promise<PersistedRoomRecord | null>;
  loadAllRooms(): Promise<PersistedRoomRecord[]>;
  saveRoom(record: PersistedRoomRecord): Promise<void>;
  deleteRoom(roomCode: string): Promise<void>;
  acquireRoomLock(roomCode: string, ttlMs?: number): Promise<string | null>;
  releaseRoomLock(roomCode: string, token: string): Promise<void>;
  getVoicePeers(roomCode: string): Promise<VoicePeer[]>;
  upsertVoicePeer(roomCode: string, peer: VoicePeer): Promise<VoicePeer[]>;
  removeVoicePeer(
    roomCode: string,
    participantOrSocketId: string
  ): Promise<{ removed: VoicePeer | null; peers: VoicePeer[] }>;
  updateVoicePeerState(
    roomCode: string,
    socketId: string,
    patch: { muted?: boolean; speaking?: boolean }
  ): Promise<VoicePeer[] | null>;
  isVoiceSocketInRoom(roomCode: string, socketId: string): Promise<boolean>;
  getProfile(profileId: string): Promise<PlayerProfile | null>;
  saveProfile(profile: PlayerProfile): Promise<void>;
  getTopProfiles(limit?: number): Promise<PlayerProfile[]>;
  close(): Promise<void>;
}

export function getRedisTcpUrl(): string | null {
  const url = (
    process.env.REDIS_URL ||
    process.env.KV_URL ||
    process.env.UPSTASH_REDIS_URL ||
    ''
  ).trim();
  return url || null;
}

function getUpstashRestConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim();
  if (url && token) return { url, token };
  return null;
}

function parseJsonValue<T>(val: unknown): T | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return null;
    }
  }
  return val as T;
}

function roomKey(roomCode: string): string {
  return `mt:room:${roomCode.toUpperCase()}`;
}

function lockKey(roomCode: string): string {
  return `mt:lock:room:${roomCode.toUpperCase()}`;
}

function voiceKey(roomCode: string): string {
  return `mt:voice:${roomCode.toUpperCase()}`;
}

function sortProfiles(list: PlayerProfile[], limit: number): PlayerProfile[] {
  return list
    .sort((a, b) => b.wins - a.wins || b.highestNetWorth - a.highestNetWorth)
    .slice(0, limit);
}

// =========================================================================
// 1. UPSTASH REDIS REST ADAPTER (PREFERRED ON VERCEL SERVERLESS / FLUID)
// =========================================================================

class UpstashRedisAdapter implements PersistenceAdapter {
  readonly mode = 'upstash-redis' as const;
  readonly isDistributed = true;
  private redis: UpstashRedis;

  constructor(url: string, token: string) {
    this.redis = new UpstashRedis({ url, token });
  }

  async init(): Promise<void> {
    await this.redis.ping();
    console.log('[DB] Connected to Upstash Redis REST persistence (distributed serverless mode).');
  }

  async getRoom(roomCode: string): Promise<PersistedRoomRecord | null> {
    const raw = await this.redis.get(roomKey(roomCode));
    return parseJsonValue<PersistedRoomRecord>(raw);
  }

  async loadAllRooms(): Promise<PersistedRoomRecord[]> {
    const codes = await this.redis.smembers<string[]>(ROOM_INDEX_KEY);
    if (!codes || codes.length === 0) return [];

    const keys = codes.map((c) => roomKey(c));
    const values = await this.redis.mget<unknown[]>(...keys);
    const records: PersistedRoomRecord[] = [];
    const expiredCodes: string[] = [];

    for (let i = 0; i < codes.length; i += 1) {
      const rec = parseJsonValue<PersistedRoomRecord>(values[i]);
      if (rec && rec.roomCode) {
        records.push(rec);
      } else {
        expiredCodes.push(codes[i]);
      }
    }

    if (expiredCodes.length > 0) {
      await this.redis.srem(ROOM_INDEX_KEY, ...expiredCodes);
    }
    return records;
  }

  async saveRoom(record: PersistedRoomRecord): Promise<void> {
    const code = record.roomCode.toUpperCase();
    const payload = JSON.stringify(record);
    await Promise.all([
      this.redis.set(roomKey(code), payload, { ex: ROOM_TTL_SECONDS }),
      this.redis.sadd(ROOM_INDEX_KEY, code),
    ]);
  }

  async deleteRoom(roomCode: string): Promise<void> {
    const code = roomCode.toUpperCase();
    await Promise.all([
      this.redis.del(roomKey(code), voiceKey(code), lockKey(code)),
      this.redis.srem(ROOM_INDEX_KEY, code),
    ]);
  }

  async acquireRoomLock(roomCode: string, ttlMs = 5000): Promise<string | null> {
    const token = crypto.randomBytes(12).toString('hex');
    const res = await this.redis.set(lockKey(roomCode), token, { nx: true, px: ttlMs });
    return res === 'OK' ? token : null;
  }

  async releaseRoomLock(roomCode: string, token: string): Promise<void> {
    try {
      await this.redis.eval(RELEASE_LOCK_LUA, [lockKey(roomCode)], [token]);
    } catch {
      // Lock may have already expired
    }
  }

  async getVoicePeers(roomCode: string): Promise<VoicePeer[]> {
    const all = await this.redis.hgetall<Record<string, unknown>>(voiceKey(roomCode));
    if (!all) return [];
    const peers: VoicePeer[] = [];
    for (const val of Object.values(all)) {
      const parsed = parseJsonValue<VoicePeer>(val);
      if (parsed && parsed.socketId) peers.push(parsed);
    }
    return peers;
  }

  async upsertVoicePeer(roomCode: string, peer: VoicePeer): Promise<VoicePeer[]> {
    const key = voiceKey(roomCode);
    await this.redis.hset(key, { [peer.participantId]: JSON.stringify(peer) });
    await this.redis.expire(key, VOICE_TTL_SECONDS);
    return this.getVoicePeers(roomCode);
  }

  async removeVoicePeer(
    roomCode: string,
    participantOrSocketId: string
  ): Promise<{ removed: VoicePeer | null; peers: VoicePeer[] }> {
    const key = voiceKey(roomCode);
    const current = await this.getVoicePeers(roomCode);
    const match = current.find(
      (p) => p.participantId === participantOrSocketId || p.socketId === participantOrSocketId
    );
    if (!match) return { removed: null, peers: current };
    await this.redis.hdel(key, match.participantId);
    const remaining = current.filter((p) => p.participantId !== match.participantId);
    if (remaining.length === 0) {
      await this.redis.del(key);
    }
    return { removed: match, peers: remaining };
  }

  async updateVoicePeerState(
    roomCode: string,
    socketId: string,
    patch: { muted?: boolean; speaking?: boolean }
  ): Promise<VoicePeer[] | null> {
    const current = await this.getVoicePeers(roomCode);
    const match = current.find((p) => p.socketId === socketId);
    if (!match) return null;
    if (typeof patch.muted === 'boolean') match.muted = patch.muted;
    if (typeof patch.speaking === 'boolean') match.speaking = patch.speaking;
    return this.upsertVoicePeer(roomCode, match);
  }

  async isVoiceSocketInRoom(roomCode: string, socketId: string): Promise<boolean> {
    const peers = await this.getVoicePeers(roomCode);
    return peers.some((p) => p.socketId === socketId);
  }

  async getProfile(profileId: string): Promise<PlayerProfile | null> {
    const raw = await this.redis.hget(PROFILES_HASH_KEY, profileId);
    return parseJsonValue<PlayerProfile>(raw);
  }

  async saveProfile(profile: PlayerProfile): Promise<void> {
    await this.redis.hset(PROFILES_HASH_KEY, { [profile.profileId]: JSON.stringify(profile) });
  }

  async getTopProfiles(limit = 20): Promise<PlayerProfile[]> {
    const all = await this.redis.hgetall<Record<string, unknown>>(PROFILES_HASH_KEY);
    if (!all) return [];
    const list: PlayerProfile[] = [];
    for (const val of Object.values(all)) {
      const parsed = parseJsonValue<PlayerProfile>(val);
      if (parsed && parsed.profileId) list.push(parsed);
    }
    return sortProfiles(list, limit);
  }

  async close(): Promise<void> {
    // Stateless HTTP REST client — nothing to close
  }
}

// =========================================================================
// 2. STANDARD REDIS TCP ADAPTER (IOREDIS — FALLBACK WHEN ONLY REDIS_URL SET)
// =========================================================================

class IoRedisAdapter implements PersistenceAdapter {
  readonly mode = 'redis' as const;
  readonly isDistributed = true;
  private redis: IoRedis;

  constructor(url: string) {
    this.redis = new IoRedis(url, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: false,
      tls: url.startsWith('rediss://') ? {} : undefined,
    });
    this.redis.on('error', (err) => {
      console.warn('[DB] ioredis connection warning:', err.message);
    });
  }

  async init(): Promise<void> {
    await this.redis.ping();
    console.log('[DB] Connected to Redis TCP persistence (distributed serverless mode).');
  }

  async getRoom(roomCode: string): Promise<PersistedRoomRecord | null> {
    const raw = await this.redis.get(roomKey(roomCode));
    return parseJsonValue<PersistedRoomRecord>(raw);
  }

  async loadAllRooms(): Promise<PersistedRoomRecord[]> {
    const codes = await this.redis.smembers(ROOM_INDEX_KEY);
    if (!codes.length) return [];
    const values = await this.redis.mget(...codes.map((c) => roomKey(c)));
    const records: PersistedRoomRecord[] = [];
    const expiredCodes: string[] = [];

    for (let i = 0; i < codes.length; i += 1) {
      const rec = parseJsonValue<PersistedRoomRecord>(values[i]);
      if (rec && rec.roomCode) {
        records.push(rec);
      } else {
        expiredCodes.push(codes[i]);
      }
    }
    if (expiredCodes.length > 0) {
      await this.redis.srem(ROOM_INDEX_KEY, ...expiredCodes);
    }
    return records;
  }

  async saveRoom(record: PersistedRoomRecord): Promise<void> {
    const code = record.roomCode.toUpperCase();
    await Promise.all([
      this.redis.set(roomKey(code), JSON.stringify(record), 'EX', ROOM_TTL_SECONDS),
      this.redis.sadd(ROOM_INDEX_KEY, code),
    ]);
  }

  async deleteRoom(roomCode: string): Promise<void> {
    const code = roomCode.toUpperCase();
    await Promise.all([
      this.redis.del(roomKey(code), voiceKey(code), lockKey(code)),
      this.redis.srem(ROOM_INDEX_KEY, code),
    ]);
  }

  async acquireRoomLock(roomCode: string, ttlMs = 5000): Promise<string | null> {
    const token = crypto.randomBytes(12).toString('hex');
    const res = await this.redis.set(lockKey(roomCode), token, 'PX', ttlMs, 'NX');
    return res === 'OK' ? token : null;
  }

  async releaseRoomLock(roomCode: string, token: string): Promise<void> {
    try {
      await this.redis.eval(RELEASE_LOCK_LUA, 1, lockKey(roomCode), token);
    } catch {
      // Already expired
    }
  }

  async getVoicePeers(roomCode: string): Promise<VoicePeer[]> {
    const all = await this.redis.hgetall(voiceKey(roomCode));
    const peers: VoicePeer[] = [];
    for (const val of Object.values(all)) {
      const parsed = parseJsonValue<VoicePeer>(val);
      if (parsed && parsed.socketId) peers.push(parsed);
    }
    return peers;
  }

  async upsertVoicePeer(roomCode: string, peer: VoicePeer): Promise<VoicePeer[]> {
    const key = voiceKey(roomCode);
    await this.redis.hset(key, peer.participantId, JSON.stringify(peer));
    await this.redis.expire(key, VOICE_TTL_SECONDS);
    return this.getVoicePeers(roomCode);
  }

  async removeVoicePeer(
    roomCode: string,
    participantOrSocketId: string
  ): Promise<{ removed: VoicePeer | null; peers: VoicePeer[] }> {
    const key = voiceKey(roomCode);
    const current = await this.getVoicePeers(roomCode);
    const match = current.find(
      (p) => p.participantId === participantOrSocketId || p.socketId === participantOrSocketId
    );
    if (!match) return { removed: null, peers: current };
    await this.redis.hdel(key, match.participantId);
    const remaining = current.filter((p) => p.participantId !== match.participantId);
    if (remaining.length === 0) await this.redis.del(key);
    return { removed: match, peers: remaining };
  }

  async updateVoicePeerState(
    roomCode: string,
    socketId: string,
    patch: { muted?: boolean; speaking?: boolean }
  ): Promise<VoicePeer[] | null> {
    const current = await this.getVoicePeers(roomCode);
    const match = current.find((p) => p.socketId === socketId);
    if (!match) return null;
    if (typeof patch.muted === 'boolean') match.muted = patch.muted;
    if (typeof patch.speaking === 'boolean') match.speaking = patch.speaking;
    return this.upsertVoicePeer(roomCode, match);
  }

  async isVoiceSocketInRoom(roomCode: string, socketId: string): Promise<boolean> {
    const peers = await this.getVoicePeers(roomCode);
    return peers.some((p) => p.socketId === socketId);
  }

  async getProfile(profileId: string): Promise<PlayerProfile | null> {
    const raw = await this.redis.hget(PROFILES_HASH_KEY, profileId);
    return parseJsonValue<PlayerProfile>(raw);
  }

  async saveProfile(profile: PlayerProfile): Promise<void> {
    await this.redis.hset(PROFILES_HASH_KEY, profile.profileId, JSON.stringify(profile));
  }

  async getTopProfiles(limit = 20): Promise<PlayerProfile[]> {
    const all = await this.redis.hgetall(PROFILES_HASH_KEY);
    const list: PlayerProfile[] = [];
    for (const val of Object.values(all)) {
      const parsed = parseJsonValue<PlayerProfile>(val);
      if (parsed && parsed.profileId) list.push(parsed);
    }
    return sortProfiles(list, limit);
  }

  async close(): Promise<void> {
    await this.redis.quit();
  }
}

// =========================================================================
// 3. LOCAL / IN-MEMORY HELPERS (SHARED BY LOCAL-JSON & MONGODB ADAPTERS)
// =========================================================================

class LocalVoiceAndLockMixin {
  protected locks = new Map<string, { token: string; expiresAt: number }>();
  protected voiceRooms = new Map<string, Map<string, VoicePeer>>();

  async acquireRoomLock(roomCode: string, ttlMs = 5000): Promise<string | null> {
    const code = roomCode.toUpperCase();
    const now = Date.now();
    const existing = this.locks.get(code);
    if (existing && existing.expiresAt > now) return null;
    const token = crypto.randomBytes(8).toString('hex');
    this.locks.set(code, { token, expiresAt: now + ttlMs });
    return token;
  }

  async releaseRoomLock(roomCode: string, token: string): Promise<void> {
    const code = roomCode.toUpperCase();
    const existing = this.locks.get(code);
    if (existing && existing.token === token) {
      this.locks.delete(code);
    }
  }

  async getVoicePeers(roomCode: string): Promise<VoicePeer[]> {
    const peers = this.voiceRooms.get(roomCode.toUpperCase());
    return peers ? Array.from(peers.values()).map((p) => ({ ...p })) : [];
  }

  async upsertVoicePeer(roomCode: string, peer: VoicePeer): Promise<VoicePeer[]> {
    const code = roomCode.toUpperCase();
    let peers = this.voiceRooms.get(code);
    if (!peers) {
      peers = new Map<string, VoicePeer>();
      this.voiceRooms.set(code, peers);
    }
    peers.set(peer.participantId, { ...peer });
    return Array.from(peers.values()).map((p) => ({ ...p }));
  }

  async removeVoicePeer(
    roomCode: string,
    participantOrSocketId: string
  ): Promise<{ removed: VoicePeer | null; peers: VoicePeer[] }> {
    const code = roomCode.toUpperCase();
    const peers = this.voiceRooms.get(code);
    if (!peers) return { removed: null, peers: [] };
    let removed: VoicePeer | null = null;
    for (const [key, p] of peers.entries()) {
      if (key === participantOrSocketId || p.socketId === participantOrSocketId) {
        removed = { ...p };
        peers.delete(key);
        break;
      }
    }
    if (peers.size === 0) this.voiceRooms.delete(code);
    return { removed, peers: Array.from(peers.values()).map((p) => ({ ...p })) };
  }

  async updateVoicePeerState(
    roomCode: string,
    socketId: string,
    patch: { muted?: boolean; speaking?: boolean }
  ): Promise<VoicePeer[] | null> {
    const code = roomCode.toUpperCase();
    const peers = this.voiceRooms.get(code);
    if (!peers) return null;
    let found: VoicePeer | null = null;
    for (const p of peers.values()) {
      if (p.socketId === socketId) {
        found = p;
        break;
      }
    }
    if (!found) return null;
    if (typeof patch.muted === 'boolean') found.muted = patch.muted;
    if (typeof patch.speaking === 'boolean') found.speaking = patch.speaking;
    return Array.from(peers.values()).map((p) => ({ ...p }));
  }

  async isVoiceSocketInRoom(roomCode: string, socketId: string): Promise<boolean> {
    const peers = this.voiceRooms.get(roomCode.toUpperCase());
    if (!peers) return false;
    for (const p of peers.values()) {
      if (p.socketId === socketId) return true;
    }
    return false;
  }
}

class LocalJsonAdapter extends LocalVoiceAndLockMixin implements PersistenceAdapter {
  readonly mode: 'local-json' | 'memory';
  readonly isDistributed = false;
  private roomsCache = new Map<string, PersistedRoomRecord>();
  private profilesCache = new Map<string, PlayerProfile>();
  private flushTimer: NodeJS.Timeout | null = null;
  private writing = false;
  private readonly diskEnabled: boolean;

  constructor(diskEnabled: boolean) {
    super();
    this.diskEnabled = diskEnabled;
    this.mode = diskEnabled ? 'local-json' : 'memory';
  }

  async init(): Promise<void> {
    if (!this.diskEnabled) {
      console.log('[DB] Read-only serverless environment without Redis — running in-memory fallback.');
      return;
    }
    try {
      await fs.mkdir(LOCAL_STORE_DIR, { recursive: true });
      const raw = await fs.readFile(LOCAL_ROOMS_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, PersistedRoomRecord>;
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      for (const [code, rec] of Object.entries(parsed)) {
        if (rec && rec.updatedAt > cutoff) {
          this.roomsCache.set(code, rec);
        }
      }
      console.log(`[DB] Local JSON fallback ready (${this.roomsCache.size} active room(s) restored).`);
    } catch {
      console.log('[DB] Local JSON fallback initialized (fresh store).');
    }

    try {
      const rawProf = await fs.readFile(LOCAL_PROFILES_FILE, 'utf-8');
      const parsedProf = JSON.parse(rawProf) as Record<string, PlayerProfile>;
      for (const [pid, prof] of Object.entries(parsedProf)) {
        if (prof && prof.profileId) this.profilesCache.set(pid, prof);
      }
    } catch {
      // Fresh profile store
    }
  }

  async getRoom(roomCode: string): Promise<PersistedRoomRecord | null> {
    const found = this.roomsCache.get(roomCode.toUpperCase());
    return found ? structuredClone(found) : null;
  }

  async loadAllRooms(): Promise<PersistedRoomRecord[]> {
    return Array.from(this.roomsCache.values()).map((r) => structuredClone(r));
  }

  async saveRoom(record: PersistedRoomRecord): Promise<void> {
    this.roomsCache.set(record.roomCode.toUpperCase(), structuredClone(record));
    this.scheduleFlush();
  }

  async deleteRoom(roomCode: string): Promise<void> {
    const code = roomCode.toUpperCase();
    this.roomsCache.delete(code);
    this.voiceRooms.delete(code);
    this.scheduleFlush();
  }

  async getProfile(profileId: string): Promise<PlayerProfile | null> {
    const found = this.profilesCache.get(profileId);
    return found ? structuredClone(found) : null;
  }

  async saveProfile(profile: PlayerProfile): Promise<void> {
    this.profilesCache.set(profile.profileId, structuredClone(profile));
    this.scheduleFlush();
  }

  async getTopProfiles(limit = 20): Promise<PlayerProfile[]> {
    return sortProfiles(
      Array.from(this.profilesCache.values()).map((p) => structuredClone(p)),
      limit
    );
  }

  private scheduleFlush(): void {
    if (!this.diskEnabled || this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flushToDisk();
    }, 600);
  }

  private async flushToDisk(): Promise<void> {
    if (!this.diskEnabled || this.writing) return;
    this.writing = true;
    try {
      await fs.mkdir(LOCAL_STORE_DIR, { recursive: true });
      await fs.writeFile(
        LOCAL_ROOMS_FILE,
        JSON.stringify(Object.fromEntries(this.roomsCache.entries()), null, 2),
        'utf-8'
      );
      await fs.writeFile(
        LOCAL_PROFILES_FILE,
        JSON.stringify(Object.fromEntries(this.profilesCache.entries()), null, 2),
        'utf-8'
      );
    } catch (err) {
      console.warn('[DB] Local JSON flush warning:', err);
    } finally {
      this.writing = false;
    }
  }

  async close(): Promise<void> {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    await this.flushToDisk();
  }
}

class MongoAdapter extends LocalVoiceAndLockMixin implements PersistenceAdapter {
  readonly mode = 'mongodb' as const;
  readonly isDistributed = true;
  private client: MongoClient;
  private roomsCollection: Collection<PersistedRoomRecord> | null = null;
  private profilesCollection: Collection<PlayerProfile> | null = null;

  constructor(private readonly uri: string) {
    super();
    this.client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 4500,
    });
  }

  async init(): Promise<void> {
    await this.client.connect();
    const db = this.client.db('metropolis_tycoon');
    this.roomsCollection = db.collection<PersistedRoomRecord>('rooms');
    this.profilesCollection = db.collection<PlayerProfile>('profiles');
    await this.roomsCollection.createIndex({ roomCode: 1 }, { unique: true });
    await this.roomsCollection.createIndex({ updatedAt: 1 });
    await this.profilesCollection.createIndex({ profileId: 1 }, { unique: true });
    await this.profilesCollection.createIndex({ wins: -1, highestNetWorth: -1 });
    console.log('[DB] Connected to MongoDB persistence (metropolis_tycoon.rooms + profiles).');
  }

  async getRoom(roomCode: string): Promise<PersistedRoomRecord | null> {
    if (!this.roomsCollection) return null;
    return this.roomsCollection.findOne({ roomCode: roomCode.toUpperCase() });
  }

  async loadAllRooms(): Promise<PersistedRoomRecord[]> {
    if (!this.roomsCollection) return [];
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    return this.roomsCollection.find({ updatedAt: { $gt: cutoff } }).toArray();
  }

  async saveRoom(record: PersistedRoomRecord): Promise<void> {
    if (!this.roomsCollection) return;
    await this.roomsCollection.updateOne(
      { roomCode: record.roomCode },
      { $set: record },
      { upsert: true }
    );
  }

  async deleteRoom(roomCode: string): Promise<void> {
    const code = roomCode.toUpperCase();
    this.voiceRooms.delete(code);
    if (!this.roomsCollection) return;
    await this.roomsCollection.deleteOne({ roomCode: code });
  }

  async getProfile(profileId: string): Promise<PlayerProfile | null> {
    if (!this.profilesCollection) return null;
    return this.profilesCollection.findOne({ profileId });
  }

  async saveProfile(profile: PlayerProfile): Promise<void> {
    if (!this.profilesCollection) return;
    await this.profilesCollection.updateOne(
      { profileId: profile.profileId },
      { $set: profile },
      { upsert: true }
    );
  }

  async getTopProfiles(limit = 20): Promise<PlayerProfile[]> {
    if (!this.profilesCollection) return [];
    return this.profilesCollection
      .find({})
      .sort({ wins: -1, highestNetWorth: -1 })
      .limit(limit)
      .toArray();
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}

export async function createPersistenceAdapter(): Promise<PersistenceAdapter> {
  // 1. Preferred on Vercel: Upstash Redis REST (zero persistent TCP overhead)
  const upstash = getUpstashRestConfig();
  if (upstash) {
    try {
      const adapter = new UpstashRedisAdapter(upstash.url, upstash.token);
      await adapter.init();
      return adapter;
    } catch (err) {
      console.warn('[DB] Upstash Redis REST unavailable — trying next backend:', err);
    }
  }

  // 2. Standard Redis TCP URL (REDIS_URL / KV_URL)
  const redisTcpUrl = getRedisTcpUrl();
  if (redisTcpUrl) {
    try {
      const adapter = new IoRedisAdapter(redisTcpUrl);
      await adapter.init();
      return adapter;
    } catch (err) {
      console.warn('[DB] Redis TCP unavailable — trying next backend:', err);
    }
  }

  // 3. MongoDB fallback
  const mongoUri = process.env.MONGODB_URI?.trim();
  if (mongoUri) {
    try {
      const mongo = new MongoAdapter(mongoUri);
      await mongo.init();
      return mongo;
    } catch (err) {
      console.warn('[DB] MongoDB unavailable — falling back to local store:', err);
    }
  }

  // 4. Local dev JSON file (never write to read-only filesystem on Vercel!)
  const isVercel = Boolean(process.env.VERCEL);
  const local = new LocalJsonAdapter(!isVercel);
  await local.init();
  return local;
}
