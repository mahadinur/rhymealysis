/**
 * Splits a written word into one piece per spoken syllable, for any language.
 *
 * 1. The pronunciation is cut into syllables: each vowel sound plus the
 *    consonant sounds around it, sharing consonants between two vowels the
 *    usual way (the later half, rounded up, starts the next syllable:
 *    ɹɪ|ðəm, mɑn|stɝ, ɡɹaɪn|dɪŋ).
 * 2. Every way of cutting the spelling into that many non-empty pieces is
 *    scored by how likely each piece of spelling is to make that syllable's
 *    sounds, using the letter/sound probabilities learned for the language
 *    (see `scripts/build-languages.ts`), and the best one wins:
 *    "rhythm" → rhy|thm, "lonely" → lone|ly, "Abenteuer" → A|ben|teu|er.
 *
 *    A few nudges keep the cuts where a reader expects them: doubled
 *    consonants are split ("ac|com"), a syllable shouldn't start with a silent
 *    letter ("fah|len", "fall|hau", not "fa|hlen", "fal|lhau"), and a letter
 *    group that spells one sound stays together ("lich|ter", not "lic|hter";
 *    Spanish "a|rro|yo").
 *
 * Only a word with fewer letters than syllables can't be split.
 */
import type { Pronunciation } from './dictionary';
import { alignmentScore, readableLetters, SILENT, type AlignmentScore, type G2PModel } from './g2p';
import type { LanguageConfig } from './languages';
import { isVowelChar, parseIpa } from './phonology';

/** Penalty for a syllable whose spelling starts with a silent letter ("a|ccom", "fa|hlen"). */
const SILENT_START = 2;

/**
 * The best log probability of `letters` spelling `tokens`, each letter making
 * 0…maxTake sounds. With `onset`, a silent first letter costs extra.
 */
function spellingScore(
  letters: readonly string[],
  tokens: readonly string[],
  score: AlignmentScore,
  maxTake: number,
  onset: boolean,
): number {
  const m = tokens.length;
  let previous = new Float64Array(m + 1).fill(-Infinity);
  previous[0] = 0;
  letters.forEach((letter, position) => {
    const current = new Float64Array(m + 1).fill(-Infinity);
    for (let j = 0; j <= m; j++) {
      const here = previous[j]!;
      if (here === -Infinity) continue;
      for (let take = 0; take <= maxTake && j + take <= m; take++) {
        const output = take === 0 ? SILENT : tokens.slice(j, j + take).join(' ');
        const silentStart = onset && position === 0 && take === 0 ? SILENT_START : 0;
        const total = here + score(letter, output) - silentStart;
        if (total > current[j + take]!) current[j + take] = total;
      }
    }
    previous = current;
  });
  return previous[m]!;
}

/** The sounds of each syllable: onset consonants, vowel(s), and coda consonants. */
export function syllableSounds(ipa: string, config: Pick<LanguageConfig, 'phonology'>): string[][] {
  const { items, nucleusItems } = parseIpa(ipa, config.phonology);

  const tokens: string[] = [];
  const tokenOfItem = new Map<number, number>();
  items.forEach((item, i) => {
    if (item.type !== 'phone') return;
    tokenOfItem.set(i, tokens.length);
    tokens.push(item.phone.text);
  });

  const nuclei = nucleusItems.map((members) => {
    const indices = members.map((m) => tokenOfItem.get(m)!);
    return { first: Math.min(...indices), last: Math.max(...indices) };
  });
  if (nuclei.length === 0) return [];

  const starts = [0];
  for (let k = 1; k < nuclei.length; k++) {
    const between = nuclei[k]!.first - nuclei[k - 1]!.last - 1;
    starts.push(nuclei[k]!.first - Math.ceil(between / 2));
  }
  starts.push(tokens.length);
  return nuclei.map((_, k) => tokens.slice(starts[k], starts[k + 1]));
}

const GROUP_CUT = -4;
const DOUBLE_CUT = 1.5;
const VOWEL_BREAK = 0.5;
const VOWEL_LETTER = /[aeiouyäöüéèêàâîôûœæ'аеёиоуыэюя]/;

/**
 * How much a cut before letter `i` is preferred (positive) or avoided
 * (negative): cutting through a letter group like "ch" or "sch" is strongly
 * avoided, cutting between doubled consonants ("ac|com") is preferred, and a
 * syllable starting with a vowel sound starts on a vowel letter ("fei|ern").
 */
function cutBonus(
  letters: readonly string[],
  i: number,
  groups: readonly string[],
  nextStartsWithVowel: boolean,
): number {
  for (const group of groups) {
    for (let offset = 1; offset < group.length; offset++) {
      const start = i - offset;
      if (start >= 0 && letters.slice(start, start + group.length).join('') === group) {
        return GROUP_CUT;
      }
    }
  }
  const before = letters[i - 1] ?? '';
  const after = letters[i] ?? '';
  if (before === after && before && !VOWEL_LETTER.test(before)) return DOUBLE_CUT;
  if (nextStartsWithVowel && VOWEL_LETTER.test(before) && VOWEL_LETTER.test(after)) {
    return VOWEL_BREAK;
  }
  return 0;
}

/** Indic viramas (Devanagari ्, Bengali ্, …): they join a consonant to the next one. */
const VIRAMA = /[\u094D\u09CD\u0A4D\u0ACD\u0B4D\u0BCD\u0C4D\u0CCD\u0D4D\u0DCA]/u;
const MARK = /\p{M}/u;

/**
 * Whether a word may be cut before letter `index`: never before a vowel sign
 * or other mark (दि is one unit: द + ि), and never after a virama, which
 * joins its consonant to the next (क्ष).
 */
function canCutBefore(letters: readonly string[], index: number): boolean {
  return !MARK.test(letters[index] ?? '') && !VIRAMA.test(letters[index - 1] ?? '');
}

export function splitBySyllables(
  word: string,
  pronunciation: Pronunciation,
  data: { config: LanguageConfig; g2p: G2PModel },
): string[] | null {
  const syllables = syllableSounds(pronunciation.ipa, data.config);
  const count = syllables.length;
  if (count === 0) return null;
  if (count === 1) return [word];
  if (word.normalize('NFC') !== word) return null;

  const letters = readableLetters(word, data.config.locale);
  const n = letters.length;
  if (n < count) return null;

  const score = alignmentScore(data.g2p);
  const groups = data.config.letterGroups?.split(' ') ?? [];
  const startsWithVowel = syllables.map((sounds) => isVowelChar(sounds[0]?.[0] ?? ''));
  const letterList = letters.map((l) => l.letter);
  const maxTake = data.config.maxSoundsPerLetter ?? 2;
  const chunk = new Map<string, number>();
  const chunkScore = (from: number, to: number, syllable: number) => {
    const key = `${from},${to},${syllable}`;
    let value = chunk.get(key);
    if (value === undefined) {
      const piece = letters.slice(from, to).map((l) => l.letter);
      // Only a syllable that starts with a consonant sound is penalised for a silent first letter.
      const sounds = syllables[syllable]!;
      // (A group like "sch" may spell its sound on a later letter, so it's exempt.)
      const startsWithGroup = groups.some((g) => piece.slice(0, g.length).join('') === g);
      const hasOnset = syllable > 0 && !startsWithVowel[syllable] && !startsWithGroup;
      value = spellingScore(piece, sounds, score, maxTake, hasOnset);
      chunk.set(key, value);
    }
    return value;
  };

  // best[k][i]: best score for spelling the first k syllables with the first i letters.
  const best = Array.from({ length: count + 1 }, () => new Float64Array(n + 1).fill(-Infinity));
  const cut = Array.from({ length: count + 1 }, () => new Int32Array(n + 1).fill(-1));
  best[0]![0] = 0;
  for (let k = 1; k <= count; k++) {
    // Leave at least one letter for each syllable still to come.
    for (let i = k; i <= n - (count - k); i++) {
      for (let from = k - 1; from < i; from++) {
        const before = best[k - 1]![from]!;
        if (before === -Infinity) continue;
        if (k > 1 && !canCutBefore(letterList, from)) continue;
        const bonus = k > 1 ? cutBonus(letterList, from, groups, startsWithVowel[k - 1]!) : 0;
        const total = before + chunkScore(from, i, k - 1) + bonus;
        if (total > best[k]![i]!) {
          best[k]![i] = total;
          cut[k]![i] = from;
        }
      }
    }
  }
  if (best[count]![n] === -Infinity) return null;

  // Walk back to find where each piece starts, then cut the original text there.
  const startLetters: number[] = [];
  for (let k = count, i = n; k > 0; k--) {
    i = cut[k]![i]!;
    startLetters.unshift(i);
  }
  const chars = Array.from(word);
  const starts = startLetters.map((letter, k) => (k === 0 ? 0 : letters[letter]!.index));
  return starts.map((start, k) => chars.slice(start, starts[k + 1] ?? chars.length).join(''));
}
