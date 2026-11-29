/**
 * Reads Arabic pronunciations for scripts/build-languages.ts.
 *
 * Sources, from the same folder:
 * - ipa-dict's ar.txt: ~860k unvowelled spellings, each with one or more
 *   readings. Large but machine-made, with systematic slips fixed here.
 * - WikiPron's ara_arab_broad.tsv (from Wiktionary): ~17k hand-checked
 *   words, used for words ipa-dict lacks, notably most of those ending in ة.
 *
 * Fixes: the article ال is written "aːl" and never assimilates (الشمس aːlʃams,
 * really aʃʃams); diphthongs use English symbols (eɪ, aʊ for aj, aw); the
 * -iyy ending stands for the -ī that ي almost always spells at a word's end.
 *
 * Of a word's readings, the first plausible one is kept: no two vowels in a
 * row, no impossible initial cluster, and the pausal form (without a final
 * short vowel) preferred, since lyrics mostly use nouns (قلب qalb, not qalaba).
 *
 * Finally, forms that are only a prefix plus a listed word (والشمس) are
 * dropped when the app's own lookup (src/lib/arabic.ts) rebuilds exactly the
 * same pronunciation, which shrinks the list by about 85%.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { SUN_LETTERS, lookupArabic, stripArabicMarks } from '../src/lib/arabic.ts';

export const WIKIPRON_FILE = 'ara_arab_broad.tsv';

const SHORT_VOWEL_AT_END = /[aiu]$/u;
const TWO_VOWELS = /[aiu]ː?[aiu]/u;
const INITIAL_CLUSTER = /^[^aiuː]ˤ?[^aiuːˤ]/u;
/** Arabic never has three consonants in a row. */
const THREE_CONSONANTS = /(?:[^aiuːˤ]ˤ?){3}/u;
/** Spellings with the article, possibly after و/ف and ب/ك/ل, or ل+ال written لل. */
const HAS_ARTICLE = /^[وف]?[بكل]?ال|^[وف]?لل/u;

interface Reading {
  ipa: string;
  /** Turned from -ijj into -iː here rather than listed that way. */
  converted: boolean;
}

function clean(word: string, raw: string): Reading {
  let ipa = raw
    .replace(/[ˈˌ.\s]/gu, '')
    .replaceAll('d͡ʒ', 'ʒ')
    .replaceAll('eɪ', 'aj')
    .replaceAll('aʊ', 'aw');

  if (HAS_ARTICLE.test(word)) {
    // The article as "aːl"/"al", or already merged into a prefix ("lil", "bil").
    const match = /^((?:wa|fa)?(?:bi|li|ka)?)(aː?)?l/u.exec(ipa);
    if (match && (match[1] || match[2])) {
      const prefix = match[1]!;
      const rest = ipa.slice(match[0].length);
      const sun = SUN_LETTERS.find((c) => rest.startsWith(c));
      // al-qamar, but aʃ-ʃams; and after a prefix the article's vowel goes: wal-, bil-, biʃ-ʃams.
      ipa = (prefix || 'a') + (sun ?? 'l') + rest;
    }
  }

  // A doubled consonant can't follow a long vowel at the end (دار daːrr → daːr).
  ipa = ipa.replace(/ː([^aiuː])\1$/u, 'ː$1');

  let converted = false;
  if (word.endsWith('ي') && ipa.endsWith('ijj')) {
    ipa = `${ipa.slice(0, -3)}iː`;
    converted = true;
  }
  return { ipa, converted };
}

/** A penalty this high means the reading can't be right (impossible sound sequences). */
const MALFORMED = 2;

/** Lower is better. */
function penalty(word: string, { ipa, converted }: Reading): number {
  let score = 0;
  if (TWO_VOWELS.test(ipa)) score += MALFORMED;
  if (INITIAL_CLUSTER.test(ipa)) score += MALFORMED;
  if (THREE_CONSONANTS.test(ipa)) score += MALFORMED;
  if (SHORT_VOWEL_AT_END.test(ipa) && !/[ةاى]$/u.test(word)) score += 1;
  if (word.endsWith('ي') && /aj(ja)?$/u.test(ipa)) score += 1;
  if (converted) score += 0.5;
  return score;
}

/** How many characters two transcriptions share at the start. */
function sharedStart(a: string, b: string): number {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i;
}

/**
 * The best reading of a word.
 *
 * `checked`: the word's readings in the hand-checked Wiktionary list, if it's
 * there. Only readings both lists agree on are then considered (ملك: mulk,
 * malik, not mallak). Wiktionary's order is alphabetical, so it can't pick on
 * its own.
 *
 * `built`: what the word would be as a shorter listed word plus prefixes or
 * endings (حبك = حب + ك → ħubbak). If one of its readings starts the same way
 * (ħubbka), the word really is built that way, so `built` wins and agrees with
 * the word it's built from. (وردة "rose" isn't و + ردة: no reading starts like
 * wa-ridda.) It also wins when every listed reading is malformed.
 */
function choose(
  word: string,
  readings: readonly string[],
  checked: readonly string[] | undefined,
  built: string | undefined,
): string {
  let cleaned = readings.map((raw) => clean(word, raw));
  if (checked) {
    const agreed = new Set(checked.map((raw) => clean(word, raw).ipa));
    const both = cleaned.filter((r) => agreed.has(r.ipa));
    if (both.length) cleaned = both;
    if (built !== undefined && agreed.has(built)) return built;
  } else if (
    built !== undefined &&
    cleaned.some((r) => sharedStart(r.ipa, built) >= Math.min(4, built.length - 1))
  ) {
    return built;
  }

  let best: { reading: Reading; score: number } | undefined;
  for (const reading of cleaned) {
    const score = penalty(word, reading);
    if (!best || score < best.score) best = { reading, score };
  }
  if (built !== undefined && best!.score >= MALFORMED) return built;
  return best!.reading.ipa;
}

function addFile(
  words: Map<string, string[]>,
  path: string,
  readingsOf: (field: string) => string[],
) {
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const tab = line.indexOf('\t');
    if (tab <= 0) continue;
    const word = stripArabicMarks(line.slice(0, tab).normalize('NFC').trim());
    if (!word || /\s/u.test(word)) continue;
    // A word can have several lines (WikiPron lists one reading per line).
    const list = words.get(word) ?? [];
    for (const reading of readingsOf(line.slice(tab + 1))) {
      if (reading && !list.includes(reading)) list.push(reading);
    }
    if (list.length) words.set(word, list);
  }
}

export interface ArabicWordList {
  entries: { word: string; ipa: string }[];
  /** Before dropping forms the app can rebuild. */
  total: number;
  fromWikiPron: number;
}

export function readArabicWordLists(ipaDictPath: string): ArabicWordList {
  const fromIpaDict = new Map<string, string[]>();
  addFile(fromIpaDict, ipaDictPath, (field) =>
    field.split(',').map((r) => r.trim().replace(/^\/|\/$/gu, '')),
  );
  const checked = new Map<string, string[]>();
  const wikipron = join(dirname(ipaDictPath), WIKIPRON_FILE);
  if (existsSync(wikipron)) addFile(checked, wikipron, (field) => [field]);

  // Every word from either list; Wiktionary alone for words ipa-dict lacks (most ending in ة).
  const readings = new Map(fromIpaDict);
  for (const [word, list] of checked) if (!readings.has(word)) readings.set(word, list);

  // Shortest words first, so the words longer ones are built from are settled.
  const all = new Map<string, string>();
  const buildMemo = new Map<string, string | undefined>();
  const byLength = [...readings].sort(([a], [b]) => a.length - b.length);
  for (const [word, list] of byLength) {
    const built = lookupArabic(all, word, 0, buildMemo);
    all.set(word, choose(word, list, checked.get(word), built));
  }

  // Drop what the app can rebuild from the other words. Inner lookups are only of
  // shorter words, so one cache serves every word's check.
  const memo = new Map<string, string | undefined>();
  const kept = new Map(all);
  for (const [word, ipa] of all) {
    const others = { get: (k: string) => (k === word ? undefined : all.get(k)) };
    if (lookupArabic(others, word, 0, memo) === ipa) kept.delete(word);
  }
  // Without them, some rebuilds may come out differently: keep those words after all.
  for (let pass = 0; pass < 5; pass++) {
    const passMemo = new Map<string, string | undefined>();
    let restored = 0;
    for (const [word, ipa] of all) {
      if (!kept.has(word) && lookupArabic(kept, word, 0, passMemo) !== ipa) {
        kept.set(word, ipa);
        restored++;
      }
    }
    if (restored === 0) break;
  }

  return {
    entries: [...kept].map(([word, ipa]) => ({ word, ipa })),
    total: all.size,
    fromWikiPron: readings.size - fromIpaDict.size,
  };
}
