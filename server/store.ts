/**
 * Where shared songs are kept: Upstash Redis in production (connected through
 * the Vercel Marketplace), or memory when running locally without it.
 */
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { searchWords, type SearchResult } from '../src/lib/search.js';
import { embedTitle as titleOf } from './sharePage.js';

/** What the search index keeps about each shared song. */
export interface IndexedSong {
  title: string;
  language: string;
  createdAt: string;
}

export interface ShareStore {
  /** Saves a value only if the key is new; returns false if it was taken. */
  create(id: string, value: string): Promise<boolean>;
  get(id: string): Promise<string | null>;
  /** Whether this client may share again now (false = slow down). */
  allow(client: string): Promise<boolean>;
  /** Adds a shared song to the title search. */
  index(id: string, song: IndexedSong): Promise<void>;
  /**
   * Songs with a title word starting with each of `words` (from `searchWords`),
   * at most `limit`, in no particular order.
   */
  search(words: readonly string[], limit: number): Promise<(SearchResult & IndexedSong)[]>;
}

const key = (id: string) => `share:${id}`;

/** For local development and tests: forgets everything when the server stops. */
export function memoryStore(): ShareStore {
  const values = new Map<string, string>();
  const indexed = new Map<string, IndexedSong>();
  return {
    async index(id, song) {
      indexed.set(id, song);
    },
    async search(words, limit) {
      const matches: (SearchResult & IndexedSong)[] = [];
      for (const [id, song] of indexed) {
        const titleWords = searchWords(song.title);
        if (words.every((w) => titleWords.some((t) => t.startsWith(w))))
          matches.push({ id, ...song });
        if (matches.length === limit) break;
      }
      return matches;
    },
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

/**
 * The title search in Redis. Every word of every title is a member
 * "<word> <id>" of one sorted set, so the songs with a word starting with
 * "nig" are one alphabetical range ("[nig" to "[nig\uffff"). Titles and
 * languages, for showing results, live in a hash by ID.
 */
const SEARCH_WORDS = 'search:words';
const SEARCH_SONGS = 'search:songs';
/** Set once songs shared before search existed have been added to it. */
const SEARCH_BACKFILLED = 'search:backfilled:v1';
/** How many songs one word's range may contribute (more is plenty for a prefix this vague). */
const MAX_PER_WORD = 500;

function indexEntries(id: string, song: IndexedSong) {
  return searchWords(song.title).map((word) => ({ score: 0, member: `${word} ${id}` }));
}

/** A stored value, whether the client gave it back as text or already parsed it. */
function parsed<T>(value: unknown): T | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

export function redisStore(redis: Redis): ShareStore {
  let backfilled = false;

  const index = async (id: string, song: IndexedSong) => {
    const members = indexEntries(id, song);
    const pipeline = redis.pipeline();
    pipeline.hset(SEARCH_SONGS, { [id]: JSON.stringify(song) });
    if (members.length) {
      const [first, ...rest] = members;
      pipeline.zadd(SEARCH_WORDS, first!, ...rest);
    }
    await pipeline.exec();
  };

  /** Adds every song shared before search existed, once. */
  const backfill = async () => {
    if (backfilled) return;
    if (await redis.exists(SEARCH_BACKFILLED)) {
      backfilled = true;
      return;
    }
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(cursor, { match: 'share:*', count: 200 });
      cursor = String(next);
      for (const k of keys) {
        const song = parsed<{
          title: string | null;
          lyrics: string;
          language: string;
          createdAt?: string;
        }>(await redis.get(k));
        if (!song) continue;
        await index(k.slice('share:'.length), {
          title: titleOf(song),
          language: song.language,
          createdAt: song.createdAt ?? '',
        });
      }
    } while (cursor !== '0');
    await redis.set(SEARCH_BACKFILLED, new Date().toISOString());
    backfilled = true;
  };

  // At most 20 new shares per person per 10 minutes, to keep out spam.
  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(20, '10 m'),
    prefix: 'ratelimit:share',
  });
  return {
    index,
    async search(words, limit) {
      await backfill();
      // Songs matching every word: intersect each word's range.
      let ids: string[] | undefined;
      for (const word of words) {
        const members = await redis.zrange<string[]>(SEARCH_WORDS, `[${word}`, `[${word}\uffff`, {
          byLex: true,
          offset: 0,
          count: MAX_PER_WORD,
        });
        const found = new Set(members.map((m) => String(m).slice(String(m).lastIndexOf(' ') + 1)));
        ids = ids === undefined ? [...found] : ids.filter((id) => found.has(id));
        if (ids.length === 0) return [];
      }
      const chosen = (ids ?? []).slice(0, limit);
      if (!chosen.length) return [];
      const songs = await redis.hmget<Record<string, unknown>>(SEARCH_SONGS, ...chosen);
      return chosen.flatMap((id) => {
        const song = parsed<IndexedSong>(songs?.[id]);
        return song ? [{ id, ...song }] : [];
      });
    },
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
