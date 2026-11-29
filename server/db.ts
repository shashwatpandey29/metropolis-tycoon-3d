import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoClient, type Collection } from 'mongodb';
import type { PersistedRoomRecord, PlayerProfile } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_STORE_DIR = path.join(__dirname, 'data');
const LOCAL_ROOMS_FILE = path.join(LOCAL_STORE_DIR, 'rooms.json');
const LOCAL_PROFILES_FILE = path.join(LOCAL_STORE_DIR, 'profiles.json');

export interface PersistenceAdapter {
  readonly mode: 'mongodb' | 'local-json';
  init(): Promise<void>;
  loadAllRooms(): Promise<PersistedRoomRecord[]>;
  saveRoom(record: PersistedRoomRecord): Promise<void>;
  deleteRoom(roomCode: string): Promise<void>;
  getProfile(profileId: string): Promise<PlayerProfile | null>;
  saveProfile(profile: PlayerProfile): Promise<void>;
  getTopProfiles(limit?: number): Promise<PlayerProfile[]>;
  close(): Promise<void>;
}

class LocalJsonAdapter implements PersistenceAdapter {
  readonly mode = 'local-json' as const;
  private roomsCache = new Map<string, PersistedRoomRecord>();
  private profilesCache = new Map<string, PlayerProfile>();
  private flushTimer: NodeJS.Timeout | null = null;
  private writing = false;

  async init(): Promise<void> {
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
      console.log('[DB] Local JSON fallback initialized (fresh in-memory store).');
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

  async loadAllRooms(): Promise<PersistedRoomRecord[]> {
    return Array.from(this.roomsCache.values());
  }

  async saveRoom(record: PersistedRoomRecord): Promise<void> {
    this.roomsCache.set(record.roomCode, structuredClone(record));
    this.scheduleFlush();
  }

  async deleteRoom(roomCode: string): Promise<void> {
    this.roomsCache.delete(roomCode);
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
    return Array.from(this.profilesCache.values())
      .sort((a, b) => b.wins - a.wins || b.highestNetWorth - a.highestNetWorth)
      .slice(0, limit)
      .map((p) => structuredClone(p));
  }

  private scheduleFlush(): void {
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flushToDisk();
    }, 600);
  }

  private async flushToDisk(): Promise<void> {
    if (this.writing) return;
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

class MongoAdapter implements PersistenceAdapter {
  readonly mode = 'mongodb' as const;
  private client: MongoClient;
  private roomsCollection: Collection<PersistedRoomRecord> | null = null;
  private profilesCollection: Collection<PlayerProfile> | null = null;

  constructor(private readonly uri: string) {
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
    if (!this.roomsCollection) return;
    await this.roomsCollection.deleteOne({ roomCode });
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
  const uri = process.env.MONGODB_URI?.trim();
  if (uri) {
    try {
      const mongo = new MongoAdapter(uri);
      await mongo.init();
      return mongo;
    } catch (err) {
      console.warn('[DB] MongoDB unavailable — gracefully falling back to local JSON store:', err);
    }
  } else {
    console.log('[DB] MONGODB_URI not set — using local JSON/in-memory persistence fallback.');
  }

  const local = new LocalJsonAdapter();
  await local.init();
  return local;
}
