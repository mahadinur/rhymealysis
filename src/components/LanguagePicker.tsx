import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { LanguageConfig } from '../lib/languages';
import { Flag } from './Flag';
import styles from './LanguagePicker.module.css';

interface LanguagePickerProps {
  languages: readonly LanguageConfig[];
  value: string;
  onChange: (code: string) => void;
}

/**
 * A select-only combobox (WAI-ARIA pattern) listing languages with their flags.
 * A native <select> can't show images, and Windows doesn't draw flag emoji.
 */
export function LanguagePicker({ languages, value, onChange }: LanguagePickerProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapper = useRef<HTMLDivElement>(null);
  const listId = useId();
  const optionId = (index: number) => `${listId}-option-${index}`;

  const selectedIndex = Math.max(
    0,
    languages.findIndex((l) => l.code === value),
  );
  const selected = languages[selectedIndex];
  const last = languages.length - 1;

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(optionId(active))?.scrollIntoView?.({ block: 'nearest' });
  });

  const show = (index = selectedIndex) => {
    setActive(index);
    setOpen(true);
  };

  const choose = (index: number) => {
    setOpen(false);
    const language = languages[index];
    if (language && language.code !== value) onChange(language.code);
  };

  /** Type-ahead: the next language after `from` whose name starts with `key`. */
  const matching = (key: string, from: number) => {
    const letter = key.toLocaleLowerCase();
    for (let step = 1; step <= languages.length; step++) {
      const index = (from + step) % languages.length;
      if (languages[index]!.name.toLocaleLowerCase().startsWith(letter)) return index;
    }
    return -1;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const { key } = event;
    if (key.length === 1 && key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const index = matching(key, open ? active : selectedIndex);
      if (index >= 0) show(index);
      return;
    }
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(key)) show();
      else if (key === 'Home') show(0);
      else if (key === 'End') show(last);
      else return;
      event.preventDefault();
      return;
    }
    switch (key) {
      case 'ArrowDown':
        setActive((i) => Math.min(last, i + 1));
        break;
      case 'ArrowUp':
        if (event.altKey) choose(active);
        else setActive((i) => Math.max(0, i - 1));
        break;
      case 'Home':
        setActive(0);
        break;
      case 'End':
        setActive(last);
        break;
      case 'Enter':
      case ' ':
        choose(active);
        break;
      case 'Escape':
        // Don't let Escape also close anything behind the menu.
        event.stopPropagation();
        setOpen(false);
        break;
      case 'Tab':
        setOpen(false);
        return;
      default:
        return;
    }
    event.preventDefault();
  };

  if (!selected) return null;

  return (
    <div className={styles.picker} ref={wrapper}>
      <button
        type="button"
        role="combobox"
        className={styles.button}
        aria-label="Language"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? optionId(active) : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
      >
        <Flag code={selected.code} />
        <span className={styles.name}>{selected.name}</span>
        <svg className={styles.chevron} viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth={1.5} />
        </svg>
      </button>
      {open && (
        <ul id={listId} role="listbox" aria-label="Languages" className={styles.list}>
          {languages.map((language, index) => (
            <li
              key={language.code}
              id={optionId(index)}
              role="option"
              aria-selected={language.code === value}
              className={styles.option}
              data-active={index === active || undefined}
              onPointerEnter={() => setActive(index)}
              // Keep focus on the button so the keyboard keeps working.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(index)}
            >
              <Flag code={language.code} />
              <span>{language.name}</span>
              <svg className={styles.check} viewBox="0 0 12 12" aria-hidden="true">
                {language.code === value && (
                  <path
                    d="M2.5 6.5 5 9 9.5 3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.6}
                  />
                )}
              </svg>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
