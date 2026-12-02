import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { analyzeText, type WordToken } from '../lib/analyze';
import { languageConfig } from '../lib/languages';
import { buildRhymeIndex, type RhymeIndex } from '../lib/rhymeIndex';
import { languageVowels } from '../lib/languageCatalog';
import { gunzipSync } from 'node:zlib';
import { readLanguageFile, testLanguage, testLexicon } from '../test/languages';
import { RhymeBuilder } from './RhymeBuilder';

const english = languageConfig('en_US');
const palette = new Map(languageVowels('en_US').map((v) => [v.key, v]));
let index: RhymeIndex;

beforeAll(async () => {
  const ranks = gunzipSync(readLanguageFile('en_US.rank.txt.gz')).toString('utf8').split('\n');
  index = await buildRhymeIndex(
    testLanguage('en_US').words,
    english,
    new Map(ranks.map((word, rank) => [word, rank])),
  );
}, 30_000);

afterEach(() => Reflect.deleteProperty(navigator, 'clipboard'));

const wordsOf = (text: string) =>
  analyzeText(text, testLexicon('en_US'))
    .flat()
    .filter((t): t is WordToken => t.kind === 'word');

function open(text: string, props: Partial<Parameters<typeof RhymeBuilder>[0]> = {}) {
  const onClose = vi.fn();
  const onMatchEndingChange = vi.fn();
  render(
    <RhymeBuilder
      words={wordsOf(text)}
      index={index}
      palette={palette}
      language={english}
      matchEnding
      onMatchEndingChange={onMatchEndingChange}
      onClose={onClose}
      position={{ top: 0, left: 0 }}
      {...props}
    />,
  );
  return { onClose, onMatchEndingChange };
}

const column = (label: string) => screen.getByRole('list', { name: `Words for ${label}` });
const line = () => screen.getByRole('status');

describe('RhymeBuilder', () => {
  it('starts split the way the lyrics are, with a column per word', () => {
    open('crazy night');
    expect(screen.getByRole('dialog', { name: 'Rhymes for crazy night' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2 + 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(column('cra·zy')).getByRole('button', { name: 'lazy' })).toBeInTheDocument();
    const endings = within(column('night'));
    expect(endings.getByRole('button', { name: 'light' })).toBeInTheDocument();
    // Matching the ending: "time" has the vowel but not the "t".
    expect(endings.queryByRole('button', { name: 'time' })).not.toBeInTheDocument();
    // The words being rhymed aren't suggested back.
    expect(endings.queryByRole('button', { name: 'night' })).not.toBeInTheDocument();
  });

  it('splits and joins words with the breaks between syllables', () => {
    open('crazy night');
    fireEvent.click(screen.getByRole('button', { name: 'Word break between cra and zy' }));
    expect(screen.getByRole('button', { name: '1 + 1 + 1' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(column('cra')).toBeInTheDocument();
    expect(column('zy')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '1 + 2' }));
    expect(column('zy·night')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Word break between cra and zy' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('builds a line from the chosen words, and copies it', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    open('crazy night');
    fireEvent.click(within(column('cra·zy')).getByRole('button', { name: 'lazy' }));
    fireEvent.click(within(column('night')).getByRole('button', { name: 'light' }));
    expect(line()).toHaveTextContent('lazy light');
    expect(within(column('night')).getByRole('button', { name: 'light' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy' })));
    expect(writeText).toHaveBeenCalledWith('lazy light');
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('shuffles to other common words', () => {
    open('crazy night');
    fireEvent.click(screen.getByRole('button', { name: 'Shuffle' }));
    expect(line().textContent).toMatch(/^\S+ \S+$/);
  });

  it('lets the ending be loosened', () => {
    const { onMatchEndingChange } = open('crazy night', { matchEnding: false });
    expect(within(column('night')).getByRole('button', { name: 'time' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Match the ending' }));
    expect(onMatchEndingChange).toHaveBeenCalledWith(true);
  });

  it('closes with Escape, the close button, or a click outside', () => {
    const { onClose } = open('crazy night');
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.pointerDown(document.body);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('offers at most 10 ways to split a long phrase', () => {
    open('wonderful afternoon');
    const splits = within(screen.getByRole('group', { name: 'Ways to split into words' }));
    expect(splits.getAllByRole('button')).toHaveLength(10);
    expect(screen.queryByText(/more/)).toBeNull();
  });

  it('matches the ending of every word', () => {
    open('golden hour');
    fireEvent.click(screen.getByRole('button', { name: 'Word break between gol and den' }));
    const gol = within(column('gol'));
    expect(gol.getByRole('button', { name: 'whole' })).toBeInTheDocument();
    expect(gol.queryByRole('button', { name: 'go' })).not.toBeInTheDocument();
  });

  it('writes Chinese lines without spaces, with different words in matching columns', async () => {
    const chinese = languageConfig('zh_hans');
    const chineseIndex = await buildRhymeIndex(testLanguage('zh_hans').words, chinese);
    const words = analyzeText('娃娃想妈妈', testLexicon('zh_hans'))
      .flat()
      .filter((t): t is WordToken => t.kind === 'word');
    render(
      <RhymeBuilder
        words={words}
        index={chineseIndex}
        palette={new Map(languageVowels('zh_hans').map((v) => [v.key, v]))}
        language={chinese}
        matchEnding
        onMatchEndingChange={() => {}}
        onClose={() => {}}
        position={{ top: 0, left: 0 }}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Rhymes for 娃娃想妈妈' })).toBeInTheDocument();
    const text = line().textContent!;
    expect(text).not.toContain(' ');
    const [first, , last] = within(screen.getByRole('dialog'))
      .getAllByRole('button', { pressed: true })
      .filter((b) => b.closest('ul'))
      .map((b) => b.textContent);
    expect(first).not.toBe(last);
    expect(text).toBe(`${first}${text.slice(first!.length, -last!.length)}${last}`);
  });

  it('waits for the word index', () => {
    open('crazy night', { index: null });
    expect(screen.getByText('Gathering words…')).toBeInTheDocument();
  });

  it('asks for a shorter selection past the syllable limit', () => {
    open('wonderful incredible unbelievable');
    expect(screen.getByText(/That's 12 syllables/)).toBeInTheDocument();
  });
});
