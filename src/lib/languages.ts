/**
 * Every language Rhymealysis supports, and the handful of settings that differ
 * between them. The pronunciation data comes from ipa-dict
 * (https://github.com/open-dict-data/ipa-dict); `npm run build:languages`
 * turns it into the files in public/lang. ipa-dict covers ~30 languages, so
 * adding another is mostly a matter of adding its entry here and rebuilding.
 *
 * Import-free at runtime on purpose: the build script runs this file directly with Node.
 */
import type { PhonologyConfig } from './phonology';

export interface LanguageConfig {
  code: string;
  /** English name, shown in the language menu. */
  name: string;
  /** The language's own name for itself. */
  nativeName: string;
  /** BCP 47 tag for lowercasing and the `lang` attribute. */
  locale: string;
  phonology: PhonologyConfig;
  /** Whether the word list marks lexical stress. */
  marksStress: boolean;
  /**
   * Where a word's rhyme starts when stress isn't marked: on its last syllable
   * ("final", French) or the one before ("penultimate", Spanish).
   */
  unmarkedStress: 'final' | 'penultimate';
  /**
   * Which syllable is actually said loudest, for the English-style respelling,
   * when the word list doesn't mark it. Default: `unmarkedStress`. "spanish":
   * the last syllable but one after a final vowel, n or s, else the last. "none"
   * for languages without a clear stressed syllable (Hindi).
   */
  spokenStress?: 'initial' | 'final' | 'penultimate' | 'spanish' | 'none';
  /** The most sounds one written character can stand for, for spelling alignment. */
  maxSoundsPerLetter?: number;
  /** Short grammatical words that only count as rhymes at the end of a line. */
  functionWords?: string;
  /**
   * Letter groups that spell one sound and shouldn't be split across syllables,
   * space-separated (German "sch", Spanish "ll"). Doubled consonants are split
   * ("ac|com") unless listed here.
   */
  letterGroups?: string;
  /** Uses the hand-tuned English spelling rules and contraction handling. */
  english?: boolean;
  /**
   * Written in Chinese characters: no spaces between words, so words are found by
   * dictionary lookup, and each character is one syllable. The hover bar shows pinyin.
   */
  han?: boolean;
  /**
   * Hand-picked example words for the vowel legend, by vowel key. Otherwise the
   * build script picks them, by spelling alone, which can't tell a pleasant
   * word from an unfortunate one.
   */
  vowelExamples?: Readonly<Record<string, string>>;
  /**
   * Where the build script gets the word list. Default: ipa-dict's `<code>.txt`.
   * WikiPron lists (https://github.com/CUNY-CL/wikipron) have spaces between
   * sounds and no stress marks.
   */
  source?: {
    file: string;
    format: 'ipa-dict' | 'wikipron';
    /**
     * For WikiPron lists without stress: the vowels that only appear stressed,
     * because unstressed ones are reduced (Russian о → ɐ/ə). See `markStress`
     * in scripts/build-languages.ts.
     */
    stressedVowels?: string;
    /** Of those, ones that can also appear unstressed at the very end of a word (Russian е). */
    unreliableFinal?: string;
    /** Of those, ones that can also appear unstressed elsewhere (Russian ю after й). */
    unreliable?: string;
    /**
     * Rare or old-fashioned ways of writing a sound, and the usual way
     * (Polish ɨ → ɘ for "y"), so the whole word list transcribes alike.
     * The usual way may be several sounds, space-separated.
     */
    replace?: Readonly<Record<string, string>>;
    /**
     * Chinese: the everyday reading of characters whose dictionary entries put a
     * rarer one first and whose compounds mislead too (还 hái, not huán).
     */
    readings?: Readonly<Record<string, string>>;
    /** How to choose between a word's transcriptions when stress doesn't decide. */
    variants?: {
      /** Avoid ones ending in this sound (Polish final ę is said "e", not "ew̃"). */
      avoidFinal?: string;
      /** Otherwise prefer ones with more of this sound (Polish ą/ę before s, z: "ow̃", not "on"). */
      prefer?: string;
    };
  };
}

/**
 * Mandarin syllable finals (as ipa-dict writes them) grouped into the rhyme
 * groups songwriters use (the "thirteen tracks", 十三辙), each named by its
 * pinyin final. A glide after the initial (花 xwa, 家 tɕja) is written as a
 * consonant, so it's already left out; one written as a vowel (快 kʰuaɪ) is
 * folded in here.
 */
const MANDARIN_FINALS: Readonly<Record<string, string>> = {
  a: 'a', // 发花: a ia ua
  ɔ: 'o', // 梭波: o uo e
  uɔ: 'o',
  ɤ: 'o',
  ɛ: 'ie', // 乜斜: ie üe
  œ: 'ie',
  i: 'i', // 一七: i ü, and the "i" of zhi, chi, shi, ri, zi, ci, si
  y: 'i',
  ɚ: 'i',
  ɯ: 'i',
  u: 'u', // 姑苏
  aɪ: 'ai', // 怀来: ai uai
  uaɪ: 'ai',
  eɪ: 'ei', // 灰堆: ei ui
  ɑʊ: 'ao', // 遥条: ao iao
  oʊ: 'ou', // 由求: ou iu
  an: 'an', // 言前: an ian uan üan
  ɛn: 'an',
  œn: 'an',
  ən: 'en', // 人辰: en in un ün
  ɪn: 'en',
  uən: 'en',
  yn: 'en',
  ɑŋ: 'ang', // 江阳: ang iang uang
  ɤŋ: 'eng', // 中东: eng ing ong iong
  ɪŋ: 'eng',
  ʊŋ: 'eng',
  aɻ: 'er', // 儿
};

const ENGLISH_FUNCTION_WORDS =
  'a an the and or but nor so if as at by for from in into of off on onto to up with ' +
  'i me my we us our you your he him his she her it its they them their this that these those ' +
  "is am are was were be been being do does did have has had not no can will would i'm it's " +
  "that's there their there's what who just than then where when while why how";

export const LANGUAGES: readonly LanguageConfig[] = [
  {
    code: 'en_US',
    name: 'English (US)',
    nativeName: 'English',
    locale: 'en-US',
    phonology: { diphthongs: ['aɪ', 'aʊ', 'eɪ', 'oʊ', 'ɔɪ'], ingFamily: true },
    letterGroups: 'ch sh th ph wh gh ck qu',
    marksStress: true,
    unmarkedStress: 'final',
    functionWords: ENGLISH_FUNCTION_WORDS,
    english: true,
  },
  {
    code: 'de',
    name: 'German',
    nativeName: 'Deutsch',
    locale: 'de',
    phonology: {},
    letterGroups: 'sch ch ck ph th qu',
    marksStress: true,
    unmarkedStress: 'penultimate',
    functionWords:
      'der die das den dem des ein eine einen einem einer und oder aber zu in im an am auf aus mit von für ist bin bist sind ich du er sie es wir ihr mich dich mir dir nicht kein so wie',
  },
  {
    code: 'fr_FR',
    name: 'French (France)',
    nativeName: 'Français',
    locale: 'fr-FR',
    phonology: {},
    letterGroups: 'ch ph gn qu gu ou au eau ai ei oi eu œu',
    marksStress: false,
    unmarkedStress: 'final',
    functionWords:
      "le la les l' de des du d' un une et ou à au aux en que qu' qui ne n' pas je j' tu il elle on nous vous ils elles me m' te t' se s' ce c' mon ma mes ton ta tes son sa ses est",
  },
  {
    code: 'fr_QC',
    name: 'French (Québec)',
    nativeName: 'Français',
    locale: 'fr-CA',
    phonology: {},
    letterGroups: 'ch ph gn qu gu ou au eau ai ei oi eu œu',
    marksStress: false,
    unmarkedStress: 'final',
    functionWords:
      "le la les l' de des du d' un une et ou à au aux en que qu' qui ne n' pas je j' tu il elle on nous vous ils elles me m' te t' se s' ce c' mon ma mes ton ta tes son sa ses est",
  },
  {
    code: 'es_ES',
    name: 'Spanish (Spain)',
    nativeName: 'Español',
    locale: 'es-ES',
    phonology: { diphthongs: ['ai', 'ei', 'oi', 'au', 'eu', 'ou'] },
    letterGroups: 'ch ll rr qu gu',
    marksStress: true,
    unmarkedStress: 'penultimate',
    spokenStress: 'spanish',
    functionWords:
      'el la los las lo un una y o a de del al en que se no me te le les mi tu su yo tú él es por con',
  },
  {
    code: 'es_MX',
    name: 'Spanish (Mexico)',
    nativeName: 'Español',
    locale: 'es-MX',
    phonology: { diphthongs: ['ai', 'ei', 'oi', 'au', 'eu', 'ou'] },
    letterGroups: 'ch ll rr qu gu',
    marksStress: true,
    unmarkedStress: 'penultimate',
    spokenStress: 'spanish',
    functionWords:
      'el la los las lo un una y o a de del al en que se no me te le les mi tu su yo tú él es por con',
  },
  {
    code: 'ru',
    name: 'Russian',
    nativeName: 'Русский',
    locale: 'ru',
    phonology: {},
    marksStress: true,
    unmarkedStress: 'final',
    source: {
      file: 'rus_cyrl_narrow.tsv',
      format: 'wikipron',
      stressedVowels: 'aoeuiæɵʉɛɔ',
      unreliableFinal: 'e',
      unreliable: 'ʉ',
    },
    functionWords:
      'и в во не на я он она оно они мы вы ты что с со как а но к ко по из у за от о об же бы ли то мне меня тебя мой моя твой твоя',
  },
  {
    code: 'pl',
    name: 'Polish',
    nativeName: 'Polski',
    locale: 'pl',
    phonology: {},
    // Polish stress is almost always on the next-to-last syllable.
    marksStress: false,
    unmarkedStress: 'penultimate',
    letterGroups: 'ch cz dz dź dż rz sz',
    source: {
      file: 'pol_latn_broad.tsv',
      format: 'wikipron',
      replace: {
        ɨ: 'ɘ',
        ɫ: 'w',
        e: 'ɛ',
        o: 'ɔ',
        r̝: 'ʐ',
        ɒ: 'ɔ',
        é: 'ɛ',
        ã: 'a',
        ɛ̃: 'ɛ w̃',
        ɔ̃: 'ɔ w̃',
        '‿': '',
      },
      variants: { avoidFinal: 'w̃', prefer: 'w̃' },
    },
    functionWords:
      'i w we z ze na nie się to że do o a ale jak co od po za u tak już mi mnie ja ty on ona ono my wy oni one ich jest był być ten ta te tym tej mój moja twój twoja jej go mu',
  },
  {
    code: 'hi',
    name: 'Hindi',
    nativeName: 'हिन्दी',
    locale: 'hi',
    phonology: {},
    // Hindi stress is weak; rhymes rest on the last syllable (often followed by a repeated refrain word).
    marksStress: false,
    unmarkedStress: 'final',
    spokenStress: 'none',
    // A consonant letter can carry its vowel and the next syllable's doubled consonant (ह in मोहब्बत: ɦəb).
    maxSoundsPerLetter: 3,
    source: { file: 'hin_deva_broad.tsv', format: 'wikipron' },
    // today, tomorrow, heart, game, song, joy, peacock, far, why, in, mother, is, and, am
    vowelExamples: {
      ɑː: 'आज',
      ə: 'कल',
      ɪ: 'दिल',
      eː: 'खेल',
      iː: 'गीत',
      ʊ: 'सुख',
      oː: 'मोर',
      uː: 'दूर',
      õː: 'क्यों',
      ẽː: 'में',
      ɑ̃ː: 'माँ',
      ɛː: 'है',
      ɔː: 'और',
      ũː: 'हूँ',
    },
    functionWords:
      'है हैं था थी थे हो का की के को में से पर ने और भी तो ही ना न क्या यह वह ये वो मैं तू तुम हम मेरा मेरी मेरे तेरा तेरी तेरे',
  },
  {
    code: 'bn',
    name: 'Bengali (Bangladesh)',
    nativeName: 'বাংলা',
    locale: 'bn-BD',
    phonology: {},
    // Bengali stresses a word's first syllable lightly; rhymes rest on the last one.
    marksStress: false,
    unmarkedStress: 'final',
    spokenStress: 'initial',
    // The Dhaka pronunciation, as spoken in Bangladesh.
    source: {
      file: 'ben_beng_dhaka_broad.tsv',
      format: 'wikipron',
      replace: {
        // Glides written as non-syllabic vowels (ভাই bʱai̯) are the consonants y and w.
        i̯: 'j',
        e̯: 'j',
        u̯: 'w',
        o̯: 'w',
        ʊ̯: 'w',
        // Bengali vowels have no length, and a few sounds are written several ways.
        aː: 'a',
        iː: 'i',
        uː: 'u',
        eː: 'e',
        oː: 'o',
        ɔː: 'ɔ',
        iˑ: 'i',
        uˑ: 'u',
        ä: 'a',
        ā: 'a',
        ɑ: 'a',
        ɛ: 'æ',
        ɒ: 'ɔ',
        ɐ: 'ɔ',
        ə: 'ɔ',
        ɪ: 'i',
        ʊ: 'u',
        '‿': '',
      },
    },
    // today, home, eye, day, flower, country, one
    vowelExamples: { a: 'আজ', ɔ: 'ঘর', o: 'চোখ', i: 'দিন', u: 'ফুল', e: 'দেশ', æ: 'এক' },
    functionWords:
      'আমি তুমি তুই সে এই ওই আর ও না কি কী যে এ তো আছে ছিল হয় করে থেকে দিয়ে আমার তোমার তোর তার',
  },
  {
    code: 'ta',
    name: 'Tamil',
    nativeName: 'தமிழ்',
    locale: 'ta',
    phonology: {},
    // Tamil stresses a word's first syllable lightly; song rhymes rest on the last one.
    marksStress: false,
    unmarkedStress: 'final',
    spokenStress: 'initial',
    source: {
      file: 'tam_taml_broad.tsv',
      format: 'wikipron',
      // A few entries write the usual vowels with other symbols.
      replace: {
        a: 'ɐ',
        ə: 'ɐ',
        aː: 'ɑː',
        əː: 'ɑː',
        i: 'ɪ',
        u: 'ʊ',
        ɯ: 'ʊ',
        ɨ: 'ʊ',
        ɛ: 'e',
        æ: 'e',
        ɛː: 'eː',
        æː: 'eː',
        ɔ: 'o',
        ɒ: 'o',
        ɐʰ: 'ɐ',
        əʰ: 'ɐ',
        hᵄ: 'h',
        ː̪: '',
      },
    },
    // eye, grass, bow, milk, hand, woman, gold, honey, shoulder, flower, fish
    vowelExamples: {
      ɐ: 'கண்',
      ʊ: 'புல்',
      ɪ: 'வில்',
      ɑː: 'பால்',
      ɐɪ: 'கை',
      e: 'பெண்',
      o: 'பொன்',
      eː: 'தேன்',
      oː: 'தோள்',
      uː: 'பூ',
      iː: 'மீன்',
    },
    functionWords: 'நான் நீ நீங்கள் அவன் அவள் அது இது அந்த இந்த என் உன் ஒரு இல்லை தான் என்ன',
  },
  {
    code: 'zh_hans',
    name: 'Chinese (Simplified)',
    nativeName: '简体中文',
    locale: 'zh-Hans',
    phonology: {
      syllableSeparators: true,
      finals: MANDARIN_FINALS,
    },
    // Mandarin has tones rather than stress; songs rhyme on a line's last syllable.
    marksStress: false,
    unmarkedStress: 'final',
    spokenStress: 'none',
    han: true,
    source: {
      file: 'zh_hans.txt',
      format: 'ipa-dict',
      // still, all, give, (verb)-ing, differ, (name prefix) a
      readings: { 还: 'xaɪ˧˥', 都: 'toʊ˥˥', 给: 'keɪ˨˩˦', 着: 'ʈʂɤ˧', 差: 'ʈʂʰa˥˩', 阿: 'a˥˥' },
    },
    // flower, I, night, you, road, love, beautiful, good, walk, sky, heart, light, dream, child
    vowelExamples: {
      a: '花',
      o: '我',
      ie: '夜',
      i: '你',
      u: '路',
      ai: '爱',
      ei: '美',
      ao: '好',
      ou: '走',
      an: '天',
      en: '心',
      ang: '光',
      eng: '梦',
      er: '儿',
    },
    functionWords: '的 了 吗 呢 吧 啊 呀 着 过 地 得 之 和 与 在 是 也 都 就 又',
  },
  {
    code: 'zh_hant',
    name: 'Chinese (Traditional)',
    nativeName: '繁體中文',
    locale: 'zh-Hant',
    phonology: {
      syllableSeparators: true,
      finals: MANDARIN_FINALS,
    },
    // Mandarin has tones rather than stress; songs rhyme on a line's last syllable.
    marksStress: false,
    unmarkedStress: 'final',
    spokenStress: 'none',
    han: true,
    source: {
      file: 'zh_hant.txt',
      format: 'ipa-dict',
      readings: { 還: 'xaɪ˧˥', 都: 'toʊ˥˥', 給: 'keɪ˨˩˦', 著: 'ʈʂɤ˧', 差: 'ʈʂʰa˥˩', 阿: 'a˥˥' },
    },
    vowelExamples: {
      a: '花',
      o: '我',
      ie: '夜',
      i: '你',
      u: '路',
      ai: '愛',
      ei: '美',
      ao: '好',
      ou: '走',
      an: '天',
      en: '心',
      ang: '光',
      eng: '夢',
      er: '兒',
    },
    functionWords: '的 了 嗎 呢 吧 啊 呀 著 過 地 得 之 和 與 在 是 也 都 就 又',
  },
  {
    code: 'tl',
    name: 'Filipino (Tagalog)',
    nativeName: 'Filipino',
    locale: 'fil',
    phonology: {},
    // Most Tagalog words stress the last syllable but one, but songs rhyme on the
    // last syllable alone: bahay / buhay / kamay.
    marksStress: false,
    unmarkedStress: 'final',
    spokenStress: 'penultimate',
    // "ng" is one sound (langit: la·ngit).
    letterGroups: 'ng',
    source: {
      file: 'tgl_latn_broad.tsv',
      format: 'wikipron',
      replace: {
        // The glottal stop isn't written (bata, bataʔ) and rhymes ignore it.
        ʔ: '',
        // A few loanwords use other symbols for the usual sounds.
        ə: 'a',
        ʌ: 'a',
        y: 'i',
        ɹ: 'ɾ',
        ɕ: 'ʃ',
      },
    },
    // love, table, love (pag-ibig), hour, rain
    vowelExamples: { a: 'mahal', e: 'mesa', i: 'ibig', o: 'oras', u: 'ulan' },
    functionWords:
      'ang ng sa si ni ay at na nang mga ko mo ka ako ikaw siya kami tayo kayo sila ito iyan iyon hindi oo po ba pa din rin lang naman kung para ka',
  },
];

export const DEFAULT_LANGUAGE = 'en_US';

export const LANGUAGE_BY_CODE: ReadonlyMap<string, LanguageConfig> = new Map(
  LANGUAGES.map((language) => [language.code, language]),
);

export function languageConfig(code: string): LanguageConfig {
  return LANGUAGE_BY_CODE.get(code) ?? LANGUAGE_BY_CODE.get(DEFAULT_LANGUAGE)!;
}
