import { sectionHeading } from './analyze';
import { DEFAULT_LANGUAGE, LANGUAGE_BY_CODE } from './languages';
import type { SharedSong } from './shares';

/** The open songs (tabs) and the state changes they support. Pure, so it's easy to test. */

export interface Song {
  id: string;
  /** A name the user gave the tab, or null to name it after the first line of lyrics. */
  title: string | null;
  lyrics: string;
  /** Language code, e.g. "en_US", "fr_FR". */
  language: string;
  /** The share link this tab was opened from, so opening it again goes to this tab. */
  sharedFrom?: string;
  /** The last link made for this song, and what it looked like then (see {@link shareSnapshot}). */
  share?: { id: string; snapshot: string };
}

export interface SongsState {
  songs: Song[];
  activeId: string;
}

export type SongsAction =
  | { type: 'add'; id: string; language: string }
  | { type: 'close'; id: string; replacementId: string }
  /**
   * Undoes a close: puts the song back where it was and selects it. Drops the
   * empty tab that closing the last one left behind, if it's still untouched.
   */
  | { type: 'reopen'; song: Song; index: number; replacementId: string }
  | { type: 'select'; id: string }
  | { type: 'rename'; id: string; title: string }
  | { type: 'edit'; id: string; lyrics: string }
  | { type: 'setLanguage'; id: string; language: string }
  /** Moves a tab so it ends up at `toIndex` in the new order. */
  | { type: 'move'; id: string; toIndex: number }
  /** Opens a song from a share link in a new tab (or goes to it, if it's already open). */
  | { type: 'openShared'; id: string; shareId: string; song: SharedSong }
  /** Remembers the link just made for a song. */
  | { type: 'markShared'; id: string; shareId: string; snapshot: string };

/** What a shared copy of the song would contain; if it hasn't changed, its link can be reused. */
export const shareSnapshot = (song: Pick<Song, 'title' | 'lyrics' | 'language'>) =>
  JSON.stringify([song.title, song.lyrics, song.language]);

const TITLE_LENGTH = 28;

/**
 * What a tab is called: its own name, else its first line of lyrics (skipping
 * headings like "[Intro]"), else "Untitled".
 */
export function songTitle(song: Song): string {
  if (song.title) return song.title;
  const firstLine = song.lyrics
    .split(/\r?\n/)
    .filter((line) => sectionHeading(line) === null)
    .map((line) => line.trim().replace(/[,.;:!?]+$/, ''))
    .find(Boolean);
  if (!firstLine) return 'Untitled';
  return firstLine.length > TITLE_LENGTH
    ? `${firstLine.slice(0, TITLE_LENGTH - 1).trimEnd()}…`
    : firstLine;
}

export function songsReducer(state: SongsState, action: SongsAction): SongsState {
  switch (action.type) {
    case 'add':
      return {
        songs: [
          ...state.songs,
          { id: action.id, title: null, lyrics: '', language: action.language },
        ],
        activeId: action.id,
      };

    case 'close': {
      const index = state.songs.findIndex((s) => s.id === action.id);
      if (index < 0) return state;
      const songs = state.songs.filter((s) => s.id !== action.id);
      if (songs.length === 0) {
        // Closing the last tab leaves a fresh, empty one rather than nothing.
        const language = state.songs[index]!.language;
        const fresh = { id: action.replacementId, title: null, lyrics: '', language };
        return { songs: [fresh], activeId: action.replacementId };
      }
      const activeId =
        state.activeId === action.id
          ? songs[Math.min(index, songs.length - 1)]!.id
          : state.activeId;
      return { songs, activeId };
    }

    case 'reopen': {
      if (state.songs.some((s) => s.id === action.song.id)) return state;
      const songs = state.songs.filter(
        (s) => !(s.id === action.replacementId && !s.lyrics && s.title === null),
      );
      songs.splice(Math.min(action.index, songs.length), 0, action.song);
      return { songs, activeId: action.song.id };
    }

    case 'select':
      return state.songs.some((s) => s.id === action.id)
        ? { ...state, activeId: action.id }
        : state;

    case 'rename':
      return update(state, action.id, { title: action.title.trim() || null });

    case 'edit':
      return update(state, action.id, { lyrics: action.lyrics });

    case 'setLanguage':
      return update(state, action.id, { language: action.language });

    case 'openShared': {
      const existing = state.songs.find((s) => s.sharedFrom === action.shareId);
      if (existing) return { ...state, activeId: existing.id };
      const song: Song = {
        id: action.id,
        ...action.song,
        sharedFrom: action.shareId,
        share: { id: action.shareId, snapshot: shareSnapshot(action.song) },
      };
      return { songs: [...state.songs, song], activeId: action.id };
    }

    case 'markShared':
      return update(state, action.id, { share: { id: action.shareId, snapshot: action.snapshot } });

    case 'move': {
      const from = state.songs.findIndex((s) => s.id === action.id);
      if (from < 0) return state;
      const to = Math.max(0, Math.min(action.toIndex, state.songs.length - 1));
      if (to === from) return state;
      const songs = [...state.songs];
      const [song] = songs.splice(from, 1);
      songs.splice(to, 0, song!);
      return { ...state, songs };
    }
  }
}

function update(state: SongsState, id: string, changes: Partial<Song>): SongsState {
  return { ...state, songs: state.songs.map((s) => (s.id === id ? { ...s, ...changes } : s)) };
}

/**
 * Reads saved songs, accepting only well-formed data. Returns null if there's
 * nothing usable, so the caller can start fresh.
 */
export function parseSavedSongs(json: string | null): SongsState | null {
  if (!json) return null;
  try {
    const data: unknown = JSON.parse(json);
    if (typeof data !== 'object' || data === null) return null;
    const { songs, activeId } = data as Record<string, unknown>;
    if (!Array.isArray(songs)) return null;

    const valid = songs.filter(
      (s): s is Omit<Song, 'language'> & { language?: string } =>
        typeof s === 'object' &&
        s !== null &&
        typeof s.id === 'string' &&
        typeof s.lyrics === 'string' &&
        (s.title === null || typeof s.title === 'string') &&
        (s.language === undefined || typeof s.language === 'string'),
    );
    if (valid.length === 0) return null;
    const active = valid.find((s) => s.id === activeId) ?? valid[0]!;
    return {
      songs: valid.map(({ id, title, lyrics, language, sharedFrom, share }) => {
        // Songs saved before languages were added, or in one since removed, open in US English.
        const song: Song = {
          id,
          title,
          lyrics,
          language: language && LANGUAGE_BY_CODE.has(language) ? language : DEFAULT_LANGUAGE,
        };
        if (typeof sharedFrom === 'string') song.sharedFrom = sharedFrom;
        if (typeof share?.id === 'string' && typeof share.snapshot === 'string') {
          song.share = { id: share.id, snapshot: share.snapshot };
        }
        return song;
      }),
      activeId: active.id,
    };
  } catch {
    return null;
  }
}
