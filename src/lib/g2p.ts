/**
 * Letter-to-sound ("grapheme-to-phoneme") estimation for words that aren't in a
 * language's word list: slang, names, made-up words.
 *
 * Each language's model is learned from its own word list by
 * `scripts/build-languages.ts`. For every letter it stores what that letter
 * sounds like given the letters around it, from a wide window (4 letters each
 * side) down to the letter on its own; to predict, each letter uses the widest
 * context the model has a rule for. The model also keeps how likely each letter
 * is to make each sound, which is used to line spellings up with
 * pronunciations (see {@link alignLetters}).
 *
 * Runtime imports must use .ts extensions: the build script runs this file directly with Node.
 */
import { isVowelChar, tokenizeIpa } from './phonology.ts';

/** Context windows from narrowest to widest, as [letters to the left, letters to the right]. */
export const CONTEXT_CHAIN: ReadonlyArray<readonly [left: number, right: number]> = [
  [0, 0],
  [0, 1],
  [1, 1],
  [1, 2],
  [2, 2],
  [2, 3],
  [3, 3],
  [3, 4],
  [4, 4],
];

export interface G2PModel {
  /** Context key → the sounds that letter makes, space-separated; {@link SILENT} for none. */
  rules: ReadonlyMap<string, string>;
  /** letter → sound(s) → log probability, learned while aligning the word list. */
  alignment: ReadonlyMap<string, ReadonlyMap<string, number>>;
}

export const SILENT = '-';
const BOUNDARY = '#';
const PRIMARY = 'ˈ';
const SECONDARY = 'ˌ';
const SYLLABLE = '.';
const ALIGNMENT_SECTION = '#alignment';

// ---------------------------------------------------------------- tokens

/**
 * A transcription as a list of sounds. A stress mark is kept as a prefix on the
 * vowel it applies to ("ˈa"), and a syllable boundary on the sound after it
 * (".k"); tones are sounds of their own.
 */
export function ipaTokens(ipa: string): string[] {
  const tokens: string[] = [];
  let boundary = '';
  let stress = '';
  for (const item of tokenizeIpa(ipa)) {
    if (item.type === 'stress') stress = item.stress === 'primary' ? PRIMARY : SECONDARY;
    else if (item.type === 'boundary') boundary = tokens.length > 0 ? SYLLABLE : '';
    else if (item.type === 'tone') {
      tokens.push(boundary + item.tone);
      boundary = '';
    } else {
      const isVowel = item.phone.kind === 'vowel' || item.phone.syllabic;
      tokens.push(boundary + (isVowel ? stress : '') + item.phone.text);
      boundary = '';
      if (isVowel) stress = '';
    }
  }
  return tokens;
}

/** A token without its stress/boundary prefix. */
export const bareToken = (token: string) => token.replace(/^[.ˈˌ]+/, '');

export const isVowelToken = (token: string) => isVowelChar(bareToken(token)[0] ?? '');

const READABLE = /[\p{L}\p{M}'‘’]/u;

/** A word's characters as the model reads them (lowercase letters, marks, apostrophes), with their positions. */
export function readableLetters(
  word: string,
  locale?: string,
): { letter: string; index: number }[] {
  return Array.from(word).flatMap((char, index) =>
    READABLE.test(char)
      ? [{ letter: char.toLocaleLowerCase(locale).replace(/[‘’]/g, "'"), index }]
      : [],
  );
}

/** The characters of a word that the model reads: lowercase letters, marks and apostrophes. */
export function lettersOf(word: string, locale?: string): string[] {
  return readableLetters(word.normalize('NFC'), locale).map((l) => l.letter);
}

export function contextKey(
  letters: readonly string[],
  index: number,
  left: number,
  right: number,
): string {
  let window = '';
  for (let k = index - left; k <= index + right; k++) window += letters[k] ?? BOUNDARY;
  return `${left}${right}${window}`;
}

// ---------------------------------------------------------------- alignment

export type AlignmentScore = (letter: string, output: string) => number;

/**
 * Lines a word's letters up with its sounds, so each letter makes zero to
 * `maxTake` consecutive sounds (k → silent in "knight", x → /ks/ in "box"),
 * choosing the most likely split. Returns, for each letter, how many sounds it
 * takes, or null if no split works.
 */
export function alignLetters(
  letters: readonly string[],
  tokens: readonly string[],
  score: AlignmentScore,
  maxTake = 2,
): number[] | null {
  const n = letters.length;
  const m = tokens.length;
  if (m > maxTake * n) return null;

  const best = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(-Infinity));
  const back = Array.from({ length: n + 1 }, () => new Int8Array(m + 1));
  best[0]![0] = 0;

  for (let i = 0; i < n; i++) {
    const letter = letters[i]!;
    for (let j = 0; j <= m; j++) {
      const here = best[i]![j]!;
      if (here === -Infinity) continue;
      for (let take = 0; take <= maxTake && j + take <= m; take++) {
        const output =
          take === 0
            ? SILENT
            : tokens
                .slice(j, j + take)
                .map(bareToken)
                .join(' ');
        const total = here + score(letter, output);
        if (total > best[i + 1]![j + take]!) {
          best[i + 1]![j + take] = total;
          back[i + 1]![j + take] = take;
        }
      }
    }
  }
  if (best[n]![m] === -Infinity) return null;

  const takes = new Array<number>(n);
  let j = m;
  for (let i = n; i > 0; i--) {
    takes[i - 1] = back[i]![j]!;
    j -= takes[i - 1]!;
  }
  return takes;
}

/** Scores sounds for {@link alignLetters} using a model's learned letter/sound probabilities. */
export function alignmentScore(model: G2PModel): AlignmentScore {
  return (letter, output) => {
    const known = model.alignment.get(letter)?.get(output);
    if (known !== undefined) return known;
    return output === SILENT ? -6 : output.includes(' ') ? -18 : -12;
  };
}

// ---------------------------------------------------------------- model files

export function parseModel(raw: string): G2PModel {
  const rules = new Map<string, string>();
  const alignment = new Map<string, Map<string, number>>();
  let inAlignment = false;

  for (const line of raw.split('\n')) {
    if (!line) continue;
    if (line === ALIGNMENT_SECTION) {
      inAlignment = true;
      continue;
    }
    if (line.startsWith('#')) continue;
    const [a, b, c] = line.split('\t');
    if (a === undefined || b === undefined) continue;
    if (inAlignment) {
      if (!alignment.has(a)) alignment.set(a, new Map());
      alignment.get(a)!.set(b, Number(c));
    } else {
      rules.set(a, b);
    }
  }
  return { rules, alignment };
}

export function serializeModel(model: G2PModel): string {
  const lines: string[] = [];
  for (const [key, output] of model.rules) lines.push(`${key}\t${output}`);
  lines.push(ALIGNMENT_SECTION);
  for (const [letter, row] of model.alignment) {
    for (const [output, logp] of row) lines.push(`${letter}\t${output}\t${logp.toFixed(2)}`);
  }
  return lines.join('\n') + '\n';
}

// ---------------------------------------------------------------- prediction

/** The sounds each letter makes, using the widest known context. */
export function predictLetters(model: G2PModel, letters: readonly string[]): string[] {
  return letters.map((_, index) => {
    for (let level = CONTEXT_CHAIN.length - 1; level >= 0; level--) {
      const [left, right] = CONTEXT_CHAIN[level]!;
      const output = model.rules.get(contextKey(letters, index, left, right));
      if (output !== undefined) return output;
    }
    return SILENT;
  });
}

const stripStress = (token: string) => token.replace(/[ˈˌ]/g, '');

/** Makes sure a predicted word has exactly one primary stress. */
function normalizeStress(tokens: string[]): string[] {
  const vowels = tokens.flatMap((t, i) => (isVowelToken(t) ? [i] : []));
  if (vowels.length === 0) return tokens;

  const result = [...tokens];
  const primaries = vowels.filter((i) => result[i]!.includes(PRIMARY));
  if (primaries.length === 0) {
    const target = vowels.find((i) => !bareToken(result[i]!).startsWith('ə')) ?? vowels[0]!;
    result[target] = PRIMARY + stripStress(result[target]!);
  }
  for (const i of primaries.slice(1)) result[i] = SECONDARY + stripStress(result[i]!);
  return result;
}

/**
 * Every word has at least one syllable. Words spelled without vowels ("skrrt",
 * "hmm") get one from a syllabic r, l or nasal, or a short "uh".
 */
function ensureVowel(tokens: string[]): string[] {
  if (tokens.length === 0 || tokens.some(isVowelToken)) return tokens;
  const r = tokens.findIndex((t) => bareToken(t) === 'ɹ');
  if (r >= 0) return tokens.map((t, i) => (i === r ? 'ɝ' : t));
  const sonorant = tokens.findIndex((t) => 'ɫlmnŋ'.includes(bareToken(t)));
  const at = sonorant >= 0 ? sonorant : 1;
  return [...tokens.slice(0, at), 'ə', ...tokens.slice(at)];
}

/**
 * Moves each stress mark from its vowel to the start of the syllable, where IPA
 * writes it: z ˈæ n t → ˈz æ n t. The first syllable takes all leading
 * consonants; later ones take half of the consonants before them.
 */
function placeStressMarks(tokens: string[]): string {
  const out = tokens.map(stripStress);
  const marks: Array<[position: number, mark: string]> = [];
  let previousVowel = -1;
  tokens.forEach((token, i) => {
    if (!isVowelToken(token)) return;
    const mark = token.includes(PRIMARY) ? PRIMARY : token.includes(SECONDARY) ? SECONDARY : '';
    if (mark) {
      const consonants = i - previousVowel - 1;
      marks.push([previousVowel < 0 ? 0 : i - Math.ceil(consonants / 2), mark]);
    }
    previousVowel = i;
  });
  for (const [position, mark] of marks.reverse()) out.splice(position, 0, mark);
  return out.join('');
}

export interface EstimateOptions {
  locale?: string;
  /** Give the result exactly one primary stress. */
  marksStress?: boolean;
}

/** Estimates an IPA transcription for any word, or undefined if it has no letters. */
export function estimateIpa(
  model: G2PModel,
  word: string,
  options: EstimateOptions = {},
): string | undefined {
  const letters = lettersOf(word, options.locale);
  if (!letters.some((c) => /\p{L}/u.test(c))) return undefined;

  const outputs = predictLetters(model, letters).filter((output) => output !== SILENT);
  let tokens = ensureVowel(outputs.flatMap((output) => output.split(' ')));
  if (options.marksStress) tokens = normalizeStress(tokens);
  const ipa = options.marksStress ? placeStressMarks(tokens) : tokens.map(stripStress).join('');
  return ipa.replace(/^\./, '') || undefined;
}
