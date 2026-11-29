import { describe, expect, it } from 'vitest';
import { splitSpelling } from './spelling';

describe('splitSpelling', () => {
  it('returns single-syllable words whole, including ones ending in a vowel', () => {
    // Regression: the original version dropped the last syllable of these and left them uncoloured.
    for (const word of ['the', 'me', 'be', 'go', 'so', 'you', 'I', 'a', 'free', 'see']) {
      expect(splitSpelling(word, 1)).toEqual([word]);
    }
  });

  it('splits words that end in a vowel letter', () => {
    expect(splitSpelling('tomato', 3)).toEqual(['to', 'ma', 'to']);
    expect(splitSpelling('maybe', 2)).toEqual(['may', 'be']);
    expect(splitSpelling('city', 2)).toEqual(['ci', 'ty']);
  });

  it('folds silent e into the syllable before it', () => {
    expect(splitSpelling('lonely', 2)).toEqual(['lone', 'ly']);
    expect(splitSpelling('every', 2)).toEqual(['eve', 'ry']);
    expect(splitSpelling('timeless', 2)).toEqual(['time', 'less']);
  });

  it('splits vowel pairs that are pronounced separately', () => {
    expect(splitSpelling('going', 2)).toEqual(['go', 'ing']);
    expect(splitSpelling('being', 2)).toEqual(['be', 'ing']);
    expect(splitSpelling('lion', 2)).toEqual(['li', 'on']);
  });

  it('cuts consonant clusters at natural points', () => {
    expect(splitSpelling('monster', 2)).toEqual(['mon', 'ster']);
    expect(splitSpelling('little', 2)).toEqual(['lit', 'tle']);
    expect(splitSpelling('brother', 2)).toEqual(['bro', 'ther']);
    expect(splitSpelling('singer', 2)).toEqual(['sing', 'er']);
    expect(splitSpelling('people', 2)).toEqual(['peo', 'ple']);
    expect(splitSpelling('table', 2)).toEqual(['ta', 'ble']);
  });

  it('treats the u after q as a consonant', () => {
    expect(splitSpelling('quiet', 2)).toEqual(['qui', 'et']);
    expect(splitSpelling('queen', 1)).toEqual(['queen']);
  });

  it('keeps the original capitalisation and characters', () => {
    expect(splitSpelling('Shining', 2)).toEqual(['Shi', 'ning']);
    expect(splitSpelling("rollin'", 2)).toEqual(['rol', "lin'"]);
    expect(splitSpelling('Tomato', 3)?.join('')).toBe('Tomato');
  });

  it('returns null when the spelling cannot match the syllable count', () => {
    expect(splitSpelling('rhythm', 2)).toBeNull();
    expect(splitSpelling('cat', 0)).toBeNull();
  });
});
