import { describe, expect, it } from 'vitest';
import { lookupArabic, restoreArabicMarks, stripArabicMarks } from './arabic';

/** A tiny word list, as the build script leaves it: bare spellings, no prefixed forms. */
const words = new Map([
  ['شمس', 'ʃams'],
  ['قمر', 'qamar'],
  ['كتاب', 'kitaːb'],
  ['قلب', 'qalb'],
  ['حبيبة', 'ħabiːba'],
  ['انا', 'ʔanaː'], // the build keeps the plain-alef spelling when both read the same
  ['مدرسة', 'madrasa'],
  ['حب', 'ħubb'],
]);
const lookup = (word: string) => lookupArabic(words, word);

describe('lookupArabic', () => {
  it('finds words as written, and as commonly typed', () => {
    expect(lookup('قمر')).toBe('qamar');
    expect(lookup('أنا')).toBe('ʔanaː'); // أ looked up as a plain ا
    expect(lookup('مدرسه')).toBe('madrasa'); // ه for a final ة
  });

  it('adds the article, assimilating it to "sun letters"', () => {
    expect(lookup('القمر')).toBe('alqamar');
    expect(lookup('الشمس')).toBe('aʃʃams');
    expect(lookup('للشمس')).toBe('liʃʃams'); // ل + ال, written لل
  });

  it('adds prefixes, which take the article’s vowel', () => {
    expect(lookup('والشمس')).toBe('waʃʃams');
    expect(lookup('وبالكتاب')).toBe('wabilkitaːb');
    expect(lookup('فقلب')).toBe('faqalb');
  });

  it('adds pronoun endings, with ة becoming ت before them', () => {
    expect(lookup('قلبي')).toBe('qalbiː');
    expect(lookup('حبك')).toBe('ħubbak');
    expect(lookup('حبيبتي')).toBe('ħabiːbatiː');
    expect(lookup('وقلبها')).toBe('waqalbhaː');
  });

  it("doesn't take apart too little to be a word", () => {
    expect(lookup('بحب')).toBeUndefined(); // ب + حب would leave a two-letter root
    expect(lookup('زهرة')).toBeUndefined();
  });
});

describe('vowel marks', () => {
  it('are ignored for lookups, and kept with their letters when a word is split', () => {
    expect(stripArabicMarks('قَلْبِي')).toBe('قلبي');
    expect(stripArabicMarks('حـــب')).toBe('حب'); // tatweel
    expect(restoreArabicMarks('قَلْبِي', ['قل', 'بي'])).toEqual(['قَلْ', 'بِي']);
  });
});
