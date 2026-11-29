import { parseIpa, type Nucleus, type PhonologyConfig } from './phonology';

export interface Pronunciation {
  /** IPA transcription without slashes, e.g. `ˈɹaɪm`. */
  ipa: string;
  nuclei: Nucleus[];
  /** Consonants after the last vowel, e.g. "nd" in "mind". */
  coda: string;
  /** True when the word isn't in the word list and this was predicted from its spelling. */
  estimated?: boolean;
}

/** word (lowercase) → IPA transcription. Pronunciations are only worked out when a word is used. */
export type WordList = ReadonlyMap<string, string>;

/** Parses a word list file: one `word<TAB>ipa` per line. */
export function parseWordList(raw: string): Map<string, string> {
  const words = new Map<string, string>();
  for (const line of raw.split('\n')) {
    const tab = line.indexOf('\t');
    if (tab <= 0) continue;
    const word = line.slice(0, tab);
    if (!words.has(word)) words.set(word, line.slice(tab + 1).replace(/\r$/, ''));
  }
  return words;
}

export function pronunciationOf(
  ipa: string,
  phonology: PhonologyConfig,
  estimated = false,
): Pronunciation {
  const { nuclei, coda } = parseIpa(ipa, phonology);
  return estimated ? { ipa, nuclei, coda, estimated } : { ipa, nuclei, coda };
}

/** Lowercases a word the way the word lists store it, with straight apostrophes. */
export function wordKey(word: string, locale?: string): string {
  return word.normalize('NFC').toLocaleLowerCase(locale).replace(/[‘’]/g, "'");
}

/** The ways a word might appear in the list: as written, and without quote marks around it. */
export function keyCandidates(key: string): string[] {
  const trimmedEnd = key.replace(/'+$/, '');
  return [...new Set([key, trimmedEnd, key.replace(/^'+/, ''), trimmedEnd.replace(/^'+/, '')])];
}

// ---------------------------------------------------------------- English extras

/**
 * Words whose first entry is the careful, stressed form, but which are almost
 * always said with their weak form in running speech.
 */
const ENGLISH_WEAK_FORMS: Readonly<Record<string, string>> = { a: 'ə' };

/** Contraction and possessive endings that don't add a syllable, with their sound. */
const ENGLISH_CLITICS: ReadonlyArray<[suffix: string, ipa: string]> = [
  ["'s", 'z'],
  ["'d", 'd'],
  ["'ll", 'ɫ'],
  ["'re", 'ɹ'],
  ["'ve", 'v'],
];

/**
 * Finds an English word, tolerating the spellings lyrics actually use:
 * contractions and possessives missing from the list ("rhyme's"), and dropped
 * g's ("rollin'" is read as "rolling" with an -in ending).
 */
export function lookupEnglish(words: WordList, key: string): string | undefined {
  const plain = keyCandidates(key).at(-1)!;
  if (ENGLISH_WEAK_FORMS[plain]) return ENGLISH_WEAK_FORMS[plain];

  for (const candidate of keyCandidates(key)) {
    const found = words.get(candidate);
    if (found) return found;
  }

  for (const [suffix, sound] of ENGLISH_CLITICS) {
    if (!plain.endsWith(suffix)) continue;
    const base = words.get(plain.slice(0, -suffix.length));
    if (base) return base + sound;
  }

  if (/in'?$/.test(key)) {
    const full = words.get(plain.replace(/in$/, 'ing'));
    if (full?.endsWith('ɪŋ')) return full.replace(/ɪŋ$/, 'ɪn');
  }

  return undefined;
}
