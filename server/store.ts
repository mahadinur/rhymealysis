/**
 * Where shared songs are kept: Upstash Redis in production (connected through
 * the Vercel Marketplace), or memory when running locally without it.
 */
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

export interface ShareStore {
  /** Saves a value only if the key is new; returns false if it was taken. */
  create(id: string, value: string): Promise<boolean>;
  get(id: string): Promise<string | null>;
  /** Whether this client may share again now (false = slow down). */
  allow(client: string): Promise<boolean>;
}

const key = (id: string) => `share:${id}`;

/** For local development and tests: forgets everything when the server stops. */
export function memoryStore(): ShareStore {
  const values = new Map<string, string>();
  return {
    async create(id, value) {
      if (values.has(key(id))) return false;
      values.set(key(id), value);
      return true;
    },
    async get(id) {
      return values.get(key(id)) ?? null;
    },
    async allow() {
      return true;
    },
  };
}

export function redisStore(redis: Redis): ShareStore {
  // At most 20 new shares per person per 10 minutes, to keep out spam.
  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(20, '10 m'),
    prefix: 'ratelimit:share',
  });
  return {
    async create(id, value) {
      return (await redis.set(key(id), value, { nx: true })) === 'OK';
    },
    async get(id) {
      // The client parses JSON on its own; ask for the raw string back.
      const value = await redis.get<string | object>(key(id));
      if (value === null) return null;
      return typeof value === 'string' ? value : JSON.stringify(value);
    },
    async allow(client) {
      return (await limiter.limit(client)).success;
    },
  };
}

/**
 * The Upstash connection from the environment. The Vercel Marketplace
 * integration sets KV_REST_API_URL / KV_REST_API_TOKEN; connecting a database
 * from the Upstash console by hand gives UPSTASH_REDIS_REST_URL / _TOKEN.
 */
export function redisFromEnvironment(env = process.env): Redis | null {
  const url = env.KV_REST_API_URL ?? env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? new Redis({ url, token }) : null;
}

let devStore: ShareStore | null = null;

/**
 * Redis if it's configured; otherwise memory, but only outside production, so a
 * deployment that's missing its database says so instead of silently losing shares.
 */
export function storeFromEnvironment(env = process.env): ShareStore | null {
  const redis = redisFromEnvironment(env);
  if (redis) return redisStore(redis);
  if (env.VERCEL_ENV === 'production' || env.VERCEL_ENV === 'preview') return null;
  devStore ??= memoryStore();
  return devStore;
}
