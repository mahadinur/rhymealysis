import { describe, expect, it } from 'vitest';
import { analyzeText, type Token, type WordToken } from './analyze';
import { pronunciationOf, type Pronunciation } from './dictionary';
import { languageConfig } from './languages';
import { createLexicon, type Lexicon } from './lexicon';

const english = languageConfig('en_US');
const dictionary: Lexicon = createLexicon({
  config: english,
  words: new Map([
    ['i', 'ˈaɪ'],
    ['got', 'ˈɡɑt'],
    ['the', 'ˈðə'],
    ['rhyme', 'ˈɹaɪm'],
    ['rhythm', 'ˈɹɪðəm'],
    ['sun', 'ˈsən'],
    ['kissed', 'ˈkɪst'],
    ['tomato', 'təˈmeɪtoʊ'],
  ]),
  g2p: { rules: new Map(), alignment: new Map() }, // estimates nothing
});
const withEstimate = (estimate: (word: string) => Pronunciation | undefined): Lexicon => ({
  ...dictionary,
  estimate,
});

const words = (tokens: Token[]) => tokens.filter((t): t is WordToken => t.kind === 'word');
const rebuild = (tokens: Token[]) =>
  tokens.map((t) => (t.kind === 'word' ? t.segments.map((s) => s.text).join('') : t.text)).join('');

describe('analyzeText', () => {
  it('keeps every character of the input, punctuation included', () => {
    const text = 'I got the rhyme, the RHYTHM... 4 real?! — tomato';
    const [line] = analyzeText(text, dictionary);
    expect(rebuild(line!)).toBe(text);
  });

  it('splits into lines, keeping blank ones', () => {
    expect(analyzeText('rhyme\n\nrhyme\r\nrhyme', dictionary)).toHaveLength(4);
  });

  it('colours each syllable with its vowel', () => {
    const [tomato] = words(analyzeText('Tomato', dictionary)[0]!);
    expect(tomato?.segments).toEqual([
      { text: 'To', vowel: 'ə', stress: 'none' },
      { text: 'ma', vowel: 'eɪ', stress: 'primary' },
      { text: 'to', vowel: 'oʊ', stress: 'none' },
    ]);
  });

  it('splits words the English spelling rules give up on', () => {
    const [rhythm] = words(analyzeText('rhythm', dictionary)[0]!);
    expect(rhythm?.approximate).toBe(false);
    expect(rhythm?.segments.map((s) => s.vowel)).toEqual(['ɪ', 'ə']);
    expect(rhythm?.segments.map((s) => s.text).join('')).toBe('rhythm');
  });

  it('falls back to the stressed vowel when the spelling cannot be split', () => {
    const unsplittable: Lexicon = { ...dictionary, splitSpelling: () => null };
    const [rhythm] = words(analyzeText('rhythm', unsplittable)[0]!);
    expect(rhythm?.approximate).toBe(true);
    expect(rhythm?.segments).toEqual([{ text: 'rhythm', vowel: 'ɪ', stress: 'primary' }]);
  });

  it('leaves unknown words uncoloured', () => {
    const [unknown] = words(analyzeText('flibbertigibbetzz', dictionary)[0]!);
    expect(unknown?.pronunciation).toBeUndefined();
    expect(unknown?.segments).toEqual([{ text: 'flibbertigibbetzz' }]);
  });

  it('analyses hyphenated words part by part when needed', () => {
    const tokens = analyzeText('sun-kissed', dictionary)[0]!;
    expect(words(tokens).map((w) => w.text)).toEqual(['sun', 'kissed']);
    expect(rebuild(tokens)).toBe('sun-kissed');
  });

  it('gives every word a unique id', () => {
    const ids = analyzeText('the rhyme\nthe rhyme', dictionary).flatMap((l) =>
      words(l).map((w) => w.id),
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('estimates words missing from the word list', () => {
    const lexicon = withEstimate((word) =>
      word === 'blorp' ? pronunciationOf('ˈbɫɔɹp', english.phonology, true) : undefined,
    );
    const [blorp, zzz] = words(analyzeText('blorp zzz', lexicon)[0]!);
    expect(blorp?.pronunciation?.estimated).toBe(true);
    expect(blorp?.segments).toEqual([{ text: 'blorp', vowel: 'ɔ', stress: 'primary' }]);
    expect(zzz?.pronunciation).toBeUndefined();
  });

  it('prefers splitting a hyphenated word over estimating it', () => {
    const lexicon = withEstimate(() => {
      throw new Error('should not be called');
    });
    expect(words(analyzeText('sun-kissed', lexicon)[0]!).map((w) => w.text)).toEqual([
      'sun',
      'kissed',
    ]);
  });

  it('splits elided words in other languages', () => {
    const french = createLexicon({
      config: languageConfig('fr_FR'),
      words: new Map([['amour', 'amuʁ']]),
      g2p: { rules: new Map(), alignment: new Map() },
    });
    const tokens = analyzeText("l'amour", french)[0]!;
    expect(words(tokens).map((w) => w.text)).toEqual(["l'", 'amour']);
    expect(rebuild(tokens)).toBe("l'amour");
  });

  it('turns bracketed lines into section headings', () => {
    const lines = analyzeText(
      '[Verse 1]\nthe rhyme\n  [Chorus: Someone]  \n[not] a heading',
      dictionary,
    );
    expect(lines[0]).toEqual([{ kind: 'heading', text: 'Verse 1' }]);
    expect(lines[2]).toEqual([{ kind: 'heading', text: 'Chorus: Someone' }]);
    expect(lines[3]![0]).toEqual({ kind: 'text', text: '[' });
    expect(words(lines[1]!).map((w) => w.text)).toEqual(['the', 'rhyme']);
  });
});
