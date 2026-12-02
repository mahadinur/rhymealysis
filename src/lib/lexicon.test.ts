import { describe, expect, it } from 'vitest';
import { testLanguage, testLexicon } from '../test/languages';
import { analyzeText, type WordToken } from './analyze';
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

describe('Hindi, Bengali and Tamil', () => {
  const hindi = testLexicon('hi');
  const bengali = testLexicon('bn');
  const tamil = testLexicon('ta');
  const split = (lexicon: typeof hindi, word: string) =>
    lexicon.splitSpelling(word, lexicon.lookup(word)!);

  it('reads words from the Wiktionary lists', () => {
    expect(hindi.lookup('दिल')?.ipa).toBe('d̪ɪl');
    expect(hindi.lookup('ज़िंदगी')?.ipa).toBe('d͡ʒɪnd̪əɡiː');
    expect(bengali.lookup('ভালোবাসা')?.ipa).toBe('bʱalobaʃa');
    expect(bengali.lookup('ভাই')?.ipa).toBe('bʱaj'); // the glide is a consonant
    expect(tamil.lookup('காதல்')?.ipa).toBe('kɑːd̪ɐl');
    expect(tamil.lookup('மழை')?.nuclei.map((n) => n.vowel)).toEqual(['ɐ', 'ɐɪ']); // ai is one vowel
  });

  it('splits syllables without breaking a vowel sign or a joined cluster', () => {
    expect(split(hindi, 'ज़िंदगी')).toEqual(['ज़िं', 'द', 'गी']);
    expect(split(hindi, 'तुम्हारा')).toEqual(['तु', 'म्हा', 'रा']);
    expect(split(hindi, 'मोहब्बत')).toEqual(['मो', 'ह', 'ब्बत']);
    expect(split(bengali, 'ভালোবাসা')).toEqual(['ভা', 'লো', 'বা', 'সা']);
    expect(split(tamil, 'பத்தியம்')).toEqual(['ப', 'த்தி', 'யம்']);

    const MARK = /^\p{M}/u;
    const VIRAMA = /[\u094D\u09CD\u0BCD]$/u;
    for (const [lexicon, code] of [
      [hindi, 'hi'],
      [bengali, 'bn'],
      [tamil, 'ta'],
    ] as const) {
      for (const word of [...testLanguage(code).words.keys()].slice(0, 2000)) {
        const pieces = split(lexicon, word);
        if (!pieces) continue;
        pieces.slice(1).forEach((piece) => expect(piece, word).not.toMatch(MARK));
        pieces.slice(0, -1).forEach((piece) => expect(piece, word).not.toMatch(VIRAMA));
      }
    }
  });
});

describe('Filipino (Tagalog)', () => {
  const tagalog = testLexicon('tl');

  it('reads words without the unwritten glottal stop, glides as consonants', () => {
    expect(tagalog.lookup('bata')?.ipa).toBe('bata');
    expect(tagalog.lookup('buhay')?.ipa).toBe('buhaj');
    expect(tagalog.lookup('mga')?.ipa).toBe('maŋa');
  });

  it('estimates words that are not listed', () => {
    expect(tagalog.estimate('aking')?.ipa).toBe('akiŋ');
  });

  it('keeps "ng" together when splitting syllables', () => {
    expect(tagalog.splitSpelling('langit', tagalog.lookup('langit')!)).toEqual(['la', 'ngit']);
  });
});

describe('Chinese', () => {
  const words = (text: string, code = 'zh_hans') =>
    analyzeText(text, testLexicon(code))
      .flat()
      .filter((t): t is WordToken => t.kind === 'word');

  it('splits text into words and colours each character by its rhyme group', () => {
    const tokens = words('天上的星星不说话');
    expect(tokens.map((w) => w.text)).toEqual(['天上', '的', '星星', '不', '说话']);
    expect(tokens.find((w) => w.text === '说话')!.segments).toEqual([
      expect.objectContaining({ text: '说', vowel: 'o' }),
      expect.objectContaining({ text: '话', vowel: 'a' }),
    ]);
  });

  it('reads a character by the word it is in', () => {
    const final = (text: string, word: string) =>
      words(text)
        .find((w) => w.text === word)!
        .pronunciation!.nuclei.map((n) => n.vowel);
    expect(final('我去银行', '银行')).toEqual(['en', 'ang']); // háng
    expect(final('一起行走', '行走')).toEqual(['eng', 'ou']); // xíng
    expect(final('你还好吗', '还好')).toEqual(['ai', 'ao']); // hái, the everyday reading
  });

  it('reads words missing from the dictionary from their characters', () => {
    const china = words('我爱你中国').find((w) => w.text === '中国')!;
    expect(china.pronunciation!.nuclei.map((n) => n.vowel)).toEqual(['eng', 'o']);
  });

  it('works in Traditional characters too', () => {
    expect(words('輕輕的一個吻', 'zh_hant').map((w) => w.segments.map((s) => s.vowel))).toEqual([
      ['eng', 'eng'],
      ['o'],
      ['i', 'o'],
      ['en'],
    ]);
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
      'hi',
      'bn',
      'ta',
      'zh_hans',
      'zh_hant',
      'tl',
    ]);
    for (const { code } of AVAILABLE_LANGUAGES) {
      // The Wiktionary-only lists (Bengali) are much smaller than ipa-dict's.
      expect(testLanguage(code).words.size, code).toBeGreaterThan(5_000);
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
