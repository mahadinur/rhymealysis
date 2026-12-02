/**
 * Mandarin IPA (as ipa-dict writes it, syllables separated by spaces, tones as
 * Chao letters) to pinyin with tone marks: "ʈʂʊŋ˥˥ kuɔ˧˥" → "zhōngguó".
 */

/** Initials, longest first so "ʈʂʰ" wins over "ʈʂ". */
const INITIALS: ReadonlyArray<[ipa: string, pinyin: string]> = [
  ['ʈʂʰ', 'ch'],
  ['tɕʰ', 'q'],
  ['tsʰ', 'c'],
  ['ʈʂ', 'zh'],
  ['tɕ', 'j'],
  ['ts', 'z'],
  ['pʰ', 'p'],
  ['tʰ', 't'],
  ['kʰ', 'k'],
  ['p', 'b'],
  ['t', 'd'],
  ['k', 'g'],
  ['m', 'm'],
  ['f', 'f'],
  ['n', 'n'],
  ['l', 'l'],
  ['x', 'h'],
  ['ɕ', 'x'],
  ['ʂ', 'sh'],
  ['ʐ', 'r'],
  ['s', 's'],
];

/** Finals after no glide, in pinyin's "u-less" spelling. */
const PLAIN: Readonly<Record<string, string>> = {
  a: 'a',
  ɔ: 'o',
  ɤ: 'e',
  aɪ: 'ai',
  eɪ: 'ei',
  ɑʊ: 'ao',
  oʊ: 'ou',
  an: 'an',
  ən: 'en',
  ɑŋ: 'ang',
  ɤŋ: 'eng',
  aɻ: 'er',
  i: 'i',
  ɚ: 'i', // zhi, chi, shi, ri
  ɯ: 'i', // zi, ci, si
  u: 'u',
  y: 'ü',
  ɪn: 'in',
  ɪŋ: 'ing',
  yn: 'ün',
  ʊŋ: 'ong',
  uɔ: 'uo',
  uaɪ: 'uai',
  uən: 'un',
  ɛ: 'ie',
  ɛn: 'ian',
  œ: 'üe',
  œn: 'üan',
};

/** Finals after the glide j (i), w (u) or ɥ (ü). */
const AFTER_GLIDE: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  j: { a: 'ia', ɔ: 'io', ɑʊ: 'iao', oʊ: 'iu', ɛ: 'ie', ɛn: 'ian', ɑŋ: 'iang', ʊŋ: 'iong' },
  w: { a: 'ua', ɔ: 'uo', aɪ: 'uai', eɪ: 'ui', an: 'uan', ən: 'un', ɑŋ: 'uang', ɤŋ: 'ueng' },
  ɥ: { œ: 'üe', œn: 'üan', ɛ: 'üe', ɛn: 'üan', yn: 'ün' },
};

/** How syllables with no initial are written: "i" → "yi", "uo" → "wo", "ü" → "yu". */
const NO_INITIAL: Readonly<Record<string, string>> = {
  i: 'yi',
  in: 'yin',
  ing: 'ying',
  u: 'wu',
  ü: 'yu',
  üe: 'yue',
  üan: 'yuan',
  ün: 'yun',
  ui: 'wei',
  un: 'wen',
  iu: 'you',
};

const TONES: Readonly<Record<string, number>> = { '˥˥': 1, '˧˥': 2, '˨˩˦': 3, '˨˩': 3, '˥˩': 4 };
const TONE_MARKS = ['', '̄', '́', '̌', '̀'];
const TONE_LETTERS = /[˥˦˧˨˩]+/u;

/** Puts the tone mark on the right vowel: a or e, the o of "ou", else the last vowel. */
function markTone(syllable: string, tone: number): string {
  if (!tone) return syllable;
  const at = /[ae]/.exec(syllable)?.index ?? syllable.indexOf('ou');
  const index =
    at >= 0 ? at : Math.max(...['i', 'o', 'u', 'ü'].map((v) => syllable.lastIndexOf(v)));
  if (index < 0) return syllable;
  return (syllable.slice(0, index + 1) + TONE_MARKS[tone] + syllable.slice(index + 1)).normalize(
    'NFC',
  );
}

/** One syllable to pinyin, or undefined if it isn't a Mandarin syllable. */
export function syllableToPinyin(ipa: string): string | undefined {
  const tone = TONES[TONE_LETTERS.exec(ipa)?.[0] ?? ''] ?? 0;
  let rest = ipa.replace(TONE_LETTERS, '').replace(/[ˈˌ.]/g, '');

  let initial = '';
  for (const [sound, letters] of INITIALS) {
    if (rest.startsWith(sound)) {
      initial = letters;
      rest = rest.slice(sound.length);
      break;
    }
  }
  const glide = /^[jwɥ]/u.exec(rest)?.[0];
  if (glide) rest = rest.slice(glide.length);

  let final = glide ? AFTER_GLIDE[glide]?.[rest] : PLAIN[rest];
  if (final === undefined) return undefined;
  if (!initial) final = NO_INITIAL[final] ?? final.replace(/^i/, 'y').replace(/^u/, 'w');
  // ü is written u after j, q, x (ju, que, xuan); it keeps its dots after n and l (nü, lüe).
  else if (/^[jqx]$/.test(initial)) final = final.replace('ü', 'u');

  return markTone(initial + final, tone);
}

/** A word's IPA as pinyin, syllables joined, with an apostrophe before a/o/e ("xī'ān"). */
export function toPinyin(ipa: string): string {
  return ipa
    .trim()
    .split(/\s+/)
    .map((syllable) => syllableToPinyin(syllable) ?? syllable)
    .map((syllable, i) =>
      i > 0 && /^[aāáǎàoōóǒòeēéěè]/u.test(syllable) ? `'${syllable}` : syllable,
    )
    .join('');
}
