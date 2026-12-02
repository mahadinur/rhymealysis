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

  const lookup = (word: string) => {
    const key = wordKey(word, config.locale);
    if (cache.has(key)) return cache.get(key) ?? undefined;

    let ipa: string | undefined;
    if (config.english) ipa = lookupEnglish(words, key);
    else
      ipa = keyCandidates(key)
        .map((k) => words.get(k))
        .find(Boolean);

    const result = ipa === undefined ? null : pronunciationOf(ipa, config.phonology);
    cache.set(key, result);
    return result ?? undefined;
  };

  const estimate = (word: string) => {
    const ipa = estimateIpa(g2p, word, {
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
      // Chinese: one character, one syllable.
      if (config.han) {
        const chars = Array.from(word);
        return chars.length === pronunciation.nuclei.length ? chars : null;
      }
      if (config.english) {
        const pieces = splitEnglishSpelling(word, pronunciation.nuclei.length);
        if (pieces) return pieces;
      }
      return splitBySyllables(word, pronunciation, data);
    },
  };
}
