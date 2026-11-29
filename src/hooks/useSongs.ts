import { useEffect, useReducer } from 'react';
import { DEFAULT_LANGUAGE } from '../lib/languages';
import { parseSavedSongs, songsReducer, type SongsState } from '../lib/songs';

const STORAGE_KEY = 'rhymealysis.songs';
/** Where versions before tabs kept their single set of lyrics. */
const LEGACY_LYRICS_KEY = 'lyrics';

let fallbackCounter = 0;
export function newSongId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `song-${Date.now()}-${fallbackCounter++}`;
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function loadInitialState(sample: string): SongsState {
  const saved = parseSavedSongs(readStorage(STORAGE_KEY));
  if (saved) return saved;

  const id = newSongId();
  const legacy = readStorage(LEGACY_LYRICS_KEY);
  return {
    songs: [{ id, title: null, lyrics: legacy ?? sample, language: DEFAULT_LANGUAGE }],
    activeId: id,
  };
}

/** All open songs, saved to localStorage on every change. */
export function useSongs(sample: string) {
  const [state, dispatch] = useReducer(songsReducer, sample, loadInitialState);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Not being able to save shouldn't break editing.
    }
  }, [state]);

  return [state, dispatch] as const;
}
