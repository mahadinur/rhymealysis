/**
 * Finds the syllables that actually rhyme with something nearby, as opposed to
 * just containing a vowel sound.
 *
 * Every word gets a *rhyme tail*: its vowels from the last stressed syllable to
 * the end ("shining" → aɪ ɪŋ, "elevator" → eɪ ɝ, "night" → aɪ). Two nearby
 * words with the same tail are counted as a rhyme when the evidence says it
 * was deliberate:
 *
 * - **Multisyllabic** — the shared tail is two or more syllables (grinding / shining).
 * - **End rhyme** — both words end their lines (low / own / home / chrome).
 * - **Near rhyme** — on the same or next line, with final consonants of the same kind:
 *   identical (night / light), both nasal (line / mind), both stops (light / like),
 *   or both open (me / free).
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

export interface RhymeAnalysis {
  /** Syllables that are part of a rhyme, as keys from {@link syllableKey}. */
  syllables: ReadonlySet<string>;
  /** For each word id, the ids of the words it rhymes with. */
  partners: ReadonlyMap<number, readonly number[]>;
}

/** How far apart (in lines) each kind of rhyme may be. */
export const RHYME_WINDOW = {
  multisyllabic: 4,
  endRhyme: 3,
  internal: 1,
} as const;

/** Longest run of extra syllables a match is extended backwards by. */
const MAX_EXTENSION = 4;

export interface RhymeOptions {
  /** Short grammatical words that only count as rhymes at the end of a line. */
  functionWords?: ReadonlySet<string>;
  /** Where a rhyme starts in a word with no stress marked. */
  unmarkedStress?: 'final' | 'penultimate';
  locale?: string;
}

/** Rhyme settings for a language. */
export function rhymeOptionsFor(language: LanguageConfig): RhymeOptions {
  return {
    functionWords: new Set(language.functionWords?.split(' ') ?? []),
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
  length: number;
  text: string;
  coda: string;
  lineFinal: boolean;
}

const lowercase = (text: string, locale?: string) =>
  text.toLocaleLowerCase(locale).replace(/[‘’]/g, "'");
const normalize = (text: string, locale?: string) =>
  lowercase(text, locale).replace(/^'+|'+$/g, '');

/** A word's final consonants, ignoring a final s/z so plurals still match ("lights" / "night"). */
export const rhymeCoda = (coda: string) => (coda.length > 1 ? coda.replace(/[sz]$/, '') : coda);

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

      const marked = nuclei.findLastIndex((n) => n.stress !== 'none');
      const stressed =
        marked >= 0
          ? marked
          : Math.max(0, nuclei.length - (options.unmarkedStress === 'penultimate' ? 2 : 1));
      const tail = nuclei.slice(stressed).map((n) => n.vowel);
      if (tail.every((v) => v === 'ə')) continue; // a lone "uh" isn't a rhyme

      const lineFinal = word.id === lastWordId;
      const isFunctionWord =
        functionWords.has(text) || functionWords.has(lowercase(word.text, options.locale));
      if (isFunctionWord && !lineFinal) continue;

      units.push({
        wordId: word.id,
        line: lineIndex,
        section,
        start: base + stressed,
        end: base + nuclei.length,
        key: tail.join(' '),
        length: tail.length,
        text,
        coda: rhymeCoda(word.pronunciation?.coda ?? ''),
        lineFinal,
      });
    }
  });

  return { syllables, units };
}

/** Same tail, different word: repeating a word isn't rhyming. */
const sameTail = (a: RhymeUnit, b: RhymeUnit) => a.key === b.key && a.text !== b.text;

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
      if (!sameTail(a, b) || !isRhyme(a, b)) continue;

      mark(a.start, a.end);
      mark(b.start, b.end);
      link(a.wordId, b.wordId);
      link(b.wordId, a.wordId);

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

  return {
    syllables: marked,
    partners: new Map([...partners].map(([id, set]) => [id, [...set]])),
  };
}
