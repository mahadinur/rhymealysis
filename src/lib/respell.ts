/**
 * Spells a pronunciation the way an English reader would sound it out, like
 * the respellings in dictionaries and on Wikipedia: "rhyme" /ˈɹaɪm/ → "RYM",
 * "corazón" /koɾaˈθon/ → "koh-rah-THOHN". Syllables are split with hyphens and
 * the stressed one is in capitals.
 *
 * It's an approximation: English letters can't show every sound (French "u",
 * Hindi retroflex consonants), so those get the nearest English spelling.
 */
import type { LanguageConfig } from './languages';
import { parseIpa, type Phone } from './phonology';

export type RespellingLanguage = Pick<
  LanguageConfig,
  'phonology' | 'marksStress' | 'unmarkedStress' | 'spokenStress' | 'english'
>;

type Unit =
  | { kind: 'vowel'; key: string; stressed: boolean; syllabic?: string }
  | { kind: 'consonant'; core: string; phone: Phone }
  | { kind: 'boundary' };

type Consonant = Extract<Unit, { kind: 'consonant' }>;

interface Syllable {
  onset: Consonant[];
  vowel: Extract<Unit, { kind: 'vowel' }>;
  coda: Consonant[];
}

const LONG = 'ː';
const NASAL = '̃';

/** A phone's letters without diacritics or modifiers: "t͡ʃʰ" → "tʃ". */
const coreOf = (text: string) => text.normalize('NFC').replace(/[\p{M}ːˑʰʱʲʷˠˤⁿᵐᵝ˞ʼᵊ]/gu, '');

// prettier-ignore
const CONSONANTS: Record<string, string> = {
  p: 'p', b: 'b', t: 't', d: 'd', k: 'k', ɡ: 'g', q: 'k', c: 'k', ɟ: 'g',
  f: 'f', v: 'v', s: 's', z: 'z', h: 'h', ɦ: 'h', m: 'm', ɱ: 'm', n: 'n', l: 'l', ɫ: 'l',
  w: 'w', ʍ: 'wh', ɥ: 'w', ʋ: 'v', j: 'y', ʝ: 'y',
  r: 'r', ɹ: 'r', ɾ: 'r', ɽ: 'r', ɻ: 'r', ʁ: 'r', ʀ: 'r',
  θ: 'th', ð: 'dh', ʃ: 'sh', ʒ: 'zh', ɕ: 'sh', ʑ: 'zh', ʂ: 'sh', ʐ: 'zh',
  x: 'kh', χ: 'kh', ç: 'kh', ɣ: 'g', ʕ: 'h', ħ: 'h', β: 'b', ɸ: 'f',
  ŋ: 'ng', ɲ: 'ny', ɳ: 'n', ɴ: 'ng', ʎ: 'ly', ɭ: 'l', ʈ: 't', ɖ: 'd', ʔ: '',
  tʃ: 'ch', dʒ: 'j', tɕ: 'ch', dʑ: 'j', tʂ: 'ch', dʐ: 'j', ts: 'ts', dz: 'dz',
};

/** Consonant pairs written as two letters in IPA but said as one sound. */
const AFFRICATES = new Set(['tʃ', 'dʒ', 'tɕ', 'dʑ', 'tʂ', 'dʐ']);

/** Second consonants that can start a syllable after another: "pr", "bl", "tw", "ky". */
const CLUSTER_SECOND = new Set(['l', 'ɫ', 'r', 'ɹ', 'ɾ', 'ʁ', 'w', 'j', 'ɥ']);
const CLUSTER_FIRST = new Set([
  'p',
  'b',
  't',
  'd',
  'k',
  'ɡ',
  'f',
  'v',
  'θ',
  's',
  'ʃ',
  'ɣ',
  'β',
  'x',
]);

/** Short vowels that English spells with one letter in a closed syllable: "cat", "bed", "sit". */
const CHECKED = new Set(['æ', 'ɛ', 'ɪ', 'ʌ', 'ɒ', 'ʊ']);

/** How each vowel is spelled at the end of a syllable, and before a consonant. */
// prettier-ignore
const VOWELS: Record<string, [open: string, closed: string]> = {
  i: ['ee', 'ee'], y: ['ew', 'ew'], ɨ: ['ih', 'i'], ʉ: ['oo', 'oo'], ɯ: ['oo', 'oo'], u: ['oo', 'oo'],
  ɪ: ['ih', 'i'], ʏ: ['ew', 'ew'], ʊ: ['oo', 'uu'],
  e: ['eh', 'e'], ø: ['uh', 'uh'], ɘ: ['ih', 'i'], ɵ: ['uh', 'uh'], ɤ: ['uh', 'uh'], o: ['oh', 'oh'],
  ə: ['uh', 'uh'], ɛ: ['eh', 'e'], œ: ['uh', 'uh'], ɜ: ['ur', 'ur'], ɞ: ['uh', 'uh'], ʌ: ['uh', 'u'],
  ɔ: ['oh', 'o'], æ: ['a', 'a'], ɐ: ['uh', 'uh'], a: ['ah', 'ah'], ɶ: ['uh', 'uh'], ɑ: ['ah', 'ah'],
  ɒ: ['o', 'o'], ɝ: ['ur', 'ur'], ɚ: ['er', 'er'],
};

/** Long vowels that sound different from their short partners. */
const LONG_VOWELS: Record<string, string> = { e: 'ay', ɛ: 'eh', o: 'oh', ɔ: 'aw' };

/** English spells vowels before "r" its own way: "car", "air", "here", "fire". */
// prettier-ignore
const BEFORE_R: Record<string, string> = {
  ɑ: 'ar', a: 'ar', æ: 'ar', ɔ: 'or', o: 'or', oʊ: 'or', ɛ: 'air', e: 'air', eɪ: 'air',
  ɪ: 'eer', i: 'eer', ʊ: 'oor', u: 'oor', aɪ: 'ire', aʊ: 'our', ə: 'ur', ʌ: 'ur', ɜ: 'ur',
};

// prettier-ignore
const DIPHTHONGS: Record<string, string> = {
  aɪ: 'eye', ai: 'eye', ɐɪ: 'eye', äɪ: 'eye', ʌɪ: 'eye', ɑɪ: 'eye', aj: 'eye',
  aʊ: 'ow', au: 'ow', ɐʊ: 'ow', ɑʊ: 'ow',
  ɔɪ: 'oy', ɔʏ: 'oy', oɪ: 'oy', oi: 'oy', ɔi: 'oy',
  eɪ: 'ay', ei: 'ay', ɛɪ: 'ay', oʊ: 'oh', əʊ: 'oh', ou: 'oh',
  ɪə: 'eer', ʊə: 'oor', ɛə: 'air', ɨɪ: 'ih', ui: 'wee', uɪ: 'wee', iu: 'yoo', ɪʊ: 'yoo',
};

/** The vowel each glide consonant stands for, when it follows a vowel. */
const GLIDES: Record<string, string> = { j: 'ɪ', w: 'ʊ' };
/** Vowel + glide pairs that sound like an English diphthong ("ay", "aw", "oy"). */
const GLIDE_DIPHTHONGS = new Set(['aɪ', 'ɑɪ', 'ɐɪ', 'aʊ', 'ɑʊ', 'ɐʊ', 'oɪ', 'ɔɪ', 'eɪ', 'ɛɪ']);

/**
 * Which syllable is said loudest: the one the word list marks, or else the one
 * the language's rule picks. -1 for languages with no clear stressed syllable.
 */
export function stressedIndex(
  language: Pick<LanguageConfig, 'marksStress' | 'unmarkedStress' | 'spokenStress'>,
  stresses: readonly boolean[],
  finalSound: string | undefined,
): number {
  const marked = stresses.indexOf(true);
  if (marked >= 0) return marked;
  let rule = language.spokenStress ?? language.unmarkedStress;
  if (rule === 'none') return -1;
  if (rule === 'spanish') {
    // Spanish only marks stress where it breaks the rule: the last syllable but
    // one after a final vowel, "n" or "s" ("noche", "joven"), else the last ("amor").
    rule = !finalSound || /^[ns]$/u.test(finalSound) ? 'penultimate' : 'final';
  }
  if (rule === 'initial') return 0;
  if (rule === 'final') return stresses.length - 1;
  return Math.max(0, stresses.length - 2);
}

/** Splits a transcription into vowels, consonants and syllable boundaries. */
function unitsOf(ipa: string, language: RespellingLanguage): Unit[] {
  const { items, nuclei, nucleusItems } = parseIpa(ipa, language.phonology);
  const last = items.findLast((item) => item.type === 'phone');
  const finalSound =
    last?.type === 'phone' && last.phone.kind === 'consonant' ? last.phone.base : undefined;
  const stressed = stressedIndex(
    language,
    nuclei.map((n) => n.stress === 'primary'),
    finalSound,
  );
  const nucleusAt = new Map<number, number>();
  nucleusItems.forEach((members, n) => members.forEach((i) => nucleusAt.set(i, n)));

  const units: Unit[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    if (item.type === 'boundary') {
      units.push({ kind: 'boundary' });
      continue;
    }
    if (item.type !== 'phone') continue;
    const n = nucleusAt.get(i);
    if (n !== undefined) {
      // Only the first phone of a nucleus starts it; the rest are already in its key.
      if (nucleusItems[n]![0] !== i) continue;
      const nucleus = nuclei[n]!;
      // The English word list writes the "u" of "cut" as a stressed schwa.
      const key = language.english && nucleus.vowel === 'ə' && n === stressed ? 'ʌ' : nucleus.vowel;
      units.push({
        kind: 'vowel',
        key,
        stressed: n === stressed,
        syllabic: item.phone.kind === 'consonant' ? item.phone.base : undefined,
      });
      continue;
    }

    const { phone } = item;
    let core = coreOf(phone.text);
    if (phone.kind === 'vowel') {
      // A glide outside any nucleus ("i̯a") is said like "y" or "w".
      core = /[iɪeɛyʏ]/u.test(core) ? 'j' : 'w';
    }
    const previous = units.at(-1);
    if (
      previous?.kind === 'consonant' &&
      AFFRICATES.has(previous.core + core) &&
      !previous.phone.long
    ) {
      previous.core += core;
      continue;
    }
    const unit: Consonant = { kind: 'consonant', core, phone };
    units.push(unit);
    // A long consonant ("kː" in Tamil) is said across two syllables: "ik-koo".
    if (phone.long && phone.kind === 'consonant') units.push({ ...unit });
  }
  return units;
}

/** How many consonants of a cluster between two vowels start the next syllable. */
function onsetLength(
  cluster: readonly Consonant[],
  before: Syllable['vowel'],
  english: boolean,
): number {
  if (cluster.length === 0) return 0;
  if (cluster.length === 1) {
    // An English stressed short vowel keeps the consonant: "happy" → HAP-ee, not HA-pee.
    return english && before.stressed && CHECKED.has(before.key) ? 0 : 1;
  }
  const [first, second] = cluster.slice(-2).map((c) => c.core);
  return CLUSTER_FIRST.has(first!) && CLUSTER_SECOND.has(second!) ? 2 : 1;
}

function syllablesOf(units: readonly Unit[], english: boolean): Syllable[] {
  const syllables: Syllable[] = [];
  let pending: Consonant[] = [];
  let splitAt: number | null = null;

  for (const unit of units) {
    if (unit.kind === 'boundary') {
      if (syllables.length > 0) splitAt = pending.length;
    } else if (unit.kind === 'consonant') {
      pending.push(unit);
    } else {
      const previous = syllables.at(-1);
      let onset = pending;
      if (previous) {
        const take = splitAt ?? pending.length - onsetLength(pending, previous.vowel, english);
        previous.coda.push(...pending.slice(0, take));
        onset = pending.slice(take);
      }
      syllables.push({ onset, vowel: unit, coda: [] });
      pending = [];
      splitAt = null;
    }
  }
  if (syllables.length > 0) syllables.at(-1)!.coda.push(...pending);
  return syllables;
}

function spellConsonant(unit: Consonant, next: Unit | undefined, english: boolean): string {
  const { core, phone } = unit;
  // Polish "ę" before a consonant, written w̃: a nasal vowel, said roughly like "en".
  if (phone.nasal) return 'n';
  let letters = CONSONANTS[core] ?? CONSONANTS[phone.base] ?? phone.base;
  // Hindi and Bengali aspirates: "bh", "kh".
  if (!english && /[ʰʱ]/u.test(phone.text) && !letters.endsWith('h')) letters += 'h';
  // Russian soft consonants: "нет" → "nyet".
  if (
    phone.text.includes('ʲ') &&
    next?.kind === 'vowel' &&
    !/^[iɪɨj]/u.test(next.key) &&
    !letters.endsWith('y')
  ) {
    letters += 'y';
  }
  return letters;
}

function spellVowel(
  vowel: Syllable['vowel'],
  {
    closed,
    onset,
    english,
    beforeR,
  }: { closed: boolean; onset: string; english: boolean; beforeR: boolean },
): string {
  if (vowel.syllabic) {
    const letters = CONSONANTS[vowel.syllabic] ?? vowel.syllabic;
    return letters === 'r' ? 'ur' : letters;
  }
  const nasal = vowel.key.includes(NASAL);
  const long = vowel.key.includes(LONG);
  const key = vowel.key.replaceAll(NASAL, '').replaceAll(LONG, '');

  let letters: string;
  if (beforeR && BEFORE_R[key]) {
    letters = BEFORE_R[key]!;
  } else if (DIPHTHONGS[key]) {
    letters = DIPHTHONGS[key]!;
    // "eye" on its own ("ice"), "y" after a consonant ("mind" → "mynd").
    if (letters === 'eye' && onset && !onset.endsWith('y')) letters = 'y';
  } else if (key.length > 1 && /[ɐə]$/u.test(key)) {
    // German "Bär", "Tier": a vowel and a vocalised r.
    const first = key.slice(0, -1);
    letters =
      BEFORE_R[first] ??
      `${spellVowel({ ...vowel, key: first }, { closed: false, onset, english, beforeR: false })}r`;
  } else {
    letters = Array.from(key)
      .map((char, i) => {
        if (i > 0)
          return /[iɪeɛ]/u.test(char)
            ? 'y'
            : /[uʊoɔ]/u.test(char)
              ? 'w'
              : (VOWELS[char]?.[0] ?? '');
        if (long && !english && LONG_VOWELS[char]) return LONG_VOWELS[char];
        const [open, shut] = VOWELS[char] ?? [char, char];
        if (english && char === 'ɔ') return 'aw';
        return closed || nasal ? shut : open;
      })
      .join('');
  }
  if (nasal && !letters.endsWith('n')) letters += 'n';
  return letters;
}

/** The English-style respelling of an IPA transcription, e.g. "uh-DEL-fee". */
export function respell(ipa: string, language: RespellingLanguage): string {
  const english = Boolean(language.english);
  const units = unitsOf(ipa, language);
  const syllables = syllablesOf(units, english);
  if (syllables.length === 0) {
    const consonants = units.filter((u): u is Consonant => u.kind === 'consonant');
    return consonants.map((c, i) => spellConsonant(c, consonants[i + 1], english)).join('');
  }

  return syllables
    .map((syllable, s) => {
      const next = syllables[s + 1];
      const spell = (list: readonly Consonant[], after: Unit | undefined) =>
        list.map((c, i) => spellConsonant(c, list[i + 1] ?? after, english)).join('');

      const onset = spell(syllable.onset, syllable.vowel);
      let coda = syllable.coda;
      // "car", "here": English folds an "r" after a vowel into the vowel's spelling.
      const rFirst = coda[0] && CONSONANTS[coda[0].core] === 'r';
      const rNext =
        !coda.length &&
        next?.onset[0] &&
        CONSONANTS[next.onset[0].core] === 'r' &&
        next.onset.length === 1;
      const beforeR =
        english &&
        Boolean(rFirst || (rNext && syllable.vowel.stressed && BEFORE_R[syllable.vowel.key]));
      if (beforeR && rFirst) coda = coda.slice(1);
      // "orange" → OR-uhnj: the "r" moves into the stressed syllable.
      else if (beforeR && next) next.onset = next.onset.slice(1);

      // A vowel and a following "y" or "w" sound make a diphthong: Tagalog "bahay" → BAH-hy,
      // "ikaw" → EE-kow, Spanish "hay" → EYE.
      let vowelUnit = syllable.vowel;
      const glide = coda[0] && GLIDES[coda[0].core];
      if (!beforeR && glide && GLIDE_DIPHTHONGS.has(vowelUnit.key + glide)) {
        vowelUnit = { ...vowelUnit, key: vowelUnit.key + glide };
        coda = coda.slice(1);
      }

      const vowel = spellVowel(vowelUnit, {
        closed: coda.length > 0,
        onset,
        english,
        beforeR: Boolean(beforeR),
      });
      const text = onset + vowel + spell(coda, next?.onset[0] ?? next?.vowel);
      return syllable.vowel.stressed ? text.toUpperCase() : text;
    })
    .join('-');
}
