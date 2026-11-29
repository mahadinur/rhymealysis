import { describe, expect, it } from 'vitest';
import { testLanguage } from '../test/languages';
import { pronunciationOf } from './dictionary';
import {
  alignLetters,
  alignmentScore,
  contextKey,
  estimateIpa,
  ipaTokens,
  lettersOf,
  predictLetters,
  type G2PModel,
} from './g2p';

const { g2p: model, config } = testLanguage('en_US');
const estimate = (word: string) =>
  estimateIpa(model, word, { locale: config.locale, marksStress: config.marksStress });
const vowelsOf = (word: string) =>
  pronunciationOf(estimate(word) ?? '', config.phonology).nuclei.map((n) => n.vowel);

describe('ipaTokens', () => {
  it('splits sounds, keeping stress on its vowel and syllable breaks on the sound after them', () => {
    expect(ipaTokens('ˈbaʊt')).toEqual(['b', 'ˈa', 'ʊ', 't']);
    expect(ipaTokens('ˈt͡ʃɝt͡ʃ')).toEqual(['t͡ʃ', 'ˈɝ', 't͡ʃ']);
    expect(ipaTokens('a.ˈba')).toEqual(['a', '.b', 'ˈa']);
    expect(ipaTokens('ma˧˥')).toEqual(['m', 'a', '˧˥']);
  });
});

describe('lettersOf', () => {
  it('lowercases and keeps letters, accents and apostrophes', () => {
    expect(lettersOf('Ça’va-Bien!', 'fr')).toEqual(['ç', 'a', "'", 'v', 'a', 'b', 'i', 'e', 'n']);
  });
});

describe('contextKey', () => {
  it('pads the window with word boundaries', () => {
    expect(contextKey(['c', 'a', 't'], 0, 1, 2)).toBe('12#cat');
    expect(contextKey(['c', 'a', 't'], 2, 2, 1)).toBe('21cat#');
  });
});

describe('predictLetters', () => {
  it('backs off to narrower context when the wide one is unknown', () => {
    const tiny: G2PModel = {
      rules: new Map([
        ['00a', 'æ'],
        ['01ae', 'ˈeɪ'],
        ['00e', '-'],
      ]),
      alignment: new Map(),
    };
    expect(predictLetters(tiny, ['a', 'e'])).toEqual(['ˈeɪ', '-']);
    expect(predictLetters(tiny, ['a'])).toEqual(['æ']);
    expect(predictLetters(tiny, ['q'])).toEqual(['-']);
  });
});

describe('alignLetters', () => {
  it('matches letters to the sounds they spell', () => {
    const tokens = ['n', 'ˈa', 'ɪ', 't'];
    const takes = alignLetters(Array.from('knight'), tokens, alignmentScore(model));
    expect(takes).toEqual([0, 1, 2, 0, 0, 1]); // k silent, i → aɪ, gh silent
    expect(alignLetters(['a'], ['a', 'b', 'c'], alignmentScore(model))).toBeNull();
  });
});

describe('estimateIpa with the trained English model', () => {
  it('pronounces slang and made-up words plausibly', () => {
    expect(vowelsOf('shmoney')).toEqual(['ə', 'i']); // like "money"
    expect(vowelsOf('drippin')).toEqual(['ɪ', 'ɪ']);
    expect(vowelsOf('finna')).toEqual(['ɪ', 'ə']);
    expect(vowelsOf('zanting')).toEqual(['æ', 'ɪŋ']);
    expect(vowelsOf('yeet')).toEqual(['i']);
  });

  it('gives vowel-less spellings a syllable', () => {
    expect(vowelsOf('skrrt')).toEqual(['ɝ']);
    expect(vowelsOf('hmm')).toHaveLength(1);
  });

  it('marks exactly one primary stress, at the start of its syllable', () => {
    for (const word of ['glorpington', 'shmoney', 'brimbleton', 'zanting', 'a']) {
      expect(estimate(word)!.match(/ˈ/g), word).toHaveLength(1);
    }
    expect(estimate('zanting')).toBe('ˈzæntɪŋ');
  });

  it('returns undefined when there are no letters to read', () => {
    expect(estimate('')).toBeUndefined();
    expect(estimate("'")).toBeUndefined();
  });
});

describe('estimateIpa in other languages', () => {
  it('reads regular spellings', () => {
    const spanish = testLanguage('es_MX');
    const ipa = estimateIpa(spanish.g2p, 'flamenquito', { locale: 'es-MX', marksStress: true })!;
    const vowels = pronunciationOf(ipa, spanish.config.phonology).nuclei.map((n) => n.vowel);
    expect(vowels).toEqual(['a', 'e', 'i', 'o']);
  });
});
