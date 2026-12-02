import { beforeAll, describe, expect, it } from 'vitest';
import { testLanguage } from '../test/languages';
import { languageConfig } from './languages';
import {
  buildRhymeIndex,
  cutsFromSplit,
  piecesOf,
  splitFromCuts,
  wordsFor,
  workableSplits,
  type RhymeIndex,
  type Sound,
} from './rhymeIndex';

const english = languageConfig('en_US');
const sounds = (...vowels: string[]): Sound[] =>
  vowels.map((v) => ({ vowel: v.replace('ˈ', ''), stressed: v.startsWith('ˈ') }));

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
    expect(wordsFor(index, sounds('ˈaɪ'), { coda: 't' })).toEqual(['light', 'night', 'lights']);
    expect(wordsFor(index, sounds('ˈaɪ'), { coda: 'ts' })).toEqual(['light', 'night', 'lights']);
    expect(wordsFor(index, sounds('ˈaɪ'), { coda: 'm' })).toEqual(['time']);
  });

  it('leaves out the words being rhymed', () => {
    expect(wordsFor(index, sounds('ˈaɪ'), { coda: 't', exclude: new Set(['night']) })).toEqual([
      'light',
      'lights',
    ]);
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
    const phrase = sounds('ˈeɪ', 'i', 'ˈaɪ');
    expect(workableSplits(index, phrase)).toEqual([
      [2, 1],
      [1, 1, 1],
    ]);
    expect(workableSplits(index, phrase, { coda: 'm' })).toEqual([
      [2, 1],
      [1, 1, 1],
    ]);
    expect(workableSplits(index, phrase, { coda: 'k' })).toEqual([]);
  });
});

describe('the English dictionary', () => {
  let index: RhymeIndex;
  beforeAll(async () => {
    index = await buildRhymeIndex(testLanguage('en_US').words, english);
  }, 30_000);

  it('rhymes "crazy night" like a songwriter would', () => {
    const phrase = sounds('ˈeɪ', 'i', 'ˈaɪ');
    const options = { coda: 't', exclude: new Set(['crazy', 'night']) };
    expect(workableSplits(index, phrase, options)).toContainEqual([2, 1]);
    const [first, last] = piecesOf(phrase, [2, 1]);
    expect(wordsFor(index, first!)).toEqual(expect.arrayContaining(['lazy', 'hazy', 'maybe']));
    const endings = wordsFor(index, last!, options);
    expect(endings).toEqual(expect.arrayContaining(['light', 'fight', 'bright']));
    expect(endings).not.toContain('time');
    expect(endings).not.toContain('night');
  });
});
