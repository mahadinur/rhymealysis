// @vitest-environment node
import type { Redis } from '@upstash/redis';
import { describe, expect, it } from 'vitest';
import { redisStore } from './store';

/**
 * Just enough of Redis for the search code: strings, one hash, one sorted set
 * searched by alphabetical range (ZRANGE … BYLEX), SCAN and pipelines.
 * Like @upstash/redis, values that are JSON come back parsed.
 */
function fakeRedis() {
  const strings = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const zsets = new Map<string, Set<string>>();
  const auto = (value: string | undefined) => {
    if (value === undefined) return null;
    try {
      return JSON.parse(value) as unknown;
    } catch {
      return value;
    }
  };
  const inRange = (member: string, min: string, max: string) =>
    member >= min.slice(1) && member <= max.slice(1);
  const redis = {
    commands: 0,
    async get(key: string) {
      redis.commands++;
      return auto(strings.get(key));
    },
    async set(key: string, value: string) {
      redis.commands++;
      strings.set(key, value);
      return 'OK';
    },
    async exists(key: string) {
      redis.commands++;
      return strings.has(key) ? 1 : 0;
    },
    async scan(_cursor: string, { match }: { match: string }) {
      redis.commands++;
      const prefix = match.replace('*', '');
      return ['0', [...strings.keys()].filter((k) => k.startsWith(prefix))];
    },
    async hmget(key: string, ...fields: string[]) {
      redis.commands++;
      const hash = hashes.get(key);
      return Object.fromEntries(fields.map((f) => [f, auto(hash?.get(f))]));
    },
    async zrange(key: string, min: string, max: string, options: { count: number }) {
      redis.commands++;
      return [...(zsets.get(key) ?? [])]
        .sort()
        .filter((m) => inRange(m, min, max))
        .slice(0, options.count);
    },
    pipeline() {
      const ops: (() => void)[] = [];
      const pipe = {
        hset(key: string, values: Record<string, string>) {
          ops.push(() => {
            const hash = hashes.get(key) ?? new Map<string, string>();
            for (const [f, v] of Object.entries(values)) hash.set(f, v);
            hashes.set(key, hash);
          });
          return pipe;
        },
        zadd(key: string, ...members: { member: string }[]) {
          ops.push(() => {
            const zset = zsets.get(key) ?? new Set<string>();
            for (const { member } of members) zset.add(member);
            zsets.set(key, zset);
          });
          return pipe;
        },
        async exec() {
          redis.commands++;
          ops.forEach((op) => op());
          return [];
        },
      };
      return pipe;
    },
    strings,
  };
  return redis;
}

describe('redisStore search', () => {
  const song = (title: string, language = 'en_US') => ({
    title,
    language,
    createdAt: '2026-11-29T00:00:00Z',
  });

  it('indexes titles by word and finds them by prefix, every word matching', async () => {
    const redis = fakeRedis();
    const store = redisStore(redis as unknown as Redis);
    await store.index('aaaaaaaaaa', song('Night Train'));
    await store.index('bbbbbbbbbb', song('Nightfall'));
    await store.index('cccccccccc', song('Morning Light'));
    await store.index('dddddddddd', song('Corazón de melón', 'es_MX'));

    const ids = async (...words: string[]) =>
      (await store.search(words, 20)).map((r) => r.id).sort();
    expect(await ids('night')).toEqual(['aaaaaaaaaa', 'bbbbbbbbbb']);
    expect(await ids('night', 'tr')).toEqual(['aaaaaaaaaa']);
    expect(await ids('light')).toEqual(['cccccccccc']);
    expect(await ids('coraz')).toEqual(['dddddddddd']);
    expect(await ids('rain')).toEqual([]);
    const [found] = await store.search(['morning'], 20);
    expect(found).toEqual({ id: 'cccccccccc', ...song('Morning Light') });
  });

  it('adds songs shared before search existed, once', async () => {
    const redis = fakeRedis();
    redis.strings.set(
      'share:oldsong001',
      JSON.stringify({ title: null, lyrics: 'Old Town Road\nmore', language: 'en_US' }),
    );
    const store = redisStore(redis as unknown as Redis);
    expect((await store.search(['old'], 20)).map((r) => r.title)).toEqual(['Old Town Road']);
    const before = redis.commands;
    await store.search(['old'], 20);
    expect(redis.commands - before).toBe(2); // the range and the titles, no second backfill
  });
});
