import { useEffect, useState } from 'react';
import { parseWordList } from '../lib/dictionary';
import { parseModel } from '../lib/g2p';
import { languageConfig } from '../lib/languages';
import type { LanguageData } from '../lib/lexicon';

export type LanguageState =
  | { status: 'loading' }
  | { status: 'ready'; data: LanguageData }
  | { status: 'error'; error: Error };

const loads = new Map<string, Promise<LanguageData>>();

/** Fetches a text file, unpacking it if it's gzip-compressed. */
async function fetchText(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} loading ${url}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // Servers may or may not have unpacked it already; check for the gzip signature.
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new TextDecoder().decode(bytes);
  const stream = new Response(bytes).body!.pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

/** Loads a language's word list and letter-to-sound model, once per session. */
export function loadLanguage(code: string): Promise<LanguageData> {
  let load = loads.get(code);
  if (!load) {
    const base = `${import.meta.env.BASE_URL}lang/${code}`;
    load = Promise.all([fetchText(`${base}.dict.txt.gz`), fetchText(`${base}.g2p.txt.gz`)])
      .then(([words, model]) => ({
        config: languageConfig(code),
        words: parseWordList(words),
        g2p: parseModel(model),
      }))
      .catch((error: unknown) => {
        loads.delete(code); // Allow a retry.
        throw error;
      });
    loads.set(code, load);
  }
  return load;
}

const ranks = new Map<string, Promise<ReadonlyMap<string, number>>>();

/** How common each of a language's words is: word → rank, 0 being the most common. */
export function loadWordRanks(code: string): Promise<ReadonlyMap<string, number>> {
  let load = ranks.get(code);
  if (!load) {
    load = fetchText(`${import.meta.env.BASE_URL}lang/${code}.rank.txt.gz`)
      .then(
        (text) =>
          new Map(
            text
              .split('\n')
              .filter(Boolean)
              .map((word, rank) => [word, rank]),
          ),
      )
      .catch((error: unknown) => {
        ranks.delete(code);
        throw error;
      });
    ranks.set(code, load);
  }
  return load;
}

/** A language's data, loading it in the background the first time it's needed. */
export function useLanguageData(code: string): LanguageState {
  const [results, setResults] = useState<Record<string, LanguageState>>({});

  useEffect(() => {
    let cancelled = false;
    loadLanguage(code).then(
      (data) => !cancelled && setResults((r) => ({ ...r, [code]: { status: 'ready', data } })),
      (error: unknown) =>
        !cancelled &&
        setResults((r) => ({
          ...r,
          [code]: {
            status: 'error',
            error: error instanceof Error ? error : new Error(String(error)),
          },
        })),
    );
    return () => {
      cancelled = true;
    };
  }, [code]);

  return results[code] ?? { status: 'loading' };
}
