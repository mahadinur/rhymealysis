import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import styles from './App.module.css';
import { FullscreenButton, FullscreenView } from './components/FullscreenView';
import { HighlightModeToggle, type HighlightMode } from './components/HighlightModeToggle';
import { LyricsEditor } from './components/LyricsEditor';
import { Notice, type NoticeMessage } from './components/Notice';
import { PaneResizer } from './components/PaneResizer';
import { RhymeBuilder } from './components/RhymeBuilder';
import { RhymeView } from './components/RhymeView';
import { SearchBar } from './components/SearchBar';
import { SongTabs } from './components/SongTabs';
import { VowelLegend } from './components/VowelLegend';
import { WordInspector } from './components/WordInspector';
import { usePersistentState } from './hooks/usePersistentState';
import { loadWordRanks, useLanguageData } from './hooks/useLanguageData';
import { useSharedLink } from './hooks/useSharedLink';
import { useWordSelection } from './hooks/useWordSelection';
import { newSongId, useSongs } from './hooks/useSongs';
import { analyzeText, type WordToken } from './lib/analyze';
import { DEFAULT_EDITOR_PERCENT, clampEditorPercent } from './lib/layout';
import { languageVowels } from './lib/languageCatalog';
import { languageConfig } from './lib/languages';
import { createLexicon } from './lib/lexicon';
import { rhymeIndexFor, type RhymeIndex } from './lib/rhymeIndex';
import { findRhymes, rhymeOptionsFor } from './lib/rhymes';
import { createShare, fetchShare, shareUrl } from './lib/shareApi';
import type { SearchResult } from './lib/search';
import type { SharedSong } from './lib/shares';
import { shareSnapshot, songTitle } from './lib/songs';

const MODE_STORAGE_KEY = 'highlightMode';
const EDITOR_WIDTH_STORAGE_KEY = 'editorWidth';
const MATCH_ENDING_STORAGE_KEY = 'rhymeMatchEnding';

/** An open rhyme builder: the words it was opened on, and where. */
interface BuilderState {
  songId: string;
  language: string;
  words: WordToken[];
  anchor: { top: number; left: number };
}

export default function App() {
  const [{ songs, activeId }, dispatch] = useSongs();
  const activeSong = songs.find((song) => song.id === activeId) ?? songs[0]!;
  const deferredLyrics = useDeferredValue(activeSong.lyrics);
  const language = activeSong.language;
  const languageState = useLanguageData(language);
  const [focusedVowel, setFocusedVowel] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const dismissNotice = useCallback(() => setNotice(null), []);

  /** Opens a shared song in a new tab (or goes to it, if it's already open). */
  const openShared = (shareId: string, song: SharedSong, from: string) => {
    setHoveredId(null);
    setFocusedVowel(null);
    dispatch({ type: 'openShared', id: newSongId(), shareId, song });
    setNotice({ kind: 'info', text: `Opened “${songTitle({ id: '', ...song })}” ${from}.` });
  };

  useSharedLink(
    (shareId, song) => openShared(shareId, song, 'from a shared link'),
    (message) => setNotice({ kind: 'error', text: `Couldn’t open that link: ${message}` }),
  );

  const openSearchResult = async (result: SearchResult) => {
    try {
      openShared(result.id, await fetchShare(result.id), 'from search');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setNotice({ kind: 'error', text: `Couldn’t open “${result.title}”: ${message}` });
    }
  };

  /** Makes a link for the current song, reusing the last one if the song hasn't changed. */
  const shareSong = async () => {
    const song = activeSong;
    const snapshot = shareSnapshot(song);
    if (song.share?.snapshot === snapshot) return shareUrl(song.share.id);
    const shareId = await createShare({
      title: song.title,
      lyrics: song.lyrics,
      language: song.language,
    });
    dispatch({ type: 'markShared', id: song.id, shareId, snapshot });
    return shareUrl(shareId);
  };
  const [storedMode, setMode] = usePersistentState(MODE_STORAGE_KEY, 'all');
  const [storedEditorWidth, setEditorWidth] = usePersistentState(
    EDITOR_WIDTH_STORAGE_KEY,
    String(DEFAULT_EDITOR_PERCENT),
  );
  const editorPercent = clampEditorPercent(Number(storedEditorWidth) || DEFAULT_EDITOR_PERCENT);
  const main = useRef<HTMLElement>(null);
  const mode: HighlightMode = storedMode === 'rhymes' ? 'rhymes' : 'all';

  const vowels = languageVowels(language);
  const palette = useMemo(() => new Map(vowels.map((v) => [v.key, v])), [vowels]);

  const languageData = languageState.status === 'ready' ? languageState.data : null;
  const lexicon = useMemo(
    () => (languageData ? createLexicon(languageData) : null),
    [languageData],
  );

  const lines = useMemo(
    () => (lexicon ? analyzeText(deferredLyrics, lexicon) : []),
    [deferredLyrics, lexicon],
  );

  const wordsById = useMemo(() => {
    const map = new Map<number, WordToken>();
    for (const line of lines) {
      for (const token of line) if (token.kind === 'word') map.set(token.id, token);
    }
    return map;
  }, [lines]);

  const rhymes = useMemo(
    () => findRhymes(lines, rhymeOptionsFor(languageConfig(language))),
    [lines, language],
  );

  const hoveredWord = hoveredId === null ? undefined : wordsById.get(hoveredId);
  const rhymesWith = useMemo(() => {
    const ids = hoveredId === null ? [] : (rhymes.partners.get(hoveredId) ?? []);
    const names = ids.map((id) => wordsById.get(id)?.text.toLowerCase()).filter(Boolean);
    return [...new Set(names as string[])];
  }, [hoveredId, rhymes, wordsById]);

  const handleHoverWord = useCallback((id: number | null) => setHoveredId(id), []);

  // Rhyme builder: select words in the coloured lyrics, then "Find rhymes".
  const scroll = useRef<HTMLDivElement>(null);
  const selection = useWordSelection(scroll);
  const [builder, setBuilder] = useState<BuilderState | null>(null);
  const [storedMatchEnding, setMatchEnding] = usePersistentState(MATCH_ENDING_STORAGE_KEY, 'true');
  const [rhymeIndex, setRhymeIndex] = useState<{ source: object; index: RhymeIndex } | null>(null);
  const closeBuilder = useCallback(() => setBuilder(null), []);
  const openBuilder = useCallback(
    (ids: readonly number[], anchor: BuilderState['anchor']) => {
      const words = ids.map((id) => wordsById.get(id)).filter((w): w is WordToken => !!w);
      setBuilder({ songId: activeSong.id, language, words, anchor });
    },
    [wordsById, activeSong.id, language],
  );

  // Start filing the dictionary's words as soon as something is selected, so they're ready sooner.
  const wantsIndex = selection !== null || builder !== null;
  useEffect(() => {
    if (!wantsIndex || !languageData) return;
    let cancelled = false;
    void rhymeIndexFor(languageData.words, languageData.config, () =>
      loadWordRanks(languageData.config.code),
    ).then((index) => !cancelled && setRhymeIndex({ source: languageData.words, index }));
    return () => {
      cancelled = true;
    };
  }, [wantsIndex, languageData]);
  const readyIndex =
    languageData && rhymeIndex?.source === languageData.words ? rhymeIndex.index : null;
  const openBuilderHere =
    builder && builder.songId === activeSong.id && builder.language === language ? builder : null;

  const selectSong = (id: string) => {
    setHoveredId(null);
    if (songs.find((s) => s.id === id)?.language !== language) setFocusedVowel(null);
    dispatch({ type: 'select', id });
  };

  const addSong = () => {
    setHoveredId(null);
    // A new song starts in the same language as the one you're on.
    dispatch({ type: 'add', id: newSongId(), language });
    requestAnimationFrame(() => document.getElementById('lyrics-input')?.focus());
  };

  /**
   * Closes a tab straight away, offering Undo when it had lyrics. (No "are you
   * sure?" dialog: browsers let people block those, which would make tabs unclosable.)
   */
  const closeSong = (id: string) => {
    const index = songs.findIndex((s) => s.id === id);
    const song = songs[index];
    if (!song) return;
    if (id === activeId) setHoveredId(null);
    const replacementId = newSongId();
    dispatch({ type: 'close', id, replacementId });
    if (song.lyrics.trim()) {
      setNotice({
        kind: 'info',
        text: `Closed “${songTitle(song)}”.`,
        action: {
          label: 'Undo',
          run: () => dispatch({ type: 'reopen', song, index, replacementId }),
        },
      });
    }
  };

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <div className={styles.headerSearch}>
          <SearchBar onOpen={openSearchResult} />
        </div>
        <h1 className={styles.title}>
          <img
            className={styles.logo}
            src={`${import.meta.env.BASE_URL}favicon.svg`}
            alt=""
            width={28}
            height={28}
          />
          <span>
            <span className={styles.titleText}>Rhymealysis</span>
            <span className={styles.titleDomain}>.com</span>
          </span>
        </h1>
        <div className={styles.headerActions}>
          <HighlightModeToggle mode={mode} onChange={setMode} />
          <FullscreenButton onClick={() => setFullscreen(true)} />
        </div>
      </header>

      <SongTabs
        songs={songs}
        activeId={activeSong.id}
        onSelect={selectSong}
        onAdd={addSong}
        onClose={closeSong}
        onRename={(id, title) => dispatch({ type: 'rename', id, title })}
        onMove={(id, toIndex) => dispatch({ type: 'move', id, toIndex })}
      />

      <main
        ref={main}
        className={styles.main}
        style={{ '--editor-width': `${editorPercent}%` } as CSSProperties}
      >
        <LyricsEditor
          key={activeSong.id}
          value={activeSong.lyrics}
          onChange={(lyrics) => dispatch({ type: 'edit', id: activeSong.id, lyrics })}
          language={language}
          onShare={shareSong}
          onLanguageChange={(code) => {
            setHoveredId(null);
            setFocusedVowel(null);
            dispatch({ type: 'setLanguage', id: activeSong.id, language: code });
          }}
        />
        <PaneResizer
          container={main}
          percent={editorPercent}
          onChange={(percent) => setEditorWidth(String(percent))}
          onReset={() => setEditorWidth(String(DEFAULT_EDITOR_PERCENT))}
        />

        <section className={styles.analysis} aria-label="Rhyme analysis">
          <VowelLegend vowels={vowels} focusedVowel={focusedVowel} onFocusVowel={setFocusedVowel} />
          <WordInspector
            word={hoveredWord}
            rhymesWith={rhymesWith}
            palette={palette}
            language={languageConfig(language)}
          />
          <div ref={scroll} className={styles.scroll} lang={languageConfig(language).locale}>
            {languageState.status === 'loading' && (
              <p className={styles.status}>Loading {languageConfig(language).name}…</p>
            )}
            {languageState.status === 'error' && (
              <p className={styles.status} role="alert">
                Couldn't load {languageConfig(language).name}: {languageState.error.message}
              </p>
            )}
            {lexicon && !activeSong.lyrics.trim() && (
              <p className={styles.status}>Your lyrics will show up here, colour-coded by sound.</p>
            )}
            {lexicon && (
              <RhymeView
                lines={lines}
                palette={palette}
                focusedVowel={focusedVowel}
                rhymes={mode === 'rhymes' ? rhymes : null}
                onHoverWord={handleHoverWord}
              />
            )}
            {lexicon && selection && !openBuilderHere && (
              <button
                type="button"
                className={styles.findRhymes}
                style={
                  {
                    '--x': `${selection.anchor.left}px`,
                    '--y': `${selection.anchor.top}px`,
                  } as CSSProperties
                }
                data-keeps-selection
                onClick={() => openBuilder(selection.ids, selection.anchor)}
              >
                Find rhymes
              </button>
            )}
            {lexicon && openBuilderHere && (
              <RhymeBuilder
                key={openBuilderHere.words.map((w) => w.id).join()}
                words={openBuilderHere.words}
                index={readyIndex}
                palette={palette}
                language={languageConfig(language)}
                matchEnding={storedMatchEnding === 'true'}
                onMatchEndingChange={(value) => setMatchEnding(String(value))}
                onClose={closeBuilder}
                position={openBuilderHere.anchor}
              />
            )}
          </div>
        </section>
      </main>

      {notice && <Notice notice={notice} onDismiss={dismissNotice} />}

      {fullscreen && (
        <FullscreenView
          onExit={() => setFullscreen(false)}
          controls={<HighlightModeToggle mode={mode} onChange={setMode} />}
        >
          <div lang={languageConfig(language).locale}>
            {lexicon ? (
              <RhymeView
                lines={lines}
                palette={palette}
                focusedVowel={focusedVowel}
                rhymes={mode === 'rhymes' ? rhymes : null}
                onHoverWord={handleHoverWord}
                large
              />
            ) : (
              <p className={styles.status}>Loading {languageConfig(language).name}…</p>
            )}
          </div>
        </FullscreenView>
      )}
    </div>
  );
}
