import type { VowelInfo } from '../lib/vowels';
import styles from './VowelLegend.module.css';

interface VowelLegendProps {
  vowels: readonly VowelInfo[];
  focusedVowel: string | null;
  onFocusVowel: (vowel: string | null) => void;
}

/** One button per vowel sound; clicking one isolates that sound in the lyrics. */
export function VowelLegend({ vowels, focusedVowel, onFocusVowel }: VowelLegendProps) {
  return (
    <nav className={styles.legend} aria-label="Vowel sounds">
      {vowels.map((vowel) => {
        const active = focusedVowel === vowel.key;
        return (
          <button
            key={vowel.key}
            type="button"
            className={styles.item}
            aria-pressed={active}
            title={active ? 'Show all sounds' : `Only highlight the vowel in "${vowel.example}"`}
            onClick={() => onFocusVowel(active ? null : vowel.key)}
            style={{ opacity: focusedVowel && !active ? 0.45 : 1 }}
          >
            <span
              className={styles.swatch}
              style={{ color: vowel.color, backgroundColor: vowel.background }}
            >
              {vowel.key}
            </span>
            <span className={styles.example}>{vowel.example}</span>
          </button>
        );
      })}
    </nav>
  );
}
