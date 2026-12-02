/**
 * Language-independent reading of IPA transcriptions: splits a transcription
 * into phones, groups vowels into syllable nuclei, and finds stress, tone and
 * the word's final consonants.
 *
 * The ipa-dict word lists use different conventions per language (syllable
 * dots in Dutch, spaces between syllables in Chinese, doubled letters for long
 * vowels in Finnish, a non-syllabic mark for diphthongs in German…), so the
 * few language-specific choices come from a {@link PhonologyConfig}.
 *
 * Import-free on purpose: the build script runs this file directly with Node.
 */

export interface PhonologyConfig {
  /** Vowel pairs (as nucleus keys) that make one diphthong when written next to each other. */
  diphthongs?: readonly string[];
  /** The transcriptions mark syllable boundaries (with "." or spaces), so all vowels inside one syllable form one nucleus. */
  syllableSeparators?: boolean;
  /** Two identical vowels in a row are one long vowel (Finnish "ɑɑ"). */
  doubleVowelsAreLong?: boolean;
  /** Give "ɪ" before "ŋ" its own key, "ɪŋ" (the English -ing rhyme family). */
  ingFamily?: boolean;
  /**
   * Rhyme groups by syllable final: the vowels plus any consonants up to the end
   * of the syllable, mapped to the group's key (Mandarin "ɑŋ" → "ang", "ɪŋ" → "eng").
   * Needs `syllableSeparators`. Finals not listed keep their vowel key.
   */
  finals?: Readonly<Record<string, string>>;
}

export type Stress = 'primary' | 'secondary' | 'none';

/** The vowel at the centre of one syllable. */
export interface Nucleus {
  /** Normalised vowel key used for colour and rhyme, e.g. "a", "aː", "ɔ̃", "aɪ", "n̩". */
  vowel: string;
  stress: Stress;
  /** Tone letters of the syllable, e.g. "˨˩˦", if the language marks tone. */
  tone?: string;
}

export interface Phone {
  /** The phone as written, including diacritics, e.g. "tʰ", "aː", "ɪ̯". */
  text: string;
  /** Its base letter, e.g. "t", "a". */
  base: string;
  kind: 'vowel' | 'consonant';
  /** A vowel marked non-syllabic (the second half of a diphthong, or a glide). */
  glide: boolean;
  /** A consonant marked syllabic ("n̩" in German "Achtel"). */
  syllabic: boolean;
  long: boolean;
  nasal: boolean;
}

/** A phone, stress mark, syllable boundary or tone, in order. */
export type IpaItem =
  | { type: 'phone'; phone: Phone }
  | { type: 'stress'; stress: Exclude<Stress, 'none'> }
  | { type: 'boundary' }
  | { type: 'tone'; tone: string };

export interface ParsedIpa {
  items: IpaItem[];
  nuclei: Nucleus[];
  /** For each nucleus, the indices (into `items`) of the phones it is made of. */
  nucleusItems: number[][];
  /** Consonants after the last nucleus, e.g. "nd" for "mind". */
  coda: string;
}

const VOWEL_BASES = new Set(Array.from('iyɨʉɯuɪʏʊeøɘɵɤoəɛœɜɞʌɔæɐaɶɑɒɝɚ'));
const TONE_CHARS = new Set(Array.from('˥˦˧˨˩ˀ¹²³⁴⁵'));
/** Spacing modifier letters that belong to the phone before them. */
const MODIFIERS = new Set(Array.from('ːˑʰʱʲʷˠˤⁿᵐᵝ˞ʼ'));
const LENGTH = 'ː';
const TIE_BARS = new Set(['͡', '͜']);
const NON_SYLLABIC = new Set(['̯', '̑', '̆']); // ̯ ̑ ̆
const SYLLABIC = new Set(['̩', '̍']); // ̩ ̍
const NASAL = '̃'; // ̃

const isCombining = (char: string) => /\p{M}/u.test(char);

/** Whether a character is an IPA vowel letter. */
export const isVowelChar = (char: string) => VOWEL_BASES.has(char);

/** Undo the quirks of individual word lists so every language reads the same way. */
export function normalizeIpa(ipa: string): string {
  return ipa
    .normalize('NFD')
    .replace(/[/[\]]/g, '')
    .replace(/:/g, LENGTH)
    .replace(/‿/g, '')
    .replace(/[A-Z]/g, (c) => c.toLowerCase())
    .replace(/g/g, 'ɡ');
}

/** Splits a transcription into phones, stress marks, syllable boundaries and tones. */
export function tokenizeIpa(ipa: string): IpaItem[] {
  const chars = Array.from(normalizeIpa(ipa));
  const items: IpaItem[] = [];
  let current: Phone | null = null;
  let tied = false;

  const finish = () => {
    current = null;
    tied = false;
  };

  for (const char of chars) {
    if (char === 'ˈ' || char === '²') {
      finish();
      items.push({ type: 'stress', stress: 'primary' });
    } else if (char === 'ˌ') {
      finish();
      items.push({ type: 'stress', stress: 'secondary' });
    } else if (char === '.' || char === ' ' || char === '-' || char === ',') {
      finish();
      if (items.at(-1)?.type !== 'boundary') items.push({ type: 'boundary' });
    } else if (TONE_CHARS.has(char)) {
      finish();
      const last = items.at(-1);
      if (last?.type === 'tone') last.tone += char;
      else items.push({ type: 'tone', tone: char });
    } else if (current && (isCombining(char) || MODIFIERS.has(char))) {
      const phone: Phone = current;
      phone.text += char;
      if (TIE_BARS.has(char)) tied = true;
      else if (NON_SYLLABIC.has(char) && phone.kind === 'vowel') phone.glide = true;
      else if (SYLLABIC.has(char) && phone.kind === 'consonant') phone.syllabic = true;
      else if (char === NASAL) phone.nasal = true;
      else if (char === LENGTH) phone.long = true;
    } else if (isCombining(char) || MODIFIERS.has(char)) {
      // A stray mark with nothing to attach to.
    } else if (current && tied) {
      // t͡s, a͡ɪ: the tie bar joins this letter onto the phone before it.
      const phone: Phone = current;
      phone.text += char;
      tied = false;
    } else {
      const kind = VOWEL_BASES.has(char) ? 'vowel' : 'consonant';
      current = {
        text: char,
        base: char,
        kind,
        glide: false,
        syllabic: false,
        long: false,
        nasal: false,
      };
      items.push({ type: 'phone', phone: current });
    }
  }
  return items;
}

/** A phone's contribution to a nucleus key: base vowel, plus nasality and length. */
function phoneKey(phone: Phone): string {
  const tied = Array.from(phone.text)
    .filter((c) => VOWEL_BASES.has(c))
    .join('');
  return (tied || phone.base) + (phone.nasal ? NASAL : '') + (phone.long ? LENGTH : '');
}

const isPhone = (item: IpaItem | undefined): item is { type: 'phone'; phone: Phone } =>
  item?.type === 'phone';

/** Reads the nuclei, stress, tones and final consonants of a transcription. */
export function parseIpa(ipa: string, config: PhonologyConfig = {}): ParsedIpa {
  const items = tokenizeIpa(ipa);
  const diphthongs = new Set(config.diphthongs ?? []);
  const nuclei: Nucleus[] = [];
  const nucleusItems: number[][] = [];
  let pendingStress: Stress = 'none';

  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;

    if (item.type === 'stress') {
      pendingStress = item.stress;
      continue;
    }
    if (item.type === 'tone') {
      // A tone belongs to the syllable it follows.
      const last = nuclei.at(-1);
      if (last) last.tone = (last.tone ?? '') + item.tone;
      continue;
    }
    if (item.type !== 'phone') continue;

    const { phone } = item;
    if (phone.kind === 'consonant') {
      if (!phone.syllabic) continue;
      nuclei.push({ vowel: `${phone.base}̩`, stress: pendingStress });
      nucleusItems.push([i]);
      pendingStress = 'none';
      continue;
    }

    // Gather this nucleus: a vowel plus any vowels that join it.
    const members = [i];
    let key = phoneKey(phone);
    while (isPhone(items[i + 1]) && items[i + 1]!.type === 'phone') {
      const nextItem = items[i + 1] as { type: 'phone'; phone: Phone };
      const next = nextItem.phone;
      const previous = (items[members.at(-1)!] as { type: 'phone'; phone: Phone }).phone;
      if (next.kind !== 'vowel') break;

      // A glide joins the vowel before it (falling diphthong, "aɪ̯"), or, at the
      // start of a nucleus, the vowel after it (rising diphthong, "i̯a").
      const joins =
        config.syllableSeparators ||
        next.glide ||
        (previous.glide && members.length === 1) ||
        diphthongs.has(key + phoneKey(next)) ||
        diphthongs.has(previous.base + next.base);
      if (
        config.doubleVowelsAreLong &&
        next.base === previous.base &&
        !next.long &&
        !previous.long
      ) {
        key = key + LENGTH;
        members.push(++i);
        continue;
      }
      if (!joins) break;
      key += phoneKey(next);
      members.push(++i);
    }

    // A lone non-syllabic vowel (a glide after a consonant) isn't a syllable of its own.
    const allGlides = members.every((m) => (items[m] as { phone: Phone }).phone.glide);
    if (allGlides && members.length === 1 && !config.syllableSeparators) continue;

    if (config.ingFamily && key === 'ɪ') {
      const after = items[i + 1];
      if (isPhone(after) && after.phone.base === 'ŋ') key = 'ɪŋ';
    }

    if (config.finals) {
      // The final: this vowel and the consonants after it, up to the end of the syllable.
      let final = key;
      for (let j = i + 1; j < items.length; j++) {
        const next = items[j]!;
        if (next.type !== 'phone' || next.phone.kind !== 'consonant') break;
        final += next.phone.base;
      }
      key = config.finals[final] ?? config.finals[key] ?? key;
    }

    nuclei.push({ vowel: key, stress: pendingStress });
    nucleusItems.push(members);
    pendingStress = 'none';
  }

  // Consonants after the last nucleus.
  const lastNucleusItem = nucleusItems.at(-1)?.at(-1) ?? -1;
  const coda = items
    .slice(lastNucleusItem + 1)
    .filter(isPhone)
    .filter((item) => item.phone.kind === 'consonant' && !item.phone.syllabic)
    .map((item) => item.phone.base)
    .join('');

  return { items, nuclei, nucleusItems, coda };
}

/** The most prominent syllable: primary stress, else secondary, else the first. */
export function stressedNucleus(nuclei: readonly Nucleus[]): Nucleus | undefined {
  return (
    nuclei.find((n) => n.stress === 'primary') ??
    nuclei.find((n) => n.stress === 'secondary') ??
    nuclei[0]
  );
}
