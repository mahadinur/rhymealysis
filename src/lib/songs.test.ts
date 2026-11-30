import { describe, expect, it } from 'vitest';
import { parseSavedSongs, shareSnapshot, songTitle, songsReducer, type SongsState } from './songs';

const two: SongsState = {
  songs: [
    { id: 'a', title: null, lyrics: 'first song', language: 'en_US' },
    { id: 'b', title: 'Second', lyrics: 'second song', language: 'fr_FR' },
  ],
  activeId: 'a',
};

describe('songTitle', () => {
  it('uses the given name, else the first lyric line, else Untitled', () => {
    expect(songTitle({ id: 'x', language: 'en_US', title: 'My Track', lyrics: 'hello' })).toBe(
      'My Track',
    );
    expect(
      songTitle({ id: 'x', language: 'en_US', title: null, lyrics: '\n  Late night drive,\nmore' }),
    ).toBe('Late night drive');
    expect(songTitle({ id: 'x', language: 'en_US', title: null, lyrics: '   \n' })).toBe(
      'Untitled',
    );
    expect(
      songTitle({ id: 'x', language: 'en_US', title: null, lyrics: '[Intro]\nyeah yeah' }),
    ).toBe('yeah yeah');
    expect(songTitle({ id: 'x', language: 'en_US', title: null, lyrics: '[Intro]' })).toBe(
      'Untitled',
    );
  });

  it('shortens long first lines', () => {
    const title = songTitle({ id: 'x', language: 'en_US', title: null, lyrics: 'a'.repeat(60) });
    expect(title).toHaveLength(28);
    expect(title.endsWith('…')).toBe(true);
  });
});

describe('parseSavedSongs: languages', () => {
  it('opens songs in a language the app no longer has in US English', () => {
    const saved = parseSavedSongs(
      JSON.stringify({
        songs: [
          { id: 'a', title: null, lyrics: 'x', language: 'ar' },
          { id: 'b', title: null, lyrics: 'y', language: 'hi' },
        ],
        activeId: 'a',
      }),
    );
    expect(saved?.songs.map((s) => s.language)).toEqual(['en_US', 'hi']);
  });
});

describe('songsReducer', () => {
  it('adds an empty song and switches to it', () => {
    const state = songsReducer(two, { type: 'add', id: 'c', language: 'de' });
    expect(state.songs.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(state.songs[2]).toEqual({ id: 'c', title: null, lyrics: '', language: 'de' });
    expect(state.activeId).toBe('c');
  });

  it('edits and renames only the targeted song', () => {
    let state = songsReducer(two, { type: 'edit', id: 'b', lyrics: 'changed' });
    state = songsReducer(state, { type: 'rename', id: 'b', title: '  New name ' });
    expect(state.songs[0]).toEqual(two.songs[0]);
    expect(state.songs[1]).toEqual({
      id: 'b',
      title: 'New name',
      lyrics: 'changed',
      language: 'fr_FR',
    });
  });

  it('goes back to automatic naming when renamed to blank', () => {
    expect(songsReducer(two, { type: 'rename', id: 'b', title: '  ' }).songs[1]!.title).toBeNull();
  });

  it('reopens a closed song where it was, selected', () => {
    const closed = songsReducer(two, { type: 'close', id: 'a', replacementId: 'z' });
    const song = two.songs[0]!;
    const back = songsReducer(closed, { type: 'reopen', song, index: 0, replacementId: 'z' });
    expect(back).toEqual({ ...two, activeId: 'a' });
    // Reopening twice does nothing.
    expect(songsReducer(back, { type: 'reopen', song, index: 0, replacementId: 'z' })).toBe(back);
  });

  it('selects the neighbouring tab when the active one closes', () => {
    expect(songsReducer(two, { type: 'close', id: 'a', replacementId: 'z' }).activeId).toBe('b');
    const onLast = { ...two, activeId: 'b' };
    expect(songsReducer(onLast, { type: 'close', id: 'b', replacementId: 'z' }).activeId).toBe('a');
  });

  it('keeps the active tab when another one closes', () => {
    const state = songsReducer(two, { type: 'close', id: 'b', replacementId: 'z' });
    expect(state).toEqual({ songs: [two.songs[0]], activeId: 'a' });
  });

  it('replaces the last tab with an empty one instead of leaving none', () => {
    const one: SongsState = { songs: [two.songs[0]!], activeId: 'a' };
    expect(songsReducer(one, { type: 'close', id: 'a', replacementId: 'z' })).toEqual({
      songs: [{ id: 'z', title: null, lyrics: '', language: 'en_US' }],
      activeId: 'z',
    });
  });

  it("changes a song's language", () => {
    const state = songsReducer(two, { type: 'setLanguage', id: 'a', language: 'es_MX' });
    expect(state.songs[0]!.language).toBe('es_MX');
  });

  it('moves a tab to a new position, keeping the active one', () => {
    const three = songsReducer(two, { type: 'add', id: 'c', language: 'de' });
    const order = (state: SongsState) => state.songs.map((s) => s.id);
    expect(order(songsReducer(three, { type: 'move', id: 'c', toIndex: 0 }))).toEqual([
      'c',
      'a',
      'b',
    ]);
    expect(order(songsReducer(three, { type: 'move', id: 'a', toIndex: 2 }))).toEqual([
      'b',
      'c',
      'a',
    ]);
    expect(order(songsReducer(three, { type: 'move', id: 'a', toIndex: 99 }))).toEqual([
      'b',
      'c',
      'a',
    ]);
    expect(songsReducer(three, { type: 'move', id: 'a', toIndex: 2 }).activeId).toBe('c');
    expect(songsReducer(three, { type: 'move', id: 'b', toIndex: 1 })).toBe(three);
  });

  it('opens a shared song in a new tab, or goes back to it if already open', () => {
    const song = { title: null, lyrics: 'shared words', language: 'es_MX' };
    const opened = songsReducer(two, { type: 'openShared', id: 'c', shareId: 'AbCdEfGhIj', song });
    expect(opened.activeId).toBe('c');
    expect(opened.songs[2]).toEqual({
      id: 'c',
      ...song,
      sharedFrom: 'AbCdEfGhIj',
      share: { id: 'AbCdEfGhIj', snapshot: shareSnapshot(song) },
    });

    const back = { ...opened, activeId: 'a' };
    const again = songsReducer(back, { type: 'openShared', id: 'd', shareId: 'AbCdEfGhIj', song });
    expect(again.songs).toHaveLength(3);
    expect(again.activeId).toBe('c');
  });

  it('remembers the last link made for a song', () => {
    const state = songsReducer(two, {
      type: 'markShared',
      id: 'a',
      shareId: 'AbCdEfGhIj',
      snapshot: 'x',
    });
    expect(state.songs[0]!.share).toEqual({ id: 'AbCdEfGhIj', snapshot: 'x' });
    expect(parseSavedSongs(JSON.stringify(state))?.songs[0]!.share).toEqual(state.songs[0]!.share);
  });

  it('ignores actions for songs that no longer exist', () => {
    expect(songsReducer(two, { type: 'select', id: 'nope' })).toBe(two);
    expect(songsReducer(two, { type: 'move', id: 'nope', toIndex: 0 })).toBe(two);
    expect(songsReducer(two, { type: 'close', id: 'nope', replacementId: 'z' })).toBe(two);
  });
});

describe('parseSavedSongs', () => {
  it('round-trips saved state', () => {
    expect(parseSavedSongs(JSON.stringify(two))).toEqual(two);
  });

  it('treats songs saved before languages existed as English', () => {
    const old = { songs: [{ id: 'a', title: null, lyrics: 'x' }], activeId: 'a' };
    expect(parseSavedSongs(JSON.stringify(old))?.songs[0]!.language).toBe('en_US');
  });

  it('falls back to the first song if the active one is missing', () => {
    expect(parseSavedSongs(JSON.stringify({ ...two, activeId: 'gone' }))?.activeId).toBe('a');
  });

  it('drops malformed songs and rejects unusable data', () => {
    const mixed = { songs: [{ id: 1 }, two.songs[1], 'junk'], activeId: 'b' };
    expect(parseSavedSongs(JSON.stringify(mixed))).toEqual({
      songs: [two.songs[1]],
      activeId: 'b',
    });
    expect(parseSavedSongs(null)).toBeNull();
    expect(parseSavedSongs('not json')).toBeNull();
    expect(parseSavedSongs('{"songs": []}')).toBeNull();
  });
});
