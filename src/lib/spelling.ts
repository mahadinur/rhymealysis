/**
 * Splits a written word into chunks that line up with its spoken syllables, so
 * each chunk can be coloured by that syllable's vowel.
 *
 * English spelling does not map cleanly onto sound, so this is a heuristic:
 * find the runs of vowel letters, reconcile their number with the number of
 * vowel sounds (silent e's, "-ed", two-vowel spellings like "io" in "lion"),
 * then cut the consonants between them at a natural point.
 */

interface Range {
  start: number;
  end: number;
}

const VOWEL_LETTERS = 'aeiou';
/** Pairs that sound like one consonant and should stay at the start of a syllable. */
const ONSET_DIGRAPHS = new Set(['th', 'sh', 'ch', 'ph', 'wh']);
/** Pairs that sound like one consonant and should stay at the end of a syllable. */
const CODA_DIGRAPHS = new Set(['ck', 'ng', 'gh']);

function isVowelLetter(letters: string, i: number): boolean {
  const char = letters[i];
  if (char === undefined) return false;
  if (char === 'u' && letters[i - 1] === 'q') return false; // the u in "queen" is part of the "kw" sound
  if (VOWEL_LETTERS.includes(char)) return true;
  if (char !== 'y' || i === 0) return false;
  // "y" is a vowel in "my", "day" and "rhythm", but a consonant before another vowel ("beyond").
  const next = letters[i + 1];
  return next === undefined || !VOWEL_LETTERS.includes(next);
}

function findVowelGroups(letters: string): Range[] {
  const groups: Range[] = [];
  for (let i = 0; i < letters.length; i++) {
    if (!isVowelLetter(letters, i)) continue;
    const last = groups.at(-1);
    if (last && last.end === i) last.end = i + 1;
    else groups.push({ start: i, end: i + 1 });
  }
  return groups;
}

/** Index of a vowel group that is probably silent, to fold into the one before it. */
function findSilentGroup(letters: string, groups: readonly Range[]): number {
  const lastIndex = groups.length - 1;
  const last = groups[lastIndex];
  if (last && lastIndex > 0 && letters.slice(last.start, last.end) === 'e') {
    const after = letters.slice(last.end).replace(/'/g, '');
    if (after === '' || after === 's' || after === 'd') return lastIndex; // make, makes, named
  }

  for (let i = 1; i < groups.length; i++) {
    const group = groups[i];
    if (group && letters.slice(group.start, group.end) === 'e') return i; // every, interesting
  }

  return lastIndex;
}

function reconcile(letters: string, initial: readonly Range[], target: number): Range[] | null {
  const groups = initial.map((g) => ({ ...g }));

  while (groups.length > target && groups.length > 1) {
    const silent = findSilentGroup(letters, groups);
    const previous = groups[silent - 1];
    const current = groups[silent];
    if (!previous || !current) break;
    previous.end = current.end;
    groups.splice(silent, 1);
  }

  while (groups.length < target) {
    // Two vowel letters often sound as two syllables: "li-on", "go-ing", "cre-ate".
    let widest = -1;
    for (let i = 0; i < groups.length; i++) {
      const group = groups[i]!;
      const best = groups[widest];
      if (
        group.end - group.start >= 2 &&
        (!best || group.end - group.start > best.end - best.start)
      ) {
        widest = i;
      }
    }
    const group = groups[widest];
    if (!group) break;
    groups.splice(
      widest,
      1,
      { start: group.start, end: group.start + 1 },
      { start: group.start + 1, end: group.end },
    );
  }

  return groups.length === target ? groups : null;
}

/** Where to cut the consonants between two vowel groups. */
function syllableBoundary(letters: string, previous: Range, next: Range): number {
  const consonants = next.start - previous.end;
  const isFinalLe =
    next.end === letters.length && letters[next.start] === 'e' && letters[next.start - 1] === 'l';
  if (isFinalLe && consonants >= 2) return next.start - 2; // ta|ble, peo|ple, lit|tle
  let cut = previous.end + Math.floor(consonants / 2); // pa|per, lit|tle, mon|ster
  if (consonants >= 2 && cut > previous.end && cut < next.start) {
    const pair = letters.slice(cut - 1, cut + 1);
    if (ONSET_DIGRAPHS.has(pair))
      cut -= 1; // bro|ther
    else if (CODA_DIGRAPHS.has(pair)) cut += 1; // sing|er, luck|y
  }
  return cut;
}

/**
 * Splits `word` into exactly `syllableCount` chunks that together spell the
 * whole word, or returns `null` if the spelling can't be lined up with that
 * many syllables (e.g. "rhythm", where the m forms its own syllable).
 */
export function splitSpelling(word: string, syllableCount: number): string[] | null {
  if (syllableCount < 1) return null;
  if (syllableCount === 1) return [word];

  const letters = word.toLowerCase();
  const groups = reconcile(letters, findVowelGroups(letters), syllableCount);
  if (!groups) return null;

  const cuts = [0];
  for (let i = 1; i < groups.length; i++) {
    cuts.push(syllableBoundary(letters, groups[i - 1]!, groups[i]!));
  }
  cuts.push(word.length);

  return groups.map((_, i) => word.slice(cuts[i], cuts[i + 1]));
}
