import { AVAILABLE_LANGUAGES } from '../lib/languageCatalog';
import { languageConfig } from '../lib/languages';
import styles from './LyricsEditor.module.css';
import { ShareButton } from './ShareButton';

interface LyricsEditorProps {
  value: string;
  onChange: (value: string) => void;
  language: string;
  onLanguageChange: (language: string) => void;
  /** Makes a share link for the song and returns it. */
  onShare: () => Promise<string>;
}

export function LyricsEditor({
  value,
  onChange,
  language,
  onLanguageChange,
  onShare,
}: LyricsEditorProps) {
  return (
    <section className={styles.editor} aria-label="Lyrics editor">
      <div className={styles.toolbar}>
        <label htmlFor="lyrics-input" className={styles.label}>
          Lyrics
        </label>
        <div className={styles.actions}>
          <ShareButton onShare={onShare} disabled={!value.trim()} />
          <select
            className={styles.language}
            aria-label="Language"
            value={language}
            onChange={(event) => onLanguageChange(event.target.value)}
          >
            {AVAILABLE_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <textarea
        id="lyrics-input"
        className={styles.textarea}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Paste or write some lyrics…"
        lang={languageConfig(language).locale}
        spellCheck={false}
        autoComplete="off"
      />
    </section>
  );
}
