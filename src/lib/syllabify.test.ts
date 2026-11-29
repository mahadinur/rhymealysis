import { describe, expect, it } from 'vitest';
import { testLanguage } from '../test/languages';
import { pronunciationOf } from './dictionary';
import { splitBySyllables, syllableSounds } from './syllabify';

const split = (code: string, word: string, ipa?: string) => {
  const data = testLanguage(code);
  const transcription = ipa ?? data.words.get(word.toLocaleLowerCase(data.config.locale))!;
  return splitBySyllables(word, pronunciationOf(transcription, data.config.phonology), data);
};

describe('syllableSounds', () => {
  it('shares consonants between syllables, the later half (rounded up) starting the next one', () => {
    const { config } = testLanguage('en_US');
    expect(syllableSounds('ˈɹɪðəm', config)).toEqual([
      ['ɹ', 'ɪ'],
      ['ð', 'ə', 'm'],
    ]);
    expect(syllableSounds('ˈmɑnstɝ', config)).toEqual([
      ['m', 'ɑ', 'n'],
      ['s', 't', 'ɝ'],
    ]);
    // A diphthong is one syllable made of two sounds.
    expect(syllableSounds('aɪˈdiə', config)).toEqual([['a', 'ɪ'], ['d', 'i'], ['ə']]);
  });
});

describe('splitBySyllables', () => {
  it('splits words the English rules give up on', () => {
    expect(split('en_US', 'rhythm')).toEqual(['rhy', 'thm']);
    expect(split('en_US', 'prism')).toEqual(['pri', 'sm']);
  });

  it('splits doubled consonants', () => {
    expect(split('en_US', 'accommodated')).toEqual(['ac', 'com', 'mo', 'da', 'ted']);
    expect(split('fr_FR', 'appareil')).toEqual(['ap', 'pa', 'reil']);
  });

  it("doesn't start a syllable with a silent letter", () => {
    expect(split('de', 'Gesellschaften')).toEqual(['Ge', 'sell', 'schaf', 'ten']);
    expect(split('de', 'feiern')).toEqual(['fei', 'ern']);
  });

  it('keeps letter groups that spell one sound together', () => {
    expect(split('de', 'abklatschen')).toEqual(['ab', 'klat', 'schen']);
    expect(split('fr_FR', 'architecture')).toEqual(['ar', 'chi', 'tec', 'ture']);
    expect(split('es_MX', 'arroyo')).toEqual(['a', 'rro', 'yo']);
    expect(split('es_MX', 'calle')).toEqual(['ca', 'lle']);
  });

  it('keeps the original characters and capitalisation', () => {
    expect(split('es_MX', 'CORAZÓN')).toEqual(['CO', 'RA', 'ZÓN']);
    expect(split('fr_FR', "aujourd'hui")?.join('')).toBe("aujourd'hui");
  });

  it('gives up only when there are fewer letters than syllables', () => {
    expect(split('es_MX', 'x', 'ˈpataka')).toBeNull();
    expect(split('es_MX', 'xyz', 'ˈpataka')).toHaveLength(3);
  });
});
