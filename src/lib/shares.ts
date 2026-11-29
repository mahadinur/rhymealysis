/**
 * What a shared song is, and the rules for one. Used by both the app and the
 * share API (server/shareHandler.ts), so they always agree.
 */
import { LANGUAGE_BY_CODE } from './languages.js';

export interface SharedSong {
  /** The tab's own name, or null to name it after its first line. */
  title: string | null;
  lyrics: string;
  /** Language code, e.g. "en_US". */
  language: string;
}

export const MAX_LYRICS_LENGTH = 20_000;
export const MAX_TITLE_LENGTH = 100;

/** Share IDs: 10 letters and digits, random enough that links can't be guessed. */
export const SHARE_ID_PATTERN = /^[A-Za-z0-9]{10}$/;
const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function newShareId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  // 62 doesn't divide 256, so drop the few values that would skew the odds.
  let id = '';
  for (const byte of bytes) {
    if (byte >= 248) return newShareId();
    id += ID_ALPHABET[byte % 62];
  }
  return id;
}

/** The share ID in a link's path ("/s/k3Jd9xQ2aB"), or null if it isn't a share link. */
export function shareIdFromPath(pathname: string): string | null {
  const match = /^\/s\/([^/]+)\/?$/.exec(pathname);
  return match && SHARE_ID_PATTERN.test(match[1]!) ? match[1]! : null;
}

/** Checks untrusted input; returns the song, or a message saying what's wrong. */
export function validateSharedSong(value: unknown): SharedSong | string {
  if (typeof value !== 'object' || value === null) return 'Expected a song.';
  const { title, lyrics, language } = value as Record<string, unknown>;

  if (typeof lyrics !== 'string' || !lyrics.trim()) return 'There are no lyrics to share.';
  if (lyrics.length > MAX_LYRICS_LENGTH) {
    return `Lyrics can be at most ${MAX_LYRICS_LENGTH.toLocaleString('en')} characters.`;
  }
  if (title !== null && title !== undefined && typeof title !== 'string') return 'Invalid title.';
  if (typeof title === 'string' && title.length > MAX_TITLE_LENGTH) {
    return `Titles can be at most ${MAX_TITLE_LENGTH} characters.`;
  }
  if (typeof language !== 'string' || !LANGUAGE_BY_CODE.has(language)) return 'Unknown language.';

  return {
    title: typeof title === 'string' && title.trim() ? title.trim() : null,
    lyrics,
    language,
  };
}
