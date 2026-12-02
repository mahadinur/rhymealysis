import { describe, expect, it } from 'vitest';
import { languageConfig } from './languages';
import { respell } from './respell';

const say = (code: string, ipa: string) => respell(ipa, languageConfig(code));

describe('respell', () => {
  it('spells English the way dictionaries do', () => {
    expect(say('en_US', 'ˈkæt')).toBe('KAT');
    expect(say('en_US', 'ˈɹaɪm')).toBe('RYM');
    expect(say('en_US', 'ˈhæpi')).toBe('HAP-ee');
    expect(say('en_US', 'ˈbətən')).toBe('BUT-uhn');
    expect(say('en_US', 'əˈdɛɫfiə')).toBe('uh-DEL-fee-uh');
    expect(say('en_US', 'ˈneɪʃən')).toBe('NAY-shuhn');
    expect(say('en_US', 'ˈdʒədʒ')).toBe('JUJ');
    expect(say('en_US', 'ˈaɪs')).toBe('EYES');
  });

  it('folds an English "r" into the vowel before it', () => {
    expect(say('en_US', 'ˈkɑɹ')).toBe('KAR');
    expect(say('en_US', 'ˈjɪɹ')).toBe('YEER');
    expect(say('en_US', 'ˈɔɹəndʒ')).toBe('OR-uhnj');
  });

  it('uses the language’s own stress rule when the word list has no marks', () => {
    expect(say('fr_FR', 'kafe')).toBe('kah-FEH');
    expect(say('pl', 'rɛw̃ka')).toBe('REN-kah');
    expect(say('es_ES', 'notʃe')).toBe('NOH-cheh');
    expect(say('es_ES', 'amoɾ')).toBe('ah-MOHR');
    expect(say('es_ES', 'koɾaˈθon')).toBe('koh-rah-THOHN');
    // Hindi has no clear stressed syllable, so nothing is capitalised.
    expect(say('hi', 'moːɦəbbət̪')).toBe('moh-huhb-buht');
  });

  it('reads a vowel and a following y or w sound as a diphthong', () => {
    expect(say('tl', 'buhaj')).toBe('BOO-hy');
    expect(say('tl', 'ikaw')).toBe('EE-kow');
    expect(say('es_ES', 'aj')).toBe('EYE');
    expect(say('ru', 'mˈoj')).toBe('MOY');
    expect(say('es_ES', 'muj')).toBe('MOOY');
  });

  it('handles nasal vowels, soft consonants and long consonants', () => {
    expect(say('fr_FR', 'ɑ̃fɑ̃')).toBe('ahn-FAHN');
    expect(say('ru', 'nʲˈet')).toBe('NYET');
    expect(say('ru', 'lʲʊbˈofʲ')).toBe('lyoo-BOHF');
    expect(say('ta', 'ɐmːɑː')).toBe('UHM-mah');
    expect(say('hi', 'ɑ̃ːkʰẽː')).toBe('ahn-khayn');
  });

  it('spells German diphthongs and the vocalised r', () => {
    expect(say('de', 'haʊ̯s')).toBe('HOWS');
    expect(say('de', 'bɛːɐ̯')).toBe('BAIR');
    expect(say('de', 'ɪç')).toBe('IKH');
  });

  it('never throws on odd input', () => {
    expect(say('en_US', '')).toBe('');
    expect(say('en_US', 'ˈpst')).toBe('pst');
  });
});
