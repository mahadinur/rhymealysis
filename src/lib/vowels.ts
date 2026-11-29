/**
 * Vowel colours. English keeps its hand-picked palette; other languages get
 * colours assigned from the same pool, most common sound first, so a sound
 * written the same way (e.g. "i" or "u") looks the same in every language.
 */

export interface VowelStyle {
  /** Text colour. */
  color: string;
  /** Optional highlight, used to tell apart sounds whose hues would clash. */
  background?: string;
}

export interface VowelInfo extends VowelStyle {
  /** Nucleus key, e.g. "aɪ", "ɔ̃", "aː". */
  key: string;
  /** A common word containing the sound, shown in the legend. */
  example: string;
}

const CHIP_TEXT = '#111414';

/**
 * American English, ordered roughly front-to-back through the mouth.
 * `ɪŋ` is not a separate phoneme, but "-ing" endings are such a common rhyme
 * family in lyrics that they get their own colour.
 */
export const ENGLISH_VOWELS: readonly VowelInfo[] = [
  { key: 'i', example: 'see', color: '#ff9f1c' },
  { key: 'ɪ', example: 'sit', color: '#ff5252' },
  { key: 'ɪŋ', example: 'sing', color: '#ff3df5' },
  { key: 'eɪ', example: 'day', color: CHIP_TEXT, background: '#ffe14d' },
  { key: 'ɛ', example: 'bed', color: '#34d058' },
  { key: 'æ', example: 'cat', color: '#7c6cff' },
  { key: 'aɪ', example: 'my', color: '#c6f432' },
  { key: 'aʊ', example: 'now', color: CHIP_TEXT, background: '#ff8a80' },
  { key: 'ɑ', example: 'lot', color: '#4c9aff' },
  { key: 'ɔ', example: 'thought', color: CHIP_TEXT, background: '#ff9f1c' },
  { key: 'ɔɪ', example: 'boy', color: CHIP_TEXT, background: '#7dd3fc' },
  { key: 'oʊ', example: 'go', color: '#2dd4bf' },
  { key: 'ʊ', example: 'book', color: '#c084fc' },
  { key: 'u', example: 'blue', color: '#ffe14d' },
  { key: 'ɝ', example: 'bird', color: '#ff8fc7' },
  { key: 'ə', example: 'about', color: '#8fa3b0' },
];

/** Extra styles for languages with more vowel sounds than English. */
const EXTRA_STYLES: readonly VowelStyle[] = [
  { color: CHIP_TEXT, background: '#c6f432' },
  { color: CHIP_TEXT, background: '#34d058' },
  { color: CHIP_TEXT, background: '#c084fc' },
  { color: CHIP_TEXT, background: '#4c9aff' },
  { color: CHIP_TEXT, background: '#ff5252' },
  { color: CHIP_TEXT, background: '#2dd4bf' },
  { color: CHIP_TEXT, background: '#ff8fc7' },
  { color: CHIP_TEXT, background: '#e6edf3' },
];

/** Sounds beyond the palette share this muted style. */
export const OVERFLOW_STYLE: VowelStyle = { color: '#c9d1d9' };

/**
 * Colours a language's vowel sounds (most common first). Sounds English also
 * has keep their English colour; the rest take unused colours in order.
 */
export function vowelPalette(vowels: readonly { key: string; example: string }[]): VowelInfo[] {
  const english = new Map(ENGLISH_VOWELS.map((v) => [v.key, v]));
  const used = new Set<VowelStyle>();
  const styles = new Map<string, VowelStyle>();

  for (const { key } of vowels) {
    const match = english.get(key);
    if (match) {
      styles.set(key, match);
      used.add(match);
    }
  }
  const free = [...ENGLISH_VOWELS, ...EXTRA_STYLES].filter((style) => !used.has(style));
  for (const { key } of vowels) {
    if (!styles.has(key)) styles.set(key, free.shift() ?? OVERFLOW_STYLE);
  }

  return vowels.map(({ key, example }) => {
    const { color, background } = styles.get(key)!;
    return background ? { key, example, color, background } : { key, example, color };
  });
}
