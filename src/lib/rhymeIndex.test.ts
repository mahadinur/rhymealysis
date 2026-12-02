import { beforeAll, describe, expect, it } from 'vitest';
import { testLanguage } from '../test/languages';
import { languageConfig } from './languages';
import {
  buildRhymeIndex,
  soundsOf,
  cutsFromSplit,
  piecesOf,
  splitFromCuts,
  wordsFor,
  workableSplits,
  type RhymeIndex,
  type Sound,
} from './rhymeIndex';

const english = languageConfig('en_US');
/** Sounds written like "ˈaɪ:t": stress mark, vowel, and the consonants ending the syllable. */
const sounds = (...syllables: string[]): Sound[] =>
  syllables.map((s) => {
    const [vowel, ending = ''] = s.replace('ˈ', '').split(':');
    return { vowel: vowel!, stressed: s.startsWith('ˈ'), ending };
  });

describe('splits and cuts', () => {
  it('turns word breaks into word lengths and back', () => {
    expect(splitFromCuts([true, false])).toEqual([1, 2]);
    expect(splitFromCuts([false, false])).toEqual([3]);
    expect(splitFromCuts([])).toEqual([1]);
    expect(cutsFromSplit([2, 1])).toEqual([false, true]);
    expect(cutsFromSplit([1, 1, 1])).toEqual([true, true]);
    for (const split of [[4], [1, 3], [2, 2], [1, 1, 2], [1, 2, 1]]) {
      expect(splitFromCuts(cutsFromSplit(split))).toEqual(split);
    }
  });

  it('cuts sounds into pieces', () => {
    expect(piecesOf(['a', 'b', 'c'], [2, 1])).toEqual([['a', 'b'], ['c']]);
  });
});

describe('soundsOf', () => {
  it('gives each syllable the consonants that end it', () => {
    expect(soundsOf('ˈɡoʊɫdən', english)).toEqual([
      { vowel: 'oʊ', stressed: true, ending: 'ɫ' },
      { vowel: 'ə', stressed: false, ending: 'n' },
    ]);
    expect(soundsOf('ˈkɹeɪzi', english)).toEqual([
      { vowel: 'eɪ', stressed: true, ending: '' },
      { vowel: 'i', stressed: false, ending: '' },
    ]);
    expect(soundsOf('ˈnaɪt', english)).toEqual([{ vowel: 'aɪ', stressed: true, ending: 't' }]);
  });
});

describe('a small word list', () => {
  const words = new Map([
    ['lady', 'ˈɫeɪdi'],
    ['baby', 'ˈbeɪbi'],
    ['delay', 'dɪˈɫeɪ'], // stressed on its second syllable
    ['night', 'ˈnaɪt'],
    ['light', 'ˈɫaɪt'],
    ['lights', 'ˈɫaɪts'],
    ['time', 'ˈtaɪm'],
    ['day', 'ˈdeɪ'],
    ['me', 'ˈmi'],
    ["'s", 'ɛz'],
  ]);
  const ranks = new Map([
    ['time', 0],
    ['baby', 1],
    ['day', 2],
    ['light', 3],
  ]);
  let index: RhymeIndex;
  beforeAll(async () => {
    index = await buildRhymeIndex(words, english, ranks);
  });

  it('lists common words first, then the rest in dictionary order', () => {
    expect(wordsFor(index, sounds('ˈeɪ', 'i'))).toEqual(['baby', 'lady']);
    expect(wordsFor(index, sounds('ˈaɪ'))).toEqual(['time', 'light', 'night', 'lights']);
  });

  it('can require the same ending, ignoring a plural s', () => {
    const ending = { matchEnding: true };
    expect(wordsFor(index, sounds('ˈaɪ:t'), ending)).toEqual(['light', 'night', 'lights']);
    expect(wordsFor(index, sounds('ˈaɪ:ts'), ending)).toEqual(['light', 'night', 'lights']);
    expect(wordsFor(index, sounds('ˈaɪ:m'), ending)).toEqual(['time']);
    expect(wordsFor(index, sounds('ˈeɪ', 'i'), ending)).toEqual(['baby', 'lady']);
    expect(wordsFor(index, sounds('ˈeɪ', 'i:t'), ending)).toEqual([]);
  });

  it('leaves out the words being rhymed', () => {
    expect(
      wordsFor(index, sounds('ˈaɪ:t'), { matchEnding: true, exclude: new Set(['night']) }),
    ).toEqual(['light', 'lights']);
  });

  it('puts words stressed on the same syllable first', () => {
    expect(wordsFor(index, sounds('ɪ', 'ˈeɪ'))).toEqual(['delay']);
    expect(wordsFor(index, sounds('ˈeɪ'))).toEqual(['day']);
  });

  it('skips pieces of contractions', () => {
    expect(wordsFor(index, sounds('ɛ'))).toEqual([]);
  });

  it('finds every split that real words can fill, fewest words first', () => {
    // lady night: eɪ i aɪ
    expect(workableSplits(index, sounds('ˈeɪ', 'i', 'ˈaɪ:t'))).toEqual([
      [2, 1],
      [1, 1, 1],
    ]);
    // Matching endings holds every word to its syllable's consonants.
    const ending = { matchEnding: true };
    expect(workableSplits(index, sounds('ˈeɪ', 'i', 'ˈaɪ:m'), ending)).toEqual([
      [2, 1],
      [1, 1, 1],
    ]);
    expect(workableSplits(index, sounds('ˈeɪ:t', 'i', 'ˈaɪ:t'), ending)).toEqual([[2, 1]]);
    expect(workableSplits(index, sounds('ˈeɪ', 'i', 'ˈaɪ:k'), ending)).toEqual([]);
  });
});

describe('the English dictionary', () => {
  let index: RhymeIndex;
  beforeAll(async () => {
    index = await buildRhymeIndex(testLanguage('en_US').words, english);
  }, 30_000);

  it('rhymes "crazy night" like a songwriter would', () => {
    const phrase = [...soundsOf('ˈkɹeɪzi', english), ...soundsOf('ˈnaɪt', english)];
    const options = { matchEnding: true, exclude: new Set(['crazy', 'night']) };
    expect(workableSplits(index, phrase, options)).toContainEqual([2, 1]);
    const [first, last] = piecesOf(phrase, [2, 1]);
    expect(wordsFor(index, first!, options)).toEqual(
      expect.arrayContaining(['lazy', 'hazy', 'maybe']),
    );
    const endings = wordsFor(index, last!, options);
    expect(endings).toEqual(expect.arrayContaining(['light', 'fight', 'bright']));
    expect(endings).not.toContain('time');
    expect(endings).not.toContain('night');
  });

  it('matches the ending of every word, not just the last', () => {
    // "gol·den hour": the first syllable ends in l, so a one-syllable word there must too.
    const phrase = [...soundsOf('ˈɡoʊɫdən', english), ...soundsOf('ˈaʊɝ', english)];
    const [gol] = piecesOf(phrase, [1, 3]);
    const words = wordsFor(index, gol!, { matchEnding: true });
    expect(words).toEqual(expect.arrayContaining(['goal', 'whole', 'roll']));
    expect(words).not.toContain('go');
    expect(wordsFor(index, gol!)).toContain('go');
  });
});
