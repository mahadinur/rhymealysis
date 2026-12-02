/**
 * Ranks each language's dictionary words by how common they are, so the rhyme
 * builder can list "night" before "nite" and "Knight's":
 *
 *   node scripts/build-word-ranks.ts <FrequencyWords content/2018 folder> [language codes…]
 *
 * The counts come from Hermit Dave's FrequencyWords
 * (https://github.com/hermitdave/FrequencyWords, CC BY-SA 4.0), which counted
 * words in OpenSubtitles. For each language it writes public/lang/<code>.rank.txt.gz:
 * the most common dictionary words, one per line, most common first.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { LANGUAGES } from '../src/lib/languages.ts';

/** More than this and the file grows without changing what the columns show first. */
const MAX_WORDS = 25_000;
const OUTPUT_DIR = 'public/lang';
/** FrequencyWords' names for languages whose code doesn't start with theirs. */
const FREQUENCY_LIST: Readonly<Record<string, string>> = { zh_hans: 'zh_cn', zh_hant: 'zh_tw' };

const [sourceDir, ...codes] = process.argv.slice(2);
if (!sourceDir) {
  console.error(
    'Usage: node scripts/build-word-ranks.ts <FrequencyWords content/2018 folder> [codes…]',
  );
  process.exit(1);
}

for (const language of LANGUAGES) {
  if (codes.length > 0 && !codes.includes(language.code)) continue;
  // Regional variants share their language's counts (fr_QC uses French).
  const short = FREQUENCY_LIST[language.code] ?? language.code.split('_')[0]!;
  const source = [`${short}_50k.txt`, `${short}_full.txt`]
    .map((name) => join(sourceDir, short, name))
    .find((path) => existsSync(path));
  if (!source) {
    console.warn(`${language.code}: no frequency list in ${join(sourceDir, short)}, skipped`);
    continue;
  }

  const dictionary = gunzipSync(readFileSync(join(OUTPUT_DIR, `${language.code}.dict.txt.gz`)))
    .toString('utf8')
    .split('\n')
    .map((line) => line.slice(0, line.indexOf('\t')));
  const known = new Set(dictionary.filter(Boolean));

  const ranked: string[] = [];
  const seen = new Set<string>();
  for (const line of readFileSync(source, 'utf8').split('\n')) {
    const word = line
      .split(' ')[0]!
      .normalize('NFC')
      .toLocaleLowerCase(language.locale)
      .replace(/[‘’]/g, "'");
    if (!word || seen.has(word) || !known.has(word)) continue;
    seen.add(word);
    ranked.push(word);
    if (ranked.length === MAX_WORDS) break;
  }

  const output = join(OUTPUT_DIR, `${language.code}.rank.txt.gz`);
  writeFileSync(output, gzipSync(ranked.join('\n') + '\n', { level: 9 }));
  console.log(`${language.code}: ${ranked.length} ranked words → ${output}`);
}
