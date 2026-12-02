/**
 * Builds Rhymealysis's per-language data from ipa-dict
 * (https://github.com/open-dict-data/ipa-dict):
 *
 *   npm run build:languages -- <source folder…> [language codes…] [--vowels-only]
 *
 * Each language's word list is looked for in the source folders: ipa-dict's
 * data folder has `<code>.txt` for most languages; Russian, Polish, Hindi,
 * Bengali, Tamil and Tagalog come from WikiPron (`rus_cyrl_narrow.tsv`, `pol_latn_broad.tsv`,
 * `hin_deva_broad.tsv`, `ben_beng_dhaka_broad.tsv`, `tam_taml_broad.tsv`, `tgl_latn_broad.tsv`, from
 * https://github.com/CUNY-CL/wikipron/tree/master/data/scrape/tsv).
 *
 * For each language it writes, into public/lang:
 *   <code>.dict.txt.gz  the word list (word<TAB>IPA, first pronunciation only)
 *   <code>.g2p.txt.gz   a letter-to-sound model for words not in the list
 * and records the language's vowel sounds, example words and the model's
 * measured accuracy in src/data/languages.json.
 *
 * Training the letter-to-sound model:
 * 1. Align: work out which letters made which sounds in every word (each letter
 *    makes zero to a few sounds), by hard expectation-maximisation.
 * 2. Count: for each letter and each context window, how often each sound occurs.
 * 3. Prune: keep a rule only if it predicts something different from the
 *    narrower windows below it.
 * 4. Evaluate on words held out of training.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  CONTEXT_CHAIN,
  SILENT,
  alignLetters,
  bareToken,
  contextKey,
  estimateIpa,
  ipaTokens,
  lettersOf,
  serializeModel,
  type G2PModel,
} from '../src/lib/g2p.ts';
import { LANGUAGES, type LanguageConfig } from '../src/lib/languages.ts';
import { isVowelChar, parseIpa } from '../src/lib/phonology.ts';

const ROOT = new URL('..', import.meta.url).pathname;
const OUTPUT_DIR = join(ROOT, 'public/lang');
const MANIFEST = join(ROOT, 'src/data/languages.json');

const MAX_TRAINING_WORDS = 120_000;
const HELD_OUT_PERCENT = 2;
const MAX_HELD_OUT = 2_500;
const EM_ITERATIONS = 4;
const MAX_LEGEND_VOWELS = 32;

interface Entry {
  word: string;
  ipa: string;
}

export interface LanguageManifest {
  code: string;
  words: number;
  vowels: { key: string; example: string; share: number }[];
  accuracy: Record<string, string>;
}

// ---------------------------------------------------------------- reading

type WikiPronSource = NonNullable<LanguageConfig['source']>;

/**
 * Where the stress is in a WikiPron transcription that doesn't mark it, using
 * vowel reduction: in Russian only a stressed syllable keeps a full vowel
 * (лю́бовь lʲʊbofʲ: ʊ is reduced, o is full). Returns the index of the stressed
 * vowel's character, -1 if there's none, plus how many candidates there were.
 */
function findStress(ipa: string, source: WikiPronSource): { index: number; candidates: number } {
  const chars = Array.from(ipa);
  let candidates = chars.flatMap((c, i) => (source.stressedVowels!.includes(c) ? [i] : []));

  // A final е keeps its full sound unstressed (здра́вствуйте zdrastvʊjtʲe).
  const last = candidates.at(-1);
  const isFinal = (i: number) => !chars.slice(i + 1).some((c) => isVowelChar(c));
  if (candidates.length > 1 && last !== undefined && isFinal(last)) {
    if (source.unreliableFinal?.includes(chars[last]!)) candidates = candidates.slice(0, -1);
  }
  // Some full-looking vowels also turn up unstressed (ю after й: обува́юсь ɐbʊvajʉsʲ).
  const reliable = candidates.filter((i) => !source.unreliable?.includes(chars[i]!));
  if (reliable.length > 0 && reliable.length < candidates.length) candidates = reliable;

  // Still several (compound words, unreduced transcriptions): the main stress is usually last.
  return { index: candidates.at(-1) ?? -1, candidates: candidates.length };
}

function markStress(ipa: string, source: WikiPronSource): string {
  const { index } = findStress(ipa, source);
  if (index < 0) return ipa;
  const chars = Array.from(ipa);
  chars.splice(index, 0, 'ˈ');
  return chars.join('');
}

/**
 * WikiPron lists several transcriptions for many words, in alphabetical order,
 * so dialect forms often come first. Pick the standard one: the clearest stress
 * (fewest full vowels), then the fullest form, then the most typical sounds
 * (хорошо́: xərɐʂo, not xɐrɐʃɔ).
 */
function chooseTranscription(
  variants: readonly string[],
  source: WikiPronSource,
  soundFrequency: ReadonlyMap<string, number>,
): string {
  const typicality = (ipa: string) => {
    const chars = Array.from(ipa);
    return chars.reduce((sum, c) => sum + Math.log(soundFrequency.get(c) ?? 1), 0) / chars.length;
  };
  const syllables = (ipa: string) => Array.from(ipa).filter((c) => isVowelChar(c)).length;
  return variants.reduce((best, ipa) => {
    const a = findStress(ipa, source).candidates || Infinity;
    const b = findStress(best, source).candidates || Infinity;
    if (a !== b) return a < b ? ipa : best;
    // Casual speech drops syllables (де́вушка → "девшка"); prefer the full form.
    if (syllables(ipa) !== syllables(best)) return syllables(ipa) > syllables(best) ? ipa : best;
    return typicality(ipa) > typicality(best) ? ipa : best;
  });
}

/**
 * For WikiPron lists without stress to go by (Polish): avoid variants ending in
 * `avoidFinal`, then prefer ones with more of `prefer`, then the most typical sounds.
 */
function choosePlainVariant(
  variants: readonly string[],
  source: WikiPronSource,
  soundFrequency: ReadonlyMap<string, number>,
): string {
  const { avoidFinal, prefer } = source.variants ?? {};
  const score = (ipa: string): number[] => {
    const chars = Array.from(ipa);
    const typicality =
      chars.reduce((sum, c) => sum + Math.log(soundFrequency.get(c) ?? 1), 0) / chars.length;
    return [
      avoidFinal && ipa.endsWith(avoidFinal) ? 1 : 0,
      prefer ? -ipa.split(prefer).length : 0,
      -typicality,
    ];
  };
  const better = (a: number[], b: number[]) => {
    const i = a.findIndex((x, k) => x !== b[k]);
    return i >= 0 && a[i]! < b[i]!;
  };
  return variants.reduce((best, ipa) => (better(score(ipa), score(best)) ? ipa : best));
}

/** A WikiPron transcription ("lʲ ʊ b o fʲ": spaces separate sounds) as one string. */
function wikipronIpa(text: string, source: WikiPronSource): string {
  return text
    .replace(/⁽[^⁾]*⁾/g, '') // ⁽ʲ⁾ marks an optional sound
    .split(/\s+/)
    .flatMap((sound) => (source.replace?.[sound] ?? sound).split(' '))
    .join('');
}

function readWordList(path: string, language: LanguageConfig): Entry[] {
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  const variants = new Map<string, string[]>();
  const soundFrequency = new Map<string, number>();
  const wikipron = language.source?.format === 'wikipron' ? language.source : undefined;

  for (const line of lines) {
    const tab = line.indexOf('\t');
    if (tab <= 0) continue;
    const word = line.slice(0, tab).normalize('NFC').toLocaleLowerCase(language.locale);
    if (/\s/.test(word)) continue;

    const ipa = wikipron
      ? wikipronIpa(line.slice(tab + 1), wikipron)
      : line
          .slice(tab + 1)
          .split(/\/\s*,\s*\//)[0]!
          .replace(/^\s*\/|\/\s*$/g, '')
          .trim();
    if (!ipa) continue;
    if (wikipron) for (const c of ipa) soundFrequency.set(c, (soundFrequency.get(c) ?? 0) + 1);
    const list = variants.get(word) ?? [];
    variants.set(word, list);
    if (!list.includes(ipa)) list.push(ipa);
  }

  const entries: Entry[] = [];
  const seen = new Set<string>();
  const add = (word: string, ipa: string) => {
    if (seen.has(word)) return;
    seen.add(word);
    entries.push({ word, ipa });
  };
  for (const [word, list] of variants) {
    let ipa = list[0]!;
    if (wikipron?.stressedVowels) {
      ipa = markStress(chooseTranscription(list, wikipron, soundFrequency), wikipron);
    } else if (wikipron && list.length > 1) {
      ipa = choosePlainVariant(list, wikipron, soundFrequency);
    }
    add(word, ipa);
    // Russian ё is usually written е; make the word findable both ways.
    if (word.includes('ё')) add(word.replaceAll('ё', 'е'), ipa);
  }
  return entries;
}

// ---------------------------------------------------------------- Chinese

const HAN_WORD = /^\p{Script=Han}+$/u;

/**
 * Reads a Chinese ipa-dict list (word<TAB>/syl syl/, /syl syl/…). Chinese has no
 * spelling-to-sound rules to learn: every character is in the list, and the app
 * reads unknown text character by character. So this picks each character's
 * usual reading instead: of a character's listed readings, the one it has most
 * often inside longer words (还 hái, not huán; 都 dōu, not dū). Characters that
 * only appear inside longer words get their reading from those.
 */
function readHanWordList(path: string, language: LanguageConfig): Entry[] {
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  const words: { word: string; readings: string[] }[] = [];
  const counts = new Map<string, Map<string, number>>();

  for (const line of lines) {
    const tab = line.indexOf('\t');
    if (tab <= 0) continue;
    const word = line.slice(0, tab).normalize('NFC');
    if (!HAN_WORD.test(word)) continue; // proverbs with punctuation, mixed words
    const readings = line
      .slice(tab + 1)
      .split(/\/\s*,\s*\//)
      .map((r) => r.replace(/^\s*\/|\/\s*$/g, '').trim())
      .filter(Boolean);
    if (readings.length === 0) continue;
    words.push({ word, readings });

    const chars = Array.from(word);
    const syllables = readings[0]!.split(' ');
    if (chars.length < 2 || syllables.length !== chars.length) continue;
    chars.forEach((char, i) => {
      const row = counts.get(char) ?? new Map<string, number>();
      counts.set(char, row);
      row.set(syllables[i]!, (row.get(syllables[i]!) ?? 0) + 1);
    });
  }

  const pinned = language.source?.readings ?? {};
  const usual = (char: string, readings: readonly string[]) => {
    if (pinned[char]) return pinned[char];
    const row = counts.get(char);
    if (!row) return readings[0];
    return readings.reduce((best, r) => ((row.get(r) ?? 0) > (row.get(best) ?? 0) ? r : best));
  };

  const entries: Entry[] = [];
  const seen = new Set<string>();
  for (const { word, readings } of words) {
    if (seen.has(word)) continue;
    seen.add(word);
    const single = Array.from(word).length === 1;
    entries.push({ word, ipa: single ? usual(word, readings)! : readings[0]! });
  }
  for (const [char, row] of counts) {
    if (seen.has(char)) continue;
    entries.push({ word: char, ipa: usual(char, [...row.keys()])! });
  }
  return entries;
}

/**
 * How well reading character by character works, measured on words of two or
 * more characters: the app falls back to this for text that isn't a listed word.
 */
function hanAccuracy(entries: Entry[], language: LanguageConfig) {
  const single = new Map(
    entries.filter((e) => Array.from(e.word).length === 1).map((e) => [e.word, e.ipa]),
  );
  const tested = entries
    .filter((e) => Array.from(e.word).length > 1 && bucket(e.word) < HELD_OUT_PERCENT)
    .slice(0, MAX_HELD_OUT);
  let syllables = 0;
  let vowels = 0;
  let lastVowel = 0;
  for (const { word, ipa } of tested) {
    const predicted = Array.from(word)
      .map((c) => single.get(c) ?? '')
      .join(' ');
    const want = parseIpa(ipa, language.phonology).nuclei.map((n) => n.vowel);
    const got = parseIpa(predicted, language.phonology).nuclei.map((n) => n.vowel);
    if (want.length === got.length) syllables++;
    if (want.join(' ') === got.join(' ')) vowels++;
    if (want.at(-1) === got.at(-1)) lastVowel++;
  }
  const pct = (k: number) => `${((100 * k) / Math.max(tested.length, 1)).toFixed(1)}%`;
  return {
    heldOutWords: String(tested.length),
    syllableCount: pct(syllables),
    lastVowel: pct(lastVowel),
    allVowels: pct(vowels),
    method: 'character by character',
  };
}

/** Deterministic pseudo-random number in [0, 100) for a word, for repeatable splits. */
function bucket(word: string): number {
  let hash = 2166136261;
  for (let i = 0; i < word.length; i++) hash = Math.imul(hash ^ word.charCodeAt(i), 16777619);
  return ((hash >>> 0) % 10_000) / 100;
}

// ---------------------------------------------------------------- vowel inventory

function vowelInventory(entries: Entry[], language: LanguageConfig) {
  const counts = new Map<string, number>();
  const candidates = new Map<string, string[]>();
  const fallbackCandidates = new Map<string, string[]>();
  let total = 0;

  const sample = entries.slice(0, 400_000).map(({ word, ipa }) => ({
    word,
    nuclei: parseIpa(ipa, language.phonology).nuclei,
  }));
  // Sounds that are ever stressed; the others (Russian ɐ, ə) only occur unstressed.
  const everStressed = new Set(
    sample.flatMap(({ nuclei }) => nuclei.filter((n) => n.stress !== 'none').map((n) => n.vowel)),
  );

  for (const { word, nuclei } of sample) {
    for (const n of nuclei) {
      counts.set(n.vowel, (counts.get(n.vowel) ?? 0) + 1);
      total++;
    }
    // Example words: short and plain, ideally with just that one vowel sound;
    // for sounds that never stand alone (German "ə"), a short word containing it.
    const length = Array.from(word).length;
    if (/['\-.\d]/.test(word) || length < 3 || length > 8) continue;
    const vowels = new Set(nuclei.map((n) => n.vowel));
    // One-syllable words make the best examples, except for sounds that are
    // never stressed (Russian ɐ), which appear alone only in prefixes like "объ".
    const single = nuclei.length === 1 && length <= 6;
    for (const key of vowels) {
      const usable = single && (!language.marksStress || everStressed.has(key));
      const pool = usable ? candidates : fallbackCandidates;
      if (!pool.has(key)) pool.set(key, []);
      pool.get(key)!.push(word);
    }
  }

  // The word lists have no frequency data, so prefer words with many inflected
  // forms in the list ("book" → books, booked; "wood" → woods, wooden): those
  // tend to be common, everyday words rather than prefixes or rare loans.
  const words = new Set(entries.map((e) => e.word));
  const endings = new Map<string, number>();
  for (const word of words) {
    const chars = Array.from(word);
    for (let cut = Math.max(1, chars.length - 3); cut < chars.length; cut++) {
      const stem = chars.slice(0, cut).join('');
      if (words.has(stem)) endings.set(stem, (endings.get(stem) ?? 0) + 1);
    }
  }
  const popularity = (word: string) => endings.get(word) ?? 0;
  const example = (key: string) =>
    (candidates.get(key) ?? fallbackCandidates.get(key) ?? []).reduce<{
      word: string;
      score: number;
    }>(
      (best, word) => {
        const score = popularity(word);
        return score > best.score ? { word, score } : best;
      },
      { word: '', score: -Infinity },
    ).word;

  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .filter(([, count]) => count / total >= 0.0005)
    .slice(0, MAX_LEGEND_VOWELS)
    .map(([key, count]) => ({
      key,
      example: language.vowelExamples?.[key] ?? example(key),
      share: Number((count / total).toFixed(4)),
    }));
}

// ---------------------------------------------------------------- letter-to-sound training

interface TrainingItem {
  letters: string[];
  tokens: string[];
}

type Counts = Map<string, Map<string, number>>;

function bump(counts: Counts, key: string, output: string, by = 1) {
  let row = counts.get(key);
  if (!row) counts.set(key, (row = new Map()));
  row.set(output, (row.get(output) ?? 0) + by);
}

function logProbabilities(counts: Counts): Map<string, Map<string, number>> {
  const table = new Map<string, Map<string, number>>();
  for (const [letter, row] of counts) {
    const total = [...row.values()].reduce((a, b) => a + b, 0);
    table.set(
      letter,
      new Map([...row].map(([output, c]) => [output, Math.log((c + 0.1) / (total + 1))])),
    );
  }
  return table;
}

function scoreFrom(table: Map<string, Map<string, number>>) {
  return (letter: string, output: string) =>
    table.get(letter)?.get(output) ?? (output === SILENT ? -6 : output.includes(' ') ? -18 : -12);
}

/** Splits each item's sounds across its letters; one output string per letter. */
function alignAll(items: TrainingItem[], maxTake: number) {
  // Start from letter/sound co-occurrence, then refine with hard EM.
  let counts: Counts = new Map();
  for (const { letters, tokens } of items) {
    for (const letter of letters) {
      bump(counts, letter, SILENT, 0.3);
      for (const token of tokens) bump(counts, letter, bareToken(token), 1 / tokens.length);
    }
  }

  let outputs: (string[] | null)[] = [];
  for (let iteration = 0; iteration < EM_ITERATIONS; iteration++) {
    const score = scoreFrom(logProbabilities(counts));
    outputs = items.map(({ letters, tokens }) => {
      const takes = alignLetters(letters, tokens, score, maxTake);
      if (!takes) return null;
      let j = 0;
      return takes.map((take) => {
        const output = take === 0 ? SILENT : tokens.slice(j, j + take).join(' ');
        j += take;
        return output;
      });
    });
    counts = new Map();
    items.forEach(({ letters }, k) =>
      outputs[k]?.forEach((output, i) =>
        bump(counts, letters[i]!, output.split(' ').map(bareToken).join(' ')),
      ),
    );
  }

  // Keep the letter/sound probabilities that were actually used, for aligning at runtime.
  for (const row of counts.values()) {
    for (const [output, count] of row) if (count < 2) row.delete(output);
  }
  return { outputs: outputs.map((o) => o ?? []), alignment: logProbabilities(counts) };
}

function buildRules(items: TrainingItem[], outputs: string[][]): Map<string, string> {
  const rules = new Map<string, string>();

  CONTEXT_CHAIN.forEach(([left, right], level) => {
    const counts: Counts = new Map();
    items.forEach(({ letters }, k) =>
      outputs[k]!.forEach((output, i) => bump(counts, contextKey(letters, i, left, right), output)),
    );

    for (const [key, row] of counts) {
      let best = '';
      let bestCount = 0;
      for (const [output, count] of row) if (count > bestCount) [best, bestCount] = [output, count];

      if (level > 0) {
        // Skip the rule if the narrower ones already predict the same thing.
        const window = Array.from(key.slice(2));
        let fallback: string | undefined;
        for (let lower = level - 1; lower >= 0 && fallback === undefined; lower--) {
          const [l, r] = CONTEXT_CHAIN[lower]!;
          fallback = rules.get(`${l}${r}${window.slice(left - l, left + r + 1).join('')}`);
        }
        if (fallback === best) continue;
      }
      rules.set(key, best);
    }
  });
  return rules;
}

function trainingItem(entry: Entry, language: LanguageConfig): TrainingItem | null {
  const letters = lettersOf(entry.word, language.locale);
  if (letters.length === 0) return null;
  const tokens = ipaTokens(entry.ipa);
  return tokens.length > 0 ? { letters, tokens } : null;
}

function train(entries: Entry[], language: LanguageConfig) {
  const items = entries.flatMap((entry) => {
    const item = trainingItem(entry, language);
    return item ? [{ entry, item }] : [];
  });
  const heldOut = items
    .filter(({ entry }) => bucket(entry.word) < HELD_OUT_PERCENT)
    .slice(0, MAX_HELD_OUT);
  const heldOutWords = new Set(heldOut.map(({ entry }) => entry.word));
  const rest = items.filter(({ entry }) => !heldOutWords.has(entry.word));
  const keep = Math.min(1, MAX_TRAINING_WORDS / Math.max(rest.length, 1));
  const training = rest
    .filter(({ entry }) => bucket(entry.word + '#') < keep * 100)
    .map((x) => x.item);

  const aligned = alignAll(training, language.maxSoundsPerLetter ?? 2);
  const rules = buildRules(training, aligned.outputs);
  const model: G2PModel = { rules, alignment: aligned.alignment };
  return {
    model,
    accuracy: evaluate(
      model,
      heldOut.map((x) => x.entry),
      language,
    ),
    trainedOn: training.length,
  };
}

// ---------------------------------------------------------------- evaluation

function editDistance(a: readonly string[], b: readonly string[]): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length]!;
}

function evaluate(model: G2PModel, entries: Entry[], language: LanguageConfig) {
  let syllables = 0;
  let vowels = 0;
  let lastVowel = 0;
  let errors = 0;
  let phonemes = 0;
  const options = { locale: language.locale, marksStress: language.marksStress };

  for (const { word, ipa } of entries) {
    const predicted = estimateIpa(model, word, options) ?? '';
    const want = parseIpa(ipa, language.phonology).nuclei.map((n) => n.vowel);
    const got = parseIpa(predicted, language.phonology).nuclei.map((n) => n.vowel);
    if (want.length === got.length) syllables++;
    if (want.join(' ') === got.join(' ')) vowels++;
    if (want.at(-1) === got.at(-1)) lastVowel++;
    const wantTokens = ipaTokens(ipa).map(bareToken);
    errors += editDistance(ipaTokens(predicted).map(bareToken), wantTokens);
    phonemes += wantTokens.length;
  }

  const pct = (k: number) => `${((100 * k) / Math.max(entries.length, 1)).toFixed(1)}%`;
  return {
    heldOutWords: String(entries.length),
    syllableCount: pct(syllables),
    lastVowel: pct(lastVowel),
    allVowels: pct(vowels),
    phonemeErrorRate: `${((100 * errors) / Math.max(phonemes, 1)).toFixed(1)}%`,
  };
}

// ---------------------------------------------------------------- main

const args = process.argv.slice(2);
/** Only recompute vowel lists and examples, keeping the existing models. */
const vowelsOnly = args.includes('--vowels-only');
const rest = args.filter((a) => a !== '--vowels-only');
const sources = rest.filter((a) => existsSync(a));
const codes = rest.filter((a) => !existsSync(a));
if (sources.length === 0) {
  console.error(
    'Usage: npm run build:languages -- <source folder…> [language codes…] [--vowels-only]',
  );
  process.exit(1);
}

/** The first source folder that has this language's word list. */
function findWordList(language: LanguageConfig): string | undefined {
  const file = language.source?.file ?? `${language.code}.txt`;
  return sources.map((dir) => join(dir, file)).find((path) => existsSync(path));
}

mkdirSync(OUTPUT_DIR, { recursive: true });
const manifest: Record<string, LanguageManifest> = existsSync(MANIFEST)
  ? JSON.parse(readFileSync(MANIFEST, 'utf8'))
  : {};

for (const language of LANGUAGES.filter((l) => codes.length === 0 || codes.includes(l.code))) {
  const started = Date.now();
  const path = findWordList(language);
  if (!path) {
    console.log(
      `${language.code.padEnd(8)} skipped: no ${language.source?.file ?? `${language.code}.txt`} found`,
    );
    continue;
  }
  const entries = language.han ? readHanWordList(path, language) : readWordList(path, language);

  writeFileSync(
    join(OUTPUT_DIR, `${language.code}.dict.txt.gz`),
    gzipSync(entries.map((e) => `${e.word}\t${e.ipa}`).join('\n') + '\n', { level: 9 }),
  );

  const vowels = vowelInventory(entries, language);
  let accuracy = manifest[language.code]?.accuracy ?? {};
  if (!vowelsOnly && language.han) {
    // No spelling rules to learn: unknown text is read character by character.
    writeFileSync(
      join(OUTPUT_DIR, `${language.code}.g2p.txt.gz`),
      gzipSync(serializeModel({ rules: new Map(), alignment: new Map() }), { level: 9 }),
    );
    accuracy = { ...hanAccuracy(entries, language), rules: '0' };
  } else if (!vowelsOnly) {
    const trained = train(entries, language);
    writeFileSync(
      join(OUTPUT_DIR, `${language.code}.g2p.txt.gz`),
      gzipSync(serializeModel(trained.model), { level: 9 }),
    );
    accuracy = {
      ...trained.accuracy,
      trainedOn: String(trained.trainedOn),
      rules: String(trained.model.rules.size),
    };
  }

  manifest[language.code] = { code: language.code, words: entries.length, vowels, accuracy };
  const ordered = Object.fromEntries(
    LANGUAGES.filter((l) => manifest[l.code]).map((l) => [l.code, manifest[l.code]]),
  );
  writeFileSync(MANIFEST, JSON.stringify(ordered, null, 2) + '\n');

  console.log(
    `${language.code.padEnd(8)} ${String(entries.length).padStart(7)} words, ` +
      `${vowels.length} vowels, ${accuracy.rules} rules, ` +
      `vowels ${accuracy.allVowels}, syllables ${accuracy.syllableCount} ` +
      `(${((Date.now() - started) / 1000).toFixed(0)}s)`,
  );
}
