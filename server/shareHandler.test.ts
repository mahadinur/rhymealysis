// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { MAX_LYRICS_LENGTH, SHARE_ID_PATTERN, shareIdFromPath } from '../src/lib/shares';
import { handleShareRequest } from './shareHandler';
import { memoryStore, storeFromEnvironment, type ShareStore } from './store';

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('https://rhyme.test/api/share', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const get = (id: string) => new Request(`https://rhyme.test/api/share?id=${id}`);

const song = { title: 'Night Drive', lyrics: 'the night\nthe light', language: 'en_US' };

async function share(store: ShareStore, body: unknown = song) {
  const response = await handleShareRequest(post(body), store);
  return { status: response.status, body: (await response.json()) as Record<string, string> };
}

describe('share API', () => {
  it('saves a song and reads it back by its ID', async () => {
    const store = memoryStore();
    const created = await share(store);
    expect(created.status).toBe(201);
    expect(created.body.id).toMatch(SHARE_ID_PATTERN);

    const response = await handleShareRequest(get(created.body.id!), store);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(song);
    expect(response.headers.get('Cache-Control')).toContain('s-maxage');
  });

  it('gives every share its own ID', async () => {
    const store = memoryStore();
    const ids = new Set<string>();
    for (let i = 0; i < 50; i++) ids.add((await share(store)).body.id!);
    expect(ids.size).toBe(50);
  });

  it('tidies the title and treats a blank one as none', async () => {
    const store = memoryStore();
    const { body } = await share(store, { ...song, title: '   ' });
    const read = await (await handleShareRequest(get(body.id!), store)).json();
    expect(read.title).toBeNull();
  });

  it('rejects bad input', async () => {
    const store = memoryStore();
    expect((await share(store, 'not json')).status).toBe(400);
    expect((await share(store, { ...song, lyrics: '  ' })).status).toBe(400);
    expect((await share(store, { ...song, language: 'xx' })).status).toBe(400);
    expect((await share(store, { ...song, title: 'x'.repeat(101) })).status).toBe(400);
    expect(
      (await share(store, { ...song, lyrics: 'a'.repeat(MAX_LYRICS_LENGTH + 1) })).status,
    ).toBe(400);
    const huge = await handleShareRequest(post(song, { 'Content-Length': '99999999' }), store);
    expect(huge.status).toBe(413);
  });

  it('answers 404 for an unknown ID and 400 for a malformed one', async () => {
    const store = memoryStore();
    expect((await handleShareRequest(get('Abcdefghij'), store)).status).toBe(404);
    expect((await handleShareRequest(get('../../etc'), store)).status).toBe(400);
  });

  it('only allows GET and POST', async () => {
    const response = await handleShareRequest(
      new Request('https://rhyme.test/api/share', { method: 'DELETE' }),
      memoryStore(),
    );
    expect(response.status).toBe(405);
  });

  it('slows down people who share too much', async () => {
    const store: ShareStore = { ...memoryStore(), allow: async () => false };
    expect((await share(store)).status).toBe(429);
  });

  it('retries if a new ID is already taken', async () => {
    let attempts = 0;
    const base = memoryStore();
    const store: ShareStore = {
      ...base,
      create: async (id, v) => ++attempts > 2 && base.create(id, v),
    };
    expect((await share(store)).status).toBe(201);
    expect(attempts).toBe(3);
  });

  it('explains when sharing isn’t set up', async () => {
    const response = await handleShareRequest(post(song), null);
    expect(response.status).toBe(503);
    expect((await response.json()).error).toMatch(/Upstash/);
  });
});

describe('storeFromEnvironment', () => {
  it('uses memory locally, but refuses to on Vercel without a database', () => {
    expect(storeFromEnvironment({})).not.toBeNull();
    expect(storeFromEnvironment({ VERCEL_ENV: 'production' })).toBeNull();
    expect(
      storeFromEnvironment({
        VERCEL_ENV: 'production',
        KV_REST_API_URL: 'https://example.upstash.io',
        KV_REST_API_TOKEN: 'token',
      }),
    ).not.toBeNull();
  });
});

describe('shareIdFromPath', () => {
  it('reads share links and ignores anything else', () => {
    expect(shareIdFromPath('/s/k3Jd9xQ2aB')).toBe('k3Jd9xQ2aB');
    expect(shareIdFromPath('/s/k3Jd9xQ2aB/')).toBe('k3Jd9xQ2aB');
    expect(shareIdFromPath('/')).toBeNull();
    expect(shareIdFromPath('/s/short')).toBeNull();
    expect(shareIdFromPath('/s/k3Jd9xQ2a!')).toBeNull();
  });
});
