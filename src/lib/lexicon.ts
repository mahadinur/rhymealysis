/**
 * Everything the analysis needs to know about one language: how to look a word
 * up, how to estimate words that aren't listed, and how to split a written word
 * into syllables.
 */
import {
  keyCandidates,
  lookupEnglish,
  pronunciationOf,
  wordKey,
  type Pronunciation,
  type WordList,
} from './dictionary';
import { lookupArabic, restoreArabicMarks, stripArabicMarks } from './arabic';
import { estimateIpa, type G2PModel } from './g2p';
import type { LanguageConfig } from './languages';
import { splitSpelling as splitEnglishSpelling } from './spelling';
import { splitBySyllables } from './syllabify';

export interface LanguageData {
  config: LanguageConfig;
  words: WordList;
  g2p: G2PModel;
}

export interface Lexicon {
  language: LanguageConfig;
  /** The word's pronunciation from the word list, if it's there. */
  lookup(word: string): Pronunciation | undefined;
  /** A pronunciation predicted from the spelling, for words that aren't listed. */
  estimate(word: string): Pronunciation | undefined;
  /** Splits a written word into one piece per syllable, or null if it can't be lined up. */
  splitSpelling(word: string, pronunciation: Pronunciation): string[] | null;
}

export function createLexicon(data: LanguageData): Lexicon {
  const { config, words, g2p } = data;
  const cache = new Map<string, Pronunciation | null>();

  const arabic = config.script === 'arabic';
  /** The spelling the word list and model use: Arabic without its vowel marks. */
  const bare = (word: string) => (arabic ? stripArabicMarks(word) : word);

  const lookup = (word: string) => {
    const key = wordKey(bare(word), config.locale);
    if (cache.has(key)) return cache.get(key) ?? undefined;

    let ipa: string | undefined;
    if (config.english) ipa = lookupEnglish(words, key);
    else if (arabic) ipa = lookupArabic(words, key);
    else
      ipa = keyCandidates(key)
        .map((k) => words.get(k))
        .find(Boolean);

    const result = ipa === undefined ? null : pronunciationOf(ipa, config.phonology);
    cache.set(key, result);
    return result ?? undefined;
  };

  const estimate = (word: string) => {
    const ipa = estimateIpa(g2p, bare(word), {
      locale: config.locale,
      marksStress: config.marksStress,
    });
    return ipa ? pronunciationOf(ipa, config.phonology, true) : undefined;
  };

  return {
    language: config,
    lookup,
    estimate,
    // English keeps its hand-tuned rules, with the general splitter for words they can't do.
    splitSpelling: (word, pronunciation) => {
      if (config.english) {
        const pieces = splitEnglishSpelling(word, pronunciation.nuclei.length);
        if (pieces) return pieces;
      }
      if (arabic && bare(word) !== word) {
        // Split the bare letters, then give each piece back its vowel marks.
        const pieces = splitBySyllables(bare(word), pronunciation, data);
        return pieces && restoreArabicMarks(word, pieces);
      }
      return splitBySyllables(word, pronunciation, data);
    },
  };
}
