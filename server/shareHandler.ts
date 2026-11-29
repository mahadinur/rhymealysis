/**
 * The share API:
 *
 *   POST /api/share          { title, lyrics, language }  → 201 { id }  (and added to search)
 *   GET  /api/share?id=<id>                                → 200 { title, lyrics, language }
 *
 * Shared songs are snapshots: they never change, so reads can be cached.
 */
import {
  MAX_LYRICS_LENGTH,
  SHARE_ID_PATTERN,
  newShareId,
  validateSharedSong,
  type SharedSong,
} from '../src/lib/shares.js';
import { embedTitle } from './sharePage.js';
import type { ShareStore } from './store.js';

/** Generous upper bound on a request body: the lyrics limit plus room for JSON escaping. */
const MAX_BODY_BYTES = MAX_LYRICS_LENGTH * 6 + 2_000;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

const error = (message: string, status: number) => json({ error: message }, status);

/** Who's asking, for rate limiting: the client's IP as reported by Vercel's proxy. */
function clientOf(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || request.headers.get('x-real-ip') || 'unknown';
}

async function create(request: Request, store: ShareStore): Promise<Response> {
  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > MAX_BODY_BYTES) return error('That song is too long to share.', 413);

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return error('That song is too long to share.', 413);

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return error('Expected JSON.', 400);
  }
  const song = validateSharedSong(body);
  if (typeof song === 'string') return error(song, 400);

  if (!(await store.allow(clientOf(request)))) {
    return error("You've shared a lot of songs in a short time. Try again in a few minutes.", 429);
  }

  const createdAt = new Date().toISOString();
  const value = JSON.stringify({ ...song, createdAt });
  // A clash between two random 10-character IDs is astronomically unlikely, but check anyway.
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = newShareId();
    if (await store.create(id, value)) {
      try {
        await store.index(id, { title: embedTitle(song), language: song.language, createdAt });
      } catch (cause) {
        // The link works without it; it just won't turn up in search.
        console.error('Couldn’t add a share to search:', cause);
      }
      return json({ id }, 201);
    }
  }
  return error("Couldn't create a link. Please try again.", 500);
}

async function read(url: URL, store: ShareStore): Promise<Response> {
  const id = url.searchParams.get('id') ?? '';
  if (!SHARE_ID_PATTERN.test(id)) return error('Invalid link.', 400);

  const value = await store.get(id);
  if (value === null) return error("This shared song doesn't exist.", 404);

  const { title, lyrics, language } = JSON.parse(value) as SharedSong;
  // Shares never change, so browsers and Vercel's CDN may keep them.
  return json({ title, lyrics, language }, 200, {
    'Cache-Control': 'public, max-age=3600, s-maxage=86400',
  });
}

export async function handleShareRequest(
  request: Request,
  store: ShareStore | null,
): Promise<Response> {
  if (!store) {
    return error(
      'Sharing isn’t set up on this deployment yet: connect an Upstash Redis database in Vercel.',
      503,
    );
  }
  try {
    if (request.method === 'POST') return await create(request, store);
    if (request.method === 'GET') return await read(new URL(request.url), store);
    return error('Method not allowed.', 405);
  } catch (cause) {
    console.error('Share API error:', cause);
    return error('Something went wrong. Please try again.', 500);
  }
}
