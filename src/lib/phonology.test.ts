import { describe, expect, it } from 'vitest';
import { languageConfig } from './languages';
import { parseIpa, stressedNucleus } from './phonology';

const read = (ipa: string, code = 'en_US') => {
  const { nuclei, coda } = parseIpa(ipa, languageConfig(code).phonology);
  return {
    vowels: nuclei.map((n) => n.vowel),
    stress: nuclei.map((n) => n.stress),
    coda,
  };
};

describe('parseIpa: English', () => {
  it('reads diphthongs as one sound and keeps other vowel pairs apart', () => {
    expect(read('ˈbaʊt').vowels).toEqual(['aʊ']);
    expect(read('aɪˈdiə').vowels).toEqual(['aɪ', 'i', 'ə']); // idea
    expect(read('ˈfaɪɝ').vowels).toEqual(['aɪ', 'ɝ']); // fire
    expect(read('kɹiˈeɪt').vowels).toEqual(['i', 'eɪ']); // create
  });

  it('gives -ing its own sound', () => {
    expect(read('ˈɹoʊɫɪŋ').vowels).toEqual(['oʊ', 'ɪŋ']);
  });

  it('attaches stress marks to the next vowel', () => {
    expect(read('ˌɪntɝˈnæʃənəɫ').stress).toEqual(['secondary', 'none', 'primary', 'none', 'none']);
  });

  it('finds the final consonants', () => {
    expect(read('ˈmaɪnd').coda).toBe('nd');
    expect(read('ˈfɹi').coda).toBe('');
  });
});

describe('parseIpa: other languages', () => {
  it('Spanish: keeps written glides as consonants and joins falling diphthongs', () => {
    expect(read('aðmiˈtjendole', 'es_ES').vowels).toEqual(['a', 'i', 'e', 'o', 'e']);
    expect(read('aluˈðiais', 'es_ES').vowels).toEqual(['a', 'u', 'i', 'ai']);
  });

  it('French: keeps nasal vowels distinct', () => {
    expect(read('abɔ̃kɔ̃t', 'fr_FR').vowels).toEqual(['a', 'ɔ̃', 'ɔ̃']);
  });

  it('German: reads long vowels, marked diphthongs and syllabic consonants', () => {
    expect(read('ˈʃaɪ̯nən', 'de').vowels).toEqual(['aɪ', 'ə']);
    expect(read('ˈaxtl̩', 'de').vowels).toEqual(['a', 'l̩']);
    expect(read('ˈliːbə', 'de').vowels).toEqual(['iː', 'ə']);
  });

  it('reads tones and syllable separators when a transcription has them', () => {
    const { nuclei } = parseIpa('i˥˩ sɯ˥˥', { syllableSeparators: true });
    expect(nuclei).toEqual([
      { vowel: 'i', stress: 'none', tone: '˥˩' },
      { vowel: 'ɯ', stress: 'none', tone: '˥˥' },
    ]);
    expect(parseIpa('e.vã.ˈʒɛ.li.kəs', { syllableSeparators: true }).nuclei).toHaveLength(5);
  });

  it('reads doubled letters as long vowels when told to', () => {
    expect(parseIpa('ˈɑɑkko', { doubleVowelsAreLong: true }).nuclei.map((n) => n.vowel)).toEqual([
      'ɑː',
      'o',
    ]);
  });
});

describe('stressedNucleus', () => {
  it('prefers primary, then secondary, then the first syllable', () => {
    const english = languageConfig('en_US').phonology;
    expect(stressedNucleus(parseIpa('əˈbaʊt', english).nuclei)?.vowel).toBe('aʊ');
    expect(stressedNucleus(parseIpa('kəz').nuclei)?.vowel).toBe('ə');
    expect(stressedNucleus([])).toBeUndefined();
  });
});
