import mongoose from 'mongoose';
import { env } from './env.ts';

let mongoConnected = false;
let dbFallbackReason: string | null = null;

export async function connectDB(): Promise<'mongodb' | 'local-store'> {
  if (!env.mongodbUri || !env.mongodbUri.trim()) {
    mongoConnected = false;
    dbFallbackReason = null;
    console.log('[DB] MONGODB_URI not set — running with persistent local document store (.data/sara-store.json)');
    return 'local-store';
  }

  if (isMongoConnected()) {
    return 'mongodb';
  }

  try {
    await mongoose.connect(env.mongodbUri.trim(), {
      serverSelectionTimeoutMS: 3000,
      connectTimeoutMS: 3000,
    });
    mongoConnected = true;
    dbFallbackReason = null;
    console.log('[DB] Connected to MongoDB via Mongoose');
    return 'mongodb';
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    mongoConnected = false;
    dbFallbackReason = msg.includes('whitelist')
      ? 'MongoDB Atlas IP whitelist restriction; using persistent local store.'
      : 'MongoDB unavailable; using persistent local store.';
    console.warn(`[DB] MongoDB connection unavailable (${msg}) — falling back to persistent local document store (.data/sara-store.json)`);
    await mongoose.disconnect().catch(() => {});
    return 'local-store';
  }
}

export function isMongoConnected(): boolean {
  return mongoConnected && mongoose.connection.readyState === 1;
}

export function getDbFallbackReason(): string | null {
  return isMongoConnected() ? null : dbFallbackReason;
}
