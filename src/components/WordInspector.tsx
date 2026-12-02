import type { WordToken } from '../lib/analyze';
import type { LanguageConfig } from '../lib/languages';
import { toPinyin } from '../lib/pinyin';
import { respell } from '../lib/respell';
import type { Stress } from '../lib/phonology';
import { OVERFLOW_STYLE, type VowelStyle } from '../lib/vowels';
import styles from './WordInspector.module.css';

const STRESS_LABEL: Record<Stress, string> = {
  primary: 'primary stress',
  secondary: 'secondary stress',
  none: 'unstressed',
};

interface WordInspectorProps {
  word: WordToken | undefined;
  /** The words this one rhymes with, if any. */
  rhymesWith: readonly string[];
  palette: ReadonlyMap<string, VowelStyle>;
  language: LanguageConfig;
}

export function WordInspector({ word, rhymesWith, palette, language }: WordInspectorProps) {
  if (!word) {
    return (
      <div className={styles.inspector} aria-live="polite">
        <span className={styles.hint}>Hover over a word to see how it's pronounced.</span>
      </div>
    );
  }

  const { pronunciation } = word;
  // Chinese readers know pinyin; everyone else gets an English-style respelling.
  const respelling = !pronunciation
    ? ''
    : language.han
      ? toPinyin(pronunciation.ipa)
      : respell(pronunciation.ipa, language);
  return (
    <div className={styles.inspector} aria-live="polite">
      <span className={styles.word}>{word.text}</span>
      {pronunciation ? (
        <>
          <span className={styles.ipa}>/{pronunciation.ipa}/</span>
          {respelling && (
            <span
              className={styles.respelling}
              title={
                language.han
                  ? 'Pinyin, with tone marks'
                  : 'Roughly how it sounds, spelled the English way. The loudest syllable is in capitals.'
              }
            >
              <span className={styles.respellingLabel}>
                {language.han ? 'pinyin' : 'sounds like'}
              </span>
              <span className={styles.respellingText}>{respelling}</span>
            </span>
          )}
          {pronunciation.estimated && (
            <span
              className={styles.badge}
              title="Not in the dictionary: predicted from the spelling"
            >
              estimated
            </span>
          )}
          <span className={styles.nuclei}>
            {pronunciation.nuclei.map((nucleus, i) => {
              const info = palette.get(nucleus.vowel) ?? OVERFLOW_STYLE;
              return (
                <span
                  key={i}
                  className={styles.nucleus}
                  title={
                    language.han ? `rhyme group “${nucleus.vowel}”` : STRESS_LABEL[nucleus.stress]
                  }
                  style={{
                    color: info?.color,
                    backgroundColor: info?.background,
                    fontWeight: nucleus.stress === 'primary' ? 800 : 500,
                  }}
                >
                  {nucleus.stress === 'primary' ? 'ˈ' : nucleus.stress === 'secondary' ? 'ˌ' : ''}
                  {nucleus.vowel}
                  {nucleus.tone}
                </span>
              );
            })}
          </span>
          <span
            className={styles.note}
            title={rhymesWith.length > 0 ? `rhymes with ${rhymesWith.join(', ')}` : undefined}
          >
            {rhymesWith.length > 0 ? (
              <>
                rhymes with <span className={styles.partners}>{rhymesWith.join(', ')}</span>
              </>
            ) : (
              'no rhyme nearby'
            )}
          </span>
          {word.approximate && (
            <span className={styles.note}>
              spelling couldn't be split, coloured by the stressed vowel
            </span>
          )}
        </>
      ) : (
        <span className={styles.note}>no pronunciation available</span>
      )}
    </div>
  );
}
