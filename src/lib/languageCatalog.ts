import manifest from '../data/languages.json';
import { LANGUAGES, type LanguageConfig } from './languages';
import { ENGLISH_VOWELS, vowelPalette, type VowelInfo } from './vowels';

interface ManifestEntry {
  words: number;
  vowels: { key: string; example: string; share: number }[];
  accuracy: Record<string, string>;
}

const entries = manifest as Record<string, ManifestEntry>;

/** Languages whose data has been built into public/lang, in menu order. */
export const AVAILABLE_LANGUAGES: readonly LanguageConfig[] = LANGUAGES.filter(
  (l) => entries[l.code],
);

const palettes = new Map<string, readonly VowelInfo[]>();

/** The colour-coded vowel sounds of a language, most common first (English: its hand-made order). */
export function languageVowels(code: string): readonly VowelInfo[] {
  if (code === 'en_US') return ENGLISH_VOWELS;
  let palette = palettes.get(code);
  if (!palette) {
    palette = vowelPalette((entries[code]?.vowels ?? []).slice(0, 24));
    palettes.set(code, palette);
  }
  return palette;
}
