/**
 * The search API: GET /api/search?q=<words> → 200 { results: [{ id, title, language }] }.
 * Finds shared songs whose title has a word starting with each word of the query.
 */
import { MAX_QUERY_LENGTH, MAX_RESULTS, rankResults, searchWords } from '../src/lib/search.js';
import type { ShareStore } from './store.js';

/** More candidates than are shown, so ranking has something to choose from. */
const CANDIDATES = MAX_RESULTS * 3;

const json = (body: unknown, status: number, cache = 'no-store') =>
  Response.json(body, { status, headers: { 'Cache-Control': cache } });

export async function handleSearchRequest(
  request: Request,
  store: ShareStore | null,
): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
  if (!store) return json({ error: 'Search isn’t set up on this deployment.' }, 503);

  const query = (new URL(request.url).searchParams.get('q') ?? '').slice(0, MAX_QUERY_LENGTH);
  const words = searchWords(query);
  if (words.length === 0) return json({ results: [] }, 200);

  try {
    const found = await store.search(words, CANDIDATES);
    const results = rankResults(query, found).slice(0, MAX_RESULTS);
    // The same query from anyone gives the same answer: let the CDN keep it briefly.
    return json({ results }, 200, 'public, max-age=0, s-maxage=30, stale-while-revalidate=60');
  } catch (cause) {
    console.error('Search API error:', cause);
    return json({ error: 'Search failed. Please try again.' }, 500);
  }
}
