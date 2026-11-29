/** Talking to the share API (server/shareHandler.ts) from the app. */
import type { SearchResult } from './search';
import { validateSharedSong, type SharedSong } from './shares';

async function errorFrom(response: Response): Promise<Error> {
  try {
    const { error } = (await response.json()) as { error?: string };
    if (error) return new Error(error);
  } catch {
    // Not JSON (e.g. the API isn't running at all).
  }
  return new Error(`Sharing failed (${response.status}). Please try again.`);
}

/** Saves a copy of the song and returns its share ID. */
export async function createShare(song: SharedSong): Promise<string> {
  const response = await fetch('/api/share', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(song),
  });
  if (!response.ok) throw await errorFrom(response);
  const { id } = (await response.json()) as { id: string };
  return id;
}

/** Loads a shared song. */
export async function fetchShare(id: string): Promise<SharedSong> {
  const response = await fetch(`/api/share?id=${encodeURIComponent(id)}`);
  if (!response.ok) throw await errorFrom(response);
  const song = validateSharedSong(await response.json());
  if (typeof song === 'string') throw new Error('This shared song couldn’t be read.');
  return song;
}

/** Shared songs whose titles match the query. */
export async function searchShares(query: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal });
  if (!response.ok) throw await errorFrom(response);
  const { results } = (await response.json()) as { results: SearchResult[] };
  return results;
}

export const shareUrl = (id: string, origin = window.location.origin) => `${origin}/s/${id}`;
