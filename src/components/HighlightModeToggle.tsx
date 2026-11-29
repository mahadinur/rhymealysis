import styles from './HighlightModeToggle.module.css';

export type HighlightMode = 'all' | 'rhymes';

const OPTIONS: ReadonlyArray<{ value: HighlightMode; label: string; hint: string }> = [
  { value: 'all', label: 'All sounds', hint: 'Colour every syllable by its vowel sound' },
  {
    value: 'rhymes',
    label: 'Rhymes only',
    hint: 'Only colour syllables that rhyme with something nearby',
  },
];

interface HighlightModeToggleProps {
  mode: HighlightMode;
  onChange: (mode: HighlightMode) => void;
}

export function HighlightModeToggle({ mode, onChange }: HighlightModeToggleProps) {
  return (
    <div className={styles.toggle} role="radiogroup" aria-label="Highlight">
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={mode === option.value}
          title={option.hint}
          className={styles.option}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
