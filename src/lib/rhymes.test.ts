import { describe, expect, it } from 'vitest';
import { testLexicon } from '../test/languages';
import { analyzeText, type WordToken } from './analyze';
import { findRhymes, rhymeOptionsFor, syllableKey } from './rhymes';

/** Returns the words that take part in a rhyme, marking partial words like "ele[vator]". */
function rhymingWords(text: string, code = 'en_US'): string[] {
  const lexicon = testLexicon(code);
  const lines = analyzeText(text, lexicon);
  const { syllables } = findRhymes(lines, rhymeOptionsFor(lexicon.language));
  return lines
    .flat()
    .filter((t): t is WordToken => t.kind === 'word')
    .flatMap((word) => {
      const count = word.pronunciation?.nuclei.length ?? 0;
      const hits = Array.from({ length: count }, (_, i) => syllables.has(syllableKey(word.id, i)));
      if (!hits.some(Boolean)) return [];
      return [
        hits.every(Boolean)
          ? word.text
          : `${word.text}:${hits.map((h) => (h ? 'x' : '.')).join('')}`,
      ];
    });
}

describe('findRhymes', () => {
  it('finds end rhymes, including alternating ones', () => {
    expect(rhymingWords('Twinkle twinkle little star\nhow I wonder what you are')).toEqual([
      'star',
      'are',
    ]);
    expect(
      rhymingWords(
        'I walk alone at night\nthe city never sleeps\nthe stars are shining bright\nmy secrets it still keeps',
      ),
    ).toEqual(['night', 'sleeps', 'bright', 'secrets:x.', 'keeps']); // secrets / keeps: see below
  });

  it('ignores end words that are too far apart', () => {
    expect(rhymingWords('the night\none\ntwo\nthree\nthe light')).toEqual([]);
  });

  it('finds internal rhymes on the same or neighbouring line', () => {
    expect(rhymingWords('I write at night by the light')).toEqual(['write', 'night', 'light']);
    expect(rhymingWords('stay in your lane\nkeep it the same today')).toEqual([
      'stay',
      'lane',
      'same',
      'today:.x',
    ]);
  });

  it('does not treat a shared vowel with unrelated endings as a rhyme', () => {
    expect(
      rhymingWords('I went to the store to buy some bread and milk\nwe walked along the river'),
    ).toEqual([]);
    // Same stressed vowel, but different full vowels after it: not a rhyme.
    expect(rhymingWords('Te llevo en mi casa\ny canto con mi voz', 'es_MX')).toEqual([]);
  });

  it('rhymes words whose unstressed vowels differ', () => {
    expect(rhymingWords('golden hour\nwe keep rolling')).toEqual(['golden', 'rolling']);
    expect(rhymingWords('money on my mind\nsummer in the sun')).toEqual(['money', 'summer', 'sun']);
  });

  it('rhymes a stressed syllable with a shorter word on the same vowel and consonant', () => {
    // cha·sing / race: eɪ then s
    expect(rhymingWords('chasing the dream\nwinning the race')).toEqual(['chasing:x.', 'race']);
  });

  it('counts a run of three words on one stressed vowel, ending a line, as a rhyme', () => {
    // grind / night / tight / sight: same vowel, different endings, repeated on purpose
    expect(
      rhymingWords(
        'I been on the grind every single night\nholding on tight with the dream in sight',
      ),
    ).toEqual(['grind', 'night', 'tight', 'sight']);
  });

  it('finds internal rhymes close together on one line', () => {
    // æ then k / sh / k: hard consonants after the same vowel, a few syllables apart
    expect(rhymingWords("I'm back with the cash and the stack")).toEqual(['back', 'cash', 'stack']);
    // A shared vowel with unlike consonants after it is not enough: k vs ng.
    expect(rhymingWords('we walked along the river')).toEqual([]);
  });

  it("rhymes from a word's main stress as well as its last one", () => {
    // The word list gives "petty" a light stress on "ty" (ˈpɛˌti); it still rhymes with "ready".
    expect(rhymingWords('she said she is ready\nthe city getting petty')).toContain('petty');
    // ...and "elevator" still rhymes on its last stress, with "later".
    expect(rhymingWords('ride the elevator\nsee you later')).toEqual(['elevator:..xx', 'later']);
  });

  it('rhymes "love" and "above", whose stressed vowel the word list writes as ə', () => {
    expect(rhymingWords('all I need is love\nsent from up above')).toEqual(['love', 'above:.x']);
  });

  it('finds multisyllabic rhymes and extends them across words', () => {
    expect(rhymingWords("Mom's spaghetti and the room is ready")).toEqual([
      'spaghetti:.xx',
      'ready',
    ]);
    expect(rhymingWords('been grinding all day\nit’s shining for us')).toEqual([
      'been',
      'grinding',
      'it’s',
      'shining',
    ]);
  });

  it('ignores function words unless they end a line', () => {
    expect(rhymingWords('it is in the bin with him')).toEqual(['bin', 'him']);
    expect(rhymingWords('I told you it was me\nas far as I can see')).toEqual(['me', 'see']);
  });

  it('does not count repeating the same word as a rhyme', () => {
    expect(rhymingWords('the light\nthe light')).toEqual([]);
    expect(rhymingWords('roses are blue\nviolets are you')).toEqual(['blue', 'you']);
  });

  it('records which words rhyme with each other', () => {
    const lines = analyzeText('the night\nthe light', testLexicon('en_US'));
    const words = lines.flat().filter((t): t is WordToken => t.kind === 'word');
    const night = words.find((w) => w.text === 'night')!;
    const light = words.find((w) => w.text === 'light')!;
    expect(findRhymes(lines).partners.get(night.id)).toEqual([light.id]);
  });

  it('handles empty and unknown input', () => {
    expect(rhymingWords('')).toEqual([]);
    expect(rhymingWords('zzqx blorptang')).toEqual([]);
  });

  it('ignores section headings and does not rhyme across them', () => {
    expect(rhymingWords('[Verse]\nthe night\nthe light\n[Chorus]\nthe sight')).toEqual([
      'night',
      'light',
    ]);
    expect(rhymingWords('[Intro]\n[Outro]')).toEqual([]);
  });
});

describe('findRhymes in other languages', () => {
  it('Spanish: rhymes from the stressed syllable', () => {
    // "razón" / "canción" share two vowels, so the rhyme reaches back a syllable.
    expect(rhymingWords('Te llevo en mi corazón\ny canto esta canción', 'es_MX')).toEqual([
      'corazón:.xx',
      'canción',
    ]);
    // toda / noche / reproche: a run on the stressed o.
    expect(rhymingWords('Bailamos toda la noche\nsin ningún reproche', 'es_ES')).toEqual([
      'toda:x.',
      'noche',
      'reproche:.xx',
    ]);
  });

  it('French: rhymes on the last syllable, ignoring elided articles', () => {
    expect(rhymingWords("Je pense à l'amour\net j'attends le jour", 'fr_FR')).toEqual([
      'amour:.x',
      'jour',
    ]);
  });

  it('German: matches long vowels and stressed syllables', () => {
    expect(rhymingWords('Ich habe dich so lieb\nweil mir nur das blieb', 'de')).toEqual([
      'lieb',
      'blieb',
    ]);
    expect(rhymingWords('Ich gehe in den Wald\nund es ist sehr kalt', 'de')).toEqual([
      'Wald',
      'kalt',
    ]);
  });

  it('Russian: rhymes from the stressed syllable', () => {
    expect(rhymingWords('Ты моя любовь\nи горячая кровь', 'ru')).toEqual(['любовь:.x', 'кровь']);
    expect(rhymingWords('Горит звезда\nи навсегда', 'ru')).toEqual(['звезда', 'навсегда:.xx']);
    expect(rhymingWords('Я иду домой\nпо дороге с тобой', 'ru')).toEqual([
      'домой',
      'дороге:.x.', // a run on the stressed o
      'тобой',
    ]);
  });

  it('Tamil: rhymes on the last syllable, extended back while vowels match', () => {
    expect(rhymingWords('என் இதயம்\nஉன் உதயம்', 'ta')).toEqual(['இதயம்:.xx', 'உதயம்:.xx']);
    expect(rhymingWords('கண்ணில் ஒரு கனவு\nநெஞ்சில் ஒரு நினைவு', 'ta')).toEqual([
      'கண்ணில்:.x',
      'கனவு:..x',
      'நெஞ்சில்:.x',
      'நினைவு:..x',
    ]);
  });

  it('Hindi and Bengali: rhyme on the last syllable', () => {
    expect(rhymingWords('तेरा दिल\nमेरा दिल भी मिल', 'hi')).toEqual(['दिल', 'दिल', 'मिल']);
    expect(rhymingWords('तू मेरा सपना\nतू ही है अपना', 'hi')).toEqual(['सपना:.x', 'अपना:.x']);
    expect(rhymingWords('মনের কথা বলি\nচলো একসাথে চলি', 'bn')).toEqual(['বলি:.x', 'চলি']);
  });

  it('Chinese: rhymes by rhyme group on the last syllable', () => {
    expect(
      rhymingWords('天上的星星不说话\n地上的娃娃想妈妈', 'zh_hans').filter((w) =>
        ['说话', '娃娃', '妈妈'].includes(w.split(':')[0]!),
      ),
    ).toEqual(['说话:.x', '娃娃', '妈妈']);
  });

  it('Filipino: rhymes on the last syllable, extended back across words', () => {
    expect(rhymingWords('ikaw ang aking mahal\nsa puso ko ay dasal', 'tl')).toEqual([
      'mahal',
      'dasal',
    ]);
    // a-a-u-a: "(i)ba sa buhay" / "lang ang tunay"
    expect(rhymingWords('walang iba sa buhay\nikaw lang ang tunay', 'tl')).toEqual([
      'walang:.x', // -ang / lang
      'iba:.x',
      'sa',
      'buhay',
      'lang',
      'ang',
      'tunay',
    ]);
  });

  it('Polish: rhymes from the next-to-last syllable', () => {
    expect(rhymingWords('Kocham cię nad życie\nmówię to skrycie', 'pl')).toEqual([
      'życie',
      'skrycie',
    ]);
    // All three vowels match (a-e-a), so the whole word rhymes.
    expect(rhymingWords('W sercu mam marzenia\nktóre nie mają znaczenia', 'pl')).toEqual([
      'sercu:x.', // a run on the stressed e
      'marzenia',
      'znaczenia',
    ]);
    // Extended back across words while the vowels match: "przez noc" / "(so)bie moc".
    expect(rhymingWords('Idę przez noc\nczuję w sobie moc', 'pl')).toEqual([
      'przez',
      'noc',
      'sobie', // so·bie: the stressed o joins the noc / moc run
      'moc',
    ]);
  });
});
