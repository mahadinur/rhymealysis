/** Searching shared songs by title. Used by the app and the search API (server/searchHandler.ts). */

/** One search result: enough to show it and open it. */
export interface SearchResult {
  id: string;
  title: string;
  language: string;
}

export const MAX_QUERY_LENGTH = 100;
export const MAX_RESULTS = 20;
/** Queries shorter than this (in letters) aren't sent. */
export const MIN_QUERY_LETTERS = 2;

const MAX_WORDS = 8;
const MAX_WORD_LENGTH = 40;

/** Scripts whose accents are dropped for searching (café → cafe, ё → е). */
const ACCENTED = /(?<=[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}])\p{M}+/gu;

/**
 * The words of a title or query, in the form they're indexed and searched:
 * lowercase, accents dropped from Latin, Greek and Cyrillic letters (in Hindi
 * or Bengali the marks are vowels, so they stay), split at anything that
 * isn't part of a word.
 */
export function searchWords(text: string): string[] {
  const words = text
    .normalize('NFKD')
    .replace(ACCENTED, '')
    .normalize('NFC')
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => word.slice(0, MAX_WORD_LENGTH));
  return [...new Set(words)].slice(0, MAX_WORDS);
}

/**
 * Orders results: titles that start with the query first, then ones with a
 * word starting with each query word in order, then the rest; newest first
 * within each group.
 */
export function rankResults(
  query: string,
  results: readonly (SearchResult & { createdAt?: string })[],
): SearchResult[] {
  const wanted = searchWords(query).join(' ');
  const rank = (title: string) => {
    const words = searchWords(title).join(' ');
    if (words === wanted) return 0;
    if (words.startsWith(wanted)) return 1;
    return 2;
  };
  return [...results]
    .sort(
      (a, b) =>
        rank(a.title) - rank(b.title) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
    )
    .map(({ id, title, language }) => ({ id, title, language }));
}
