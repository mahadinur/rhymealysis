import { describe, expect, it } from 'vitest';
import { syllableToPinyin, toPinyin } from './pinyin';

describe('pinyin', () => {
  it('spells initials, finals and tones', () => {
    expect(toPinyin('ʈʂʊŋ˥˥ kuɔ˧˥')).toBe('zhōngguó');
    expect(toPinyin('ni˨˩˦ xɑʊ˨˩˦')).toBe('nǐhǎo');
    expect(syllableToPinyin('xwa˥˥')).toBe('huā');
    expect(syllableToPinyin('kʰuaɪ˥˩')).toBe('kuài');
    expect(syllableToPinyin('ʂweɪ˥˩')).toBe('shuì');
    expect(syllableToPinyin('ljoʊ˧˥')).toBe('liú');
    expect(syllableToPinyin('tsɯ˨˩˦')).toBe('zǐ');
    expect(syllableToPinyin('ʂɚ˥˩')).toBe('shì');
  });

  it('writes syllables with no initial with y and w', () => {
    expect(syllableToPinyin('i˥˥')).toBe('yī');
    expect(syllableToPinyin('uɔ˨˩˦')).toBe('wǒ');
    expect(syllableToPinyin('jɛ˥˩')).toBe('yè');
    expect(syllableToPinyin('joʊ˨˩˦')).toBe('yǒu');
    expect(syllableToPinyin('ɥœn˨˩˦')).toBe('yuǎn');
    expect(syllableToPinyin('uən˥˩')).toBe('wèn');
    expect(syllableToPinyin('aɻ˧˥')).toBe('ér');
  });

  it('writes ü as u after j, q and x, but not after n and l', () => {
    expect(syllableToPinyin('tɕɥœ˧˥')).toBe('jué');
    expect(syllableToPinyin('ɕɥœn˨˩˦')).toBe('xuǎn');
    expect(syllableToPinyin('ny˨˩˦')).toBe('nǚ');
  });

  it('leaves the neutral tone unmarked, and separates a/o/e syllables', () => {
    expect(toPinyin('uɔ˨˩˦ tɤ˧')).toBe('wǒde');
    expect(toPinyin('ɕi˥˥ an˥˥')).toBe("xī'ān");
  });
});
