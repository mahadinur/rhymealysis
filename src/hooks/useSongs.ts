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

/**
 * Sample lyrics that earlier versions put in the first tab. A tab still holding
 * them untouched is emptied on load, so returning visitors lose them too.
 */
export const RETIRED_SAMPLE_LYRICS = `I been grinding all night with the lights down low,
every line that I write got a mind of its own.
Took a pen to the page and I made it my home,
now the rhyme's in the light and it's shining like chrome.`;

function loadInitialState(): SongsState {
  const saved = parseSavedSongs(readStorage(STORAGE_KEY));
  if (saved) {
    return {
      ...saved,
      songs: saved.songs.map((song) =>
        song.title === null && song.lyrics === RETIRED_SAMPLE_LYRICS
          ? { ...song, lyrics: '' }
          : song,
      ),
    };
  }

  const id = newSongId();
  const legacy = readStorage(LEGACY_LYRICS_KEY);
  return {
    songs: [{ id, title: null, lyrics: legacy ?? '', language: DEFAULT_LANGUAGE }],
    activeId: id,
  };
}

/** All open songs, saved to localStorage on every change. */
export function useSongs() {
  const [state, dispatch] = useReducer(songsReducer, undefined, loadInitialState);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Not being able to save shouldn't break editing.
    }
  }, [state]);

  return [state, dispatch] as const;
}
