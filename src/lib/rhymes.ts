/**
 * Finds the syllables that actually rhyme with something nearby, as opposed to
 * just containing a vowel sound.
 *
 * Every word gets a *rhyme tail*: its vowels from the last stressed syllable to
 * the end ("shining" → aɪ ɪŋ, "elevator" → eɪ ɝ, "night" → aɪ), and a second one
 * from its main stress when that comes earlier ("petty" → ɛ i, though the word
 * list stresses "ty" lightly too). Two nearby words count as a rhyme when the
 * evidence says it was deliberate:
 *
 * - **Multisyllabic** — the same tail of two or more syllables (grinding / shining).
 * - **Loose multisyllabic** — the same stressed vowel and as many syllables after
 *   it, whose vowels are the same or both weak (golden / rolling, money / summer).
 * - **End rhyme** — the same tail, both words ending their lines (low / own / home).
 * - **Near rhyme** — the same tail on the same or next line, with final consonants
 *   of the same kind: identical (night / light), both nasal (line / mind), both
 *   stops (light / like), or both open (me / free).
 * - **Close internal rhyme** — on the same line, at most five syllables apart, the
 *   same vowels with broadly similar consonants after them (back / cash).
 * - **Stressed-syllable rhyme** — words of different lengths on the same stressed
 *   vowel and the same kind of consonant after it, on the same or next line
 *   (chasing / race, golden / hold).
 * - **Assonance run** — three or more different words on the same stressed vowel
 *   within a line of each other, one of them ending a line (grind / night / tight).
 *
 * Matches are then extended backwards across word boundaries while the vowels
 * keep matching, which picks up multi-word rhymes ("elevator" / "hella later").
 * Common function words (the, it, my…) only count when they end a line, and
 * rhymes never link across a section heading like "[Chorus]".
 *
 * In languages whose word lists don't mark stress (French), the rhyme starts
 * on the syllable the language usually stresses, from {@link RhymeOptions}.
 */
import type { AnalyzedLine, WordToken } from './analyze';
import type { LanguageConfig } from './languages';
import { parseIpa, type PhonologyConfig } from './phonology';

export interface RhymeAnalysis {
  /** Syllables that are part of a rhyme, as keys from {@link syllableKey}. */
  syllables: ReadonlySet<string>;
  /** For each word id, the ids of the words it rhymes with. */
  partners: ReadonlyMap<number, readonly number[]>;
}

/** How far apart (in lines) each kind of rhyme may be. */
export const RHYME_WINDOW = {
  multisyllabic: 4,
  /** Multisyllabic rhymes whose unstressed vowels differ ("golden" / "rolling"). */
  loose: 2,
  endRhyme: 3,
  internal: 1,
} as const;

/** Unstressed vowels listeners barely tell apart in a rhyme ("golden" / "rolling", "money" / "summer"). */
const WEAK_VOWELS = new Set(['ə', 'ɪ', 'i', 'ɝ', 'ɚ', 'ʊ', 'ɪŋ', 'ɐ']);

/** How many syllables apart two words on one line can be to rhyme on their vowels alone. */
const CLOSE_SYLLABLES = 5;

/** Words in a row on the same stressed vowel that count as a rhyme by repetition alone. */
const CHAIN = 3;

/** Longest run of extra syllables a match is extended backwards by. */
const MAX_EXTENSION = 4;

export interface RhymeOptions {
  /** Short grammatical words that only count as rhymes at the end of a line. */
  functionWords?: ReadonlySet<string>;
  /** For finding the consonant after a word's stressed vowel. */
  phonology?: PhonologyConfig;
  /** Where a rhyme starts in a word with no stress marked. */
  unmarkedStress?: 'final' | 'penultimate';
  locale?: string;
}

/** Rhyme settings for a language. */
export function rhymeOptionsFor(language: LanguageConfig): RhymeOptions {
  return {
    functionWords: new Set(language.functionWords?.split(' ') ?? []),
    phonology: language.phonology,
    unmarkedStress: language.unmarkedStress,
    locale: language.locale,
  };
}

export const syllableKey = (wordId: number, syllableIndex: number) => `${wordId}:${syllableIndex}`;

interface Syllable {
  wordId: number;
  index: number;
  line: number;
  section: number;
  vowel: string;
  text: string;
}

interface RhymeUnit {
  wordId: number;
  line: number;
  /** Increases at each section heading; rhymes stay within one section. */
  section: number;
  /** Index into the flat syllable list where the rhyme tail starts. */
  start: number;
  /** Index just past the word's last syllable. */
  end: number;
  key: string;
  /** The tail's vowels. */
  tail: string[];
  length: number;
  text: string;
  coda: string;
  /** The first consonant after the stressed vowel ("chasing" → s, "golden" → l), or "" if none. */
  after: string;
  lineFinal: boolean;
}

const lowercase = (text: string, locale?: string) =>
  text.toLocaleLowerCase(locale).replace(/[‘’]/g, "'");
const normalize = (text: string, locale?: string) =>
  lowercase(text, locale).replace(/^'+|'+$/g, '');

/** A word's final consonants, ignoring a final s/z so plurals still match ("lights" / "night"). */
export const rhymeCoda = (coda: string) => (coda.length > 1 ? coda.replace(/[sz]$/, '') : coda);

/** The first consonant after nucleus `index` of a transcription, or "" if a vowel or the end comes first. */
function consonantAfter(ipa: string, index: number, phonology: PhonologyConfig = {}): string {
  const { items, nucleusItems } = parseIpa(ipa, phonology);
  const last = nucleusItems[index]?.at(-1);
  if (last === undefined) return '';
  for (const item of items.slice(last + 1)) {
    if (item.type !== 'phone') continue;
    return item.phone.kind === 'consonant' && !item.phone.syllabic ? item.phone.base : '';
  }
  return '';
}

function collect(lines: readonly AnalyzedLine[], options: RhymeOptions) {
  const functionWords = options.functionWords ?? new Set<string>();
  const syllables: Syllable[] = [];
  const units: RhymeUnit[] = [];

  let section = 0;

  lines.forEach((line, lineIndex) => {
    if (line[0]?.kind === 'heading') {
      section++;
      return;
    }
    const words = line.filter((t): t is WordToken => t.kind === 'word');
    const lastWordId = words.at(-1)?.id;

    for (const word of words) {
      const nuclei = word.pronunciation?.nuclei ?? [];
      if (nuclei.length === 0) continue;

      const text = normalize(word.text, options.locale);
      const base = syllables.length;
      nuclei.forEach((n, index) =>
        syllables.push({ wordId: word.id, index, line: lineIndex, section, vowel: n.vowel, text }),
      );

      const lineFinal = word.id === lastWordId;
      const isFunctionWord =
        functionWords.has(text) || functionWords.has(lowercase(word.text, options.locale));
      if (isFunctionWord && !lineFinal) continue;

      // Where the word's rhyme can start: its last stressed syllable ("e·le·VA·tor"
      // → eɪ ɝ, matching "later"), and also its main stress if that's earlier
      // ("PE·tty", which the word list gives a light stress on "ty": ɛ i, matching "ready").
      const last = nuclei.findLastIndex((n) => n.stress !== 'none');
      const main = nuclei.findIndex((n) => n.stress === 'primary');
      const starts =
        last >= 0
          ? [...new Set([last, main >= 0 ? main : last])]
          : [Math.max(0, nuclei.length - (options.unmarkedStress === 'penultimate' ? 2 : 1))];

      for (const stressed of starts) {
        const tail = nuclei.slice(stressed).map((n) => n.vowel);
        // A lone unstressed "uh" isn't a rhyme. (A stressed one is: English writes
        // the vowel of "love" and "blood" as ə too.)
        if (last < 0 && tail.every((v) => v === 'ə')) continue;

        units.push({
          wordId: word.id,
          line: lineIndex,
          section,
          start: base + stressed,
          end: base + nuclei.length,
          key: tail.join(' '),
          tail,
          after: consonantAfter(word.pronunciation!.ipa, stressed, options.phonology),
          length: tail.length,
          text,
          coda: rhymeCoda(word.pronunciation?.coda ?? ''),
          lineFinal,
        });
      }
    }
  });

  return { syllables, units };
}

const CONSONANT_CLASSES: ReadonlyArray<[name: string, sounds: string]> = [
  ['nasal', 'mnŋɲɱ'],
  ['stop', 'ptkbdɡgʔcɟ'], // also covers affricates like tʃ and dʒ, which start with t and d
  ['fricative', 'fvθðszʃʒhxɣχçʝβɸ'],
  ['liquid', 'ɫɹlrɾʀʁʎ'], // includes French and German r
  ['glide', 'jwɥ'],
];

/** The kind of sound a word ends on, judged by the first consonant after its last vowel. */
function codaClass(coda: string): string {
  const first = coda[0];
  if (first === undefined) return 'open';
  return CONSONANT_CLASSES.find(([, sounds]) => sounds.includes(first))?.[0] ?? first;
}

/** Same stressed vowel and as many syllables after it, whose vowels are equal or both weak. */
function looseTail(a: RhymeUnit, b: RhymeUnit): boolean {
  if (a.length !== b.length || a.tail[0] !== b.tail[0]) return false;
  return a.tail.every(
    (v, i) => i === 0 || v === b.tail[i] || (WEAK_VOWELS.has(v) && WEAK_VOWELS.has(b.tail[i]!)),
  );
}

/**
 * How two words rhyme: on their whole tails ("night" / "light", "golden" /
 * "rolling"), on just their stressed syllables ("chasing" / "race"), or not at all.
 */
function match(a: RhymeUnit, b: RhymeUnit): 'tail' | 'stressed' | null {
  if (a.text === b.text) return null; // repeating a word isn't rhyming
  const distance = Math.abs(b.line - a.line);
  if (a.key === b.key && isRhyme(a, b)) return 'tail';
  if (a.length >= 2 && looseTail(a, b) && distance <= RHYME_WINDOW.loose) return 'tail';
  // Close together on one line on the same vowels, followed by broadly similar
  // consonants: "back with the cash", "time … find". The commonest internal rhyme.
  if (
    distance === 0 &&
    looseTail(a, b) &&
    Math.abs(b.start - a.start) <= CLOSE_SYLLABLES &&
    broadClass(a.after) === broadClass(b.after)
  ) {
    return 'tail';
  }
  // Words of different lengths on the same stressed vowel, followed by the same
  // kind of consonant (or none): "chasing" / "race", "golden" / "hold".
  if (
    a.length !== b.length &&
    a.tail[0] === b.tail[0] &&
    distance <= RHYME_WINDOW.internal &&
    codaClass(a.after) === codaClass(b.after)
  ) {
    return 'stressed';
  }
  return null;
}

/** Hard (stops, fricatives), soft (nasals, liquids, glides) or no consonant at all. */
function broadClass(consonant: string): string {
  const kind = codaClass(consonant);
  if (kind === 'stop' || kind === 'fricative') return 'hard';
  if (kind === 'nasal' || kind === 'liquid' || kind === 'glide') return 'soft';
  return kind;
}

function isRhyme(a: RhymeUnit, b: RhymeUnit): boolean {
  const distance = Math.abs(b.line - a.line);
  if (a.length >= 2) return distance <= RHYME_WINDOW.multisyllabic;
  if (a.lineFinal && b.lineFinal && distance <= RHYME_WINDOW.endRhyme) return true;
  if (distance > RHYME_WINDOW.internal) return false;
  return a.coda === b.coda || codaClass(a.coda) === codaClass(b.coda);
}

export function findRhymes(
  lines: readonly AnalyzedLine[],
  options: RhymeOptions = {},
): RhymeAnalysis {
  const { syllables, units } = collect(lines, options);
  const marked = new Set<string>();
  const partners = new Map<number, Set<number>>();

  const mark = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      const s = syllables[i];
      if (s) marked.add(syllableKey(s.wordId, s.index));
    }
  };

  const link = (a: number, b: number) => {
    if (!partners.has(a)) partners.set(a, new Set());
    partners.get(a)!.add(b);
  };

  for (let i = 0; i < units.length; i++) {
    const a = units[i]!;
    for (let j = i + 1; j < units.length; j++) {
      const b = units[j]!;
      if (b.line - a.line > RHYME_WINDOW.multisyllabic || b.section !== a.section) break;
      const how = match(a, b);
      if (!how) continue;

      link(a.wordId, b.wordId);
      link(b.wordId, a.wordId);
      if (how === 'stressed') {
        mark(a.start, a.start + 1);
        mark(b.start, b.start + 1);
        continue;
      }
      mark(a.start, a.end);
      mark(b.start, b.end);

      // Extend backwards while the vowels keep matching: "hella | later" ~ "ele | vator".
      let x = a.start - 1;
      let y = b.start - 1;
      let matched = 0;
      let kept = 0;
      while (
        matched < MAX_EXTENSION &&
        x >= 0 &&
        y >= a.end &&
        syllables[x]!.line === a.line &&
        syllables[y]!.line === b.line &&
        syllables[x]!.vowel === syllables[y]!.vowel &&
        syllables[x]!.text !== syllables[y]!.text // "are blue" / "are you": the repeat isn't the rhyme
      ) {
        matched++;
        // Only keep the extension up to its last non-schwa match, so "a night" /
        // "the light" doesn't drag in the articles.
        if (syllables[x]!.vowel !== 'ə') kept = matched;
        x--;
        y--;
      }
      if (kept > 0) {
        mark(a.start - kept, a.start);
        mark(b.start - kept, b.start);
      }
    }
  }

  // Assonance runs: three or more different words close together on the same
  // stressed vowel, at least one of them ending a line, rhyme by repetition,
  // whatever follows the vowel ("grind … night / tight … sight").
  for (const a of units) {
    const run = units.filter(
      (b) =>
        b.section === a.section &&
        Math.abs(b.line - a.line) <= RHYME_WINDOW.internal &&
        b.tail[0] === a.tail[0] &&
        b.text !== a.text,
    );
    if (new Set(run.map((b) => b.text)).size < CHAIN - 1) continue;
    if (!a.lineFinal && !run.some((b) => b.lineFinal)) continue;
    mark(a.start, a.start + 1);
    for (const b of run) link(a.wordId, b.wordId);
  }

  return {
    syllables: marked,
    partners: new Map([...partners].map(([id, set]) => [id, [...set]])),
  };
}
