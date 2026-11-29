/** Loads the real built language files from public/lang, for tests. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { parseWordList } from '../lib/dictionary';
import { parseModel } from '../lib/g2p';
import { languageConfig } from '../lib/languages';
import { createLexicon, type LanguageData, type Lexicon } from '../lib/lexicon';

// Tests run from the project root.
export const LANG_DIR = join(process.cwd(), 'public/lang/');

export const readLanguageFile = (name: string) => readFileSync(LANG_DIR + name);

const cache = new Map<string, LanguageData>();

export function testLanguage(code: string): LanguageData {
  let data = cache.get(code);
  if (!data) {
    const text = (name: string) => gunzipSync(readLanguageFile(name)).toString('utf8');
    data = {
      config: languageConfig(code),
      words: parseWordList(text(`${code}.dict.txt.gz`)),
      g2p: parseModel(text(`${code}.g2p.txt.gz`)),
    };
    cache.set(code, data);
  }
  return data;
}

export const testLexicon = (code: string): Lexicon => createLexicon(testLanguage(code));
