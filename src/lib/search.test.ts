import { describe, expect, it } from 'vitest';
import { rankResults, searchWords } from './search';

describe('searchWords', () => {
  it('lowercases, drops accents and vowel marks, and splits into words', () => {
    expect(searchWords('Night Train')).toEqual(['night', 'train']);
    expect(searchWords('Café — Déjà vu!')).toEqual(['cafe', 'deja', 'vu']);
    expect(searchWords('Ёлка')).toEqual(['елка']);
    // In Hindi and Bengali the marks are vowels: they stay.
    expect(searchWords('दिल से')).toEqual(['दिल', 'से']);
    expect(searchWords('আমার সোনার বাংলা')).toEqual(['আমার', 'সোনার', 'বাংলা']);
    expect(searchWords('  ...  ')).toEqual([]);
  });
});

describe('rankResults', () => {
  it('puts exact titles first, then titles starting with the query, newest first', () => {
    const song = (id: string, title: string, createdAt: string) => ({
      id,
      title,
      language: 'en_US',
      createdAt,
    });
    const ranked = rankResults('night', [
      song('a', 'Into the Night', '2026-11-03'),
      song('b', 'Night Train', '2026-11-01'),
      song('c', 'Night', '2026-11-02'),
      song('d', 'Nightfall', '2026-11-04'),
    ]);
    expect(ranked.map((r) => r.id)).toEqual(['c', 'd', 'b', 'a']);
  });
});
