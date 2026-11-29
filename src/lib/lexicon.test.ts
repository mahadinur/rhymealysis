import { describe, expect, it } from 'vitest';
import { testLanguage, testLexicon } from '../test/languages';
import { parseWordList, pronunciationOf } from './dictionary';
import { languageVowels } from './languageCatalog';
import { AVAILABLE_LANGUAGES } from './languageCatalog';

const split = (code: string, word: string) => {
  const lexicon = testLexicon(code);
  const pronunciation = lexicon.lookup(word)!;
  return lexicon.splitSpelling(word, pronunciation);
};

describe('parseWordList', () => {
  it('reads word<TAB>ipa lines, keeping the first of duplicates', () => {
    const words = parseWordList('rhyme\tˈɹaɪm\r\ntime\tˈtaɪm\nrhyme\tx\n\n');
    expect([...words]).toEqual([
      ['rhyme', 'ˈɹaɪm'],
      ['time', 'ˈtaɪm'],
    ]);
  });
});

describe('English lookups', () => {
  const english = testLexicon('en_US');

  it('ignores case, curly apostrophes and quote marks', () => {
    expect(english.lookup('RHYME')?.ipa).toBe('ˈɹaɪm');
    expect(english.lookup("'rhyme'")?.ipa).toBe('ˈɹaɪm');
    expect(english.lookup('’cause')).toBeDefined();
  });

  it('prefers the weak form of "a"', () => {
    expect(english.lookup('a')?.nuclei.map((n) => n.vowel)).toEqual(['ə']);
  });

  it('derives contractions and possessives from the base word', () => {
    expect(english.lookup("rhyme's")?.ipa).toBe('ˈɹaɪmz');
    expect(english.lookup('Rhyme’ll')?.nuclei.map((n) => n.vowel)).toEqual(['aɪ']);
  });

  it('understands dropped g endings', () => {
    expect(english.lookup("rollin'")?.nuclei.at(-1)?.vowel).toBe('ɪ');
    expect(english.lookup('rollin')?.ipa).toMatch(/ɫɪn$/);
  });

  it('flags estimated pronunciations', () => {
    expect(english.lookup('shmoney')).toBeUndefined();
    expect(english.estimate('shmoney')?.estimated).toBe(true);
  });
});

describe('looking up words in other languages', () => {
  it('finds accented and capitalised words', () => {
    expect(testLexicon('de').lookup('Straße')).toBeDefined();
    expect(
      testLexicon('fr_FR')
        .lookup('Été')
        ?.nuclei.map((n) => n.vowel),
    ).toEqual(['e', 'e']);
    expect(testLexicon('es_ES').lookup('CORAZÓN')).toBeDefined();
  });
});

describe('Russian', () => {
  const russian = testLexicon('ru');
  const stressed = (word: string) =>
    russian.lookup(word)?.nuclei.find((n) => n.stress === 'primary')?.vowel;

  it('knows where the stress falls, from vowel reduction', () => {
    expect(stressed('любовь')).toBe('o'); // любо́вь
    expect(stressed('здравствуйте')).toBe('a'); // здра́вствуйте
    expect(stressed('хорошо')).toBe('o'); // хорошо́
    expect(russian.lookup('хорошо')?.nuclei.map((n) => n.vowel)).toEqual(['ə', 'ɐ', 'o']);
  });

  it('finds words written with е instead of ё', () => {
    expect(russian.lookup('еще')?.ipa).toBe(russian.lookup('ещё')?.ipa);
  });

  it('splits Cyrillic spelling', () => {
    const split = (word: string) => russian.splitSpelling(word, russian.lookup(word)!);
    expect(split('любовь')).toEqual(['лю', 'бовь']);
    expect(split('молоко')).toEqual(['мо', 'ло', 'ко']);
  });
});

describe('Polish', () => {
  const polish = testLexicon('pl');

  it('uses the standard pronunciation when Wiktionary lists several', () => {
    expect(polish.lookup('szczęście')?.ipa).toBe('ʂt͡ʂɛw̃ɕt͡ɕɛ');
    expect(polish.lookup('idę')?.ipa).toBe('idɛ'); // final ę is said "e"
    expect(polish.lookup('rzeka')?.ipa).toBe('ʐɛka');
    expect(polish.lookup('słowo')?.ipa).toBe('swɔvɔ');
  });

  it('splits spelling, keeping letter groups like "rz" and "cz" together', () => {
    const split = (word: string) => polish.splitSpelling(word, polish.lookup(word)!);
    expect(split('marzenia')).toEqual(['ma', 'rze', 'nia']);
    expect(split('szczęście')).toEqual(['szczę', 'ście']);
    expect(split('chrząszcz')).toEqual(['chrząszcz']);
  });
});

describe('Arabic', () => {
  const arabic = testLexicon('ar');
  const ipa = (word: string) => arabic.lookup(word)?.ipa;

  it('reads everyday words, with or without vowel marks', () => {
    expect(ipa('قلب')).toBe('qalb'); // the noun "heart", not the verb qalaba
    expect(ipa('قَلْبِي')).toBe('qalbiː');
    expect(ipa('الشمس')).toBe('aʃʃams');
    expect(ipa('والشمس')).toBe('waʃʃams');
    expect(ipa('عيونك')).toBe('ʕujuːnak');
    expect(ipa('حبيبتي')).toBe('ħabiːbatiː');
    expect(ipa('مدرسه')).toBe('madrasa');
  });

  it('splits words into syllables that keep their letters joined, and their marks', () => {
    const split = (word: string) => arabic.splitSpelling(word, arabic.lookup(word)!);
    expect(split('قلبي')).toEqual(['قل', 'بي']);
    expect(split('قَلْبِي')).toEqual(['قَلْ', 'بِي']);
    expect(split('حبيبي')).toEqual(['ح', 'بي', 'بي']);
  });
});

describe('splitting spelling', () => {
  it('uses the hand-tuned rules for English, and the general splitter when they give up', () => {
    expect(split('en_US', 'accommodated')).toEqual(['ac', 'com', 'mo', 'da', 'ted']);
    expect(split('en_US', 'rhythm')).toEqual(['rhy', 'thm']);
    expect(split('en_US', 'prism')).toEqual(['pri', 'sm']);
  });

  it('uses the general splitter for other languages', () => {
    expect(split('es_MX', 'corazón')).toEqual(['co', 'ra', 'zón']);
    expect(split('fr_FR', 'chanson')).toEqual(['chan', 'son']);
    expect(split('de', 'Abenteuer')).toEqual(['A', 'ben', 'teu', 'er']);
  });
});

describe('bundled language data', () => {
  it('has a word list and vowel palette for every language in the menu', () => {
    expect(AVAILABLE_LANGUAGES.map((l) => l.code)).toEqual([
      'en_US',
      'de',
      'fr_FR',
      'fr_QC',
      'es_ES',
      'es_MX',
      'ru',
      'pl',
      'ar',
    ]);
    for (const { code } of AVAILABLE_LANGUAGES) {
      expect(testLanguage(code).words.size, code).toBeGreaterThan(50_000);
      expect(languageVowels(code).length, code).toBeGreaterThanOrEqual(5);
    }
  });

  it('colours every vowel sound in the English word list', () => {
    const english = testLanguage('en_US');
    const known = new Set(languageVowels('en_US').map((v) => v.key));
    const unknown = new Set<string>();
    for (const ipa of english.words.values()) {
      for (const n of pronunciationOf(ipa, english.config.phonology).nuclei) {
        if (!known.has(n.vowel)) unknown.add(n.vowel);
      }
    }
    expect([...unknown]).toEqual([]);
  });

  it('uses example words that actually contain their sound', () => {
    for (const { code } of AVAILABLE_LANGUAGES) {
      const lexicon = testLexicon(code);
      for (const { key, example } of languageVowels(code)) {
        if (!example) continue;
        const vowels = lexicon.lookup(example)?.nuclei.map((n) => n.vowel);
        expect(vowels, `${code}: ${example} should contain ${key}`).toContain(key);
      }
    }
  });
});
