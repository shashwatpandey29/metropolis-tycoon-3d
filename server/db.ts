import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoClient, type Collection } from 'mongodb';
import type { PersistedRoomRecord } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_STORE_DIR = path.join(__dirname, 'data');
const LOCAL_STORE_FILE = path.join(LOCAL_STORE_DIR, 'rooms.json');

export interface PersistenceAdapter {
  readonly mode: 'mongodb' | 'local-json';
  init(): Promise<void>;
  loadAllRooms(): Promise<PersistedRoomRecord[]>;
  saveRoom(record: PersistedRoomRecord): Promise<void>;
  deleteRoom(roomCode: string): Promise<void>;
  close(): Promise<void>;
}

class LocalJsonAdapter implements PersistenceAdapter {
  readonly mode = 'local-json' as const;
  private cache = new Map<string, PersistedRoomRecord>();
  private flushTimer: NodeJS.Timeout | null = null;
  private writing = false;

  async init(): Promise<void> {
    try {
      await fs.mkdir(LOCAL_STORE_DIR, { recursive: true });
      const raw = await fs.readFile(LOCAL_STORE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, PersistedRoomRecord>;
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      for (const [code, rec] of Object.entries(parsed)) {
        if (rec && rec.updatedAt > cutoff) {
          this.cache.set(code, rec);
        }
      }
      console.log(`[DB] Local JSON fallback ready (${this.cache.size} active room(s) restored).`);
    } catch {
      console.log('[DB] Local JSON fallback initialized (fresh in-memory store).');
    }
  }

  async loadAllRooms(): Promise<PersistedRoomRecord[]> {
    return Array.from(this.cache.values());
  }

  async saveRoom(record: PersistedRoomRecord): Promise<void> {
    this.cache.set(record.roomCode, structuredClone(record));
    this.scheduleFlush();
  }

  async deleteRoom(roomCode: string): Promise<void> {
    this.cache.delete(roomCode);
    this.scheduleFlush();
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
      const obj = Object.fromEntries(this.cache.entries());
      await fs.writeFile(LOCAL_STORE_FILE, JSON.stringify(obj, null, 2), 'utf-8');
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
  private collection: Collection<PersistedRoomRecord> | null = null;

  constructor(private readonly uri: string) {
    this.client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 4500,
    });
  }

  async init(): Promise<void> {
    await this.client.connect();
    const db = this.client.db('metropolis_tycoon');
    this.collection = db.collection<PersistedRoomRecord>('rooms');
    await this.collection.createIndex({ roomCode: 1 }, { unique: true });
    await this.collection.createIndex({ updatedAt: 1 });
    console.log('[DB] Connected to MongoDB persistence (metropolis_tycoon.rooms).');
  }

  async loadAllRooms(): Promise<PersistedRoomRecord[]> {
    if (!this.collection) return [];
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    return this.collection.find({ updatedAt: { $gt: cutoff } }).toArray();
  }

  async saveRoom(record: PersistedRoomRecord): Promise<void> {
    if (!this.collection) return;
    await this.collection.updateOne(
      { roomCode: record.roomCode },
      { $set: record },
      { upsert: true }
    );
  }

  async deleteRoom(roomCode: string): Promise<void> {
    if (!this.collection) return;
    await this.collection.deleteOne({ roomCode });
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
      console.warn(
        '[DB] Could not connect to MONGODB_URI; falling back gracefully to local JSON/in-memory store.',
        err instanceof Error ? err.message : err
      );
    }
  } else {
    console.log('[DB] MONGODB_URI not set — using local JSON/in-memory persistence fallback.');
  }

  const local = new LocalJsonAdapter();
  await local.init();
  return local;
}
