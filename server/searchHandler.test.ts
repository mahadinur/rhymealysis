// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { handleSearchRequest } from './searchHandler';
import { handleShareRequest } from './shareHandler';
import { memoryStore, type ShareStore } from './store';

async function share(store: ShareStore, title: string | null, lyrics: string, language = 'en_US') {
  const response = await handleShareRequest(
    new Request('https://rhyme.test/api/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, lyrics, language }),
    }),
    store,
  );
  return ((await response.json()) as { id: string }).id;
}

async function search(store: ShareStore | null, q: string) {
  const response = await handleSearchRequest(
    new Request(`https://rhyme.test/api/search?q=${encodeURIComponent(q)}`),
    store,
  );
  return { status: response.status, response, body: (await response.json()) as never };
}

const titles = (body: { results: { title: string }[] }) => body.results.map((r) => r.title);

describe('search API', () => {
  it('finds shared songs by the start of their title words', async () => {
    const store = memoryStore();
    const id = await share(store, 'Night Train', 'I took the night train');
    await share(store, 'Morning Light', 'the sun came up');
    await share(store, null, 'Nightcall on the radio\nsecond line'); // named after its first line

    const { status, response, body } = await search(store, 'nigh');
    expect(status).toBe(200);
    expect(titles(body)).toEqual(expect.arrayContaining(['Night Train', 'Nightcall on the radio']));
    expect(titles(body)).toHaveLength(2);
    expect(response.headers.get('cache-control')).toContain('s-maxage');

    // Every word must match the start of some word in the title.
    expect(titles((await search(store, 'train nig')).body)).toEqual(['Night Train']);
    expect((await search(store, 'night train')).body).toEqual({
      results: [{ id, title: 'Night Train', language: 'en_US' }],
    });
    expect(titles((await search(store, 'rain')).body)).toEqual([]);
  });

  it('ignores accents and Arabic vowel marks', async () => {
    const store = memoryStore();
    await share(store, 'Café de Flore', 'Je pense à toi', 'fr_FR');
    await share(store, 'قلبي', 'يا قلبي', 'ar');
    expect(titles((await search(store, 'cafe')).body)).toEqual(['Café de Flore']);
    expect(titles((await search(store, 'قَلْب')).body)).toEqual(['قلبي']);
  });

  it('answers an empty query with nothing, and other methods with 405', async () => {
    expect((await search(memoryStore(), '  ')).body).toEqual({ results: [] });
    const post = await handleSearchRequest(
      new Request('https://rhyme.test/api/search?q=x', { method: 'POST' }),
      memoryStore(),
    );
    expect(post.status).toBe(405);
    expect((await search(null, 'night')).status).toBe(503);
  });
});
