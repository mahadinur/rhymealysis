import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AVAILABLE_LANGUAGES } from '../lib/languageCatalog';
import { LanguagePicker } from './LanguagePicker';

function setup(value = 'en_US') {
  const onChange = vi.fn();
  render(<LanguagePicker languages={AVAILABLE_LANGUAGES} value={value} onChange={onChange} />);
  const button = screen.getByRole('combobox', { name: 'Language' });
  return { onChange, button };
}

const activeOption = (button: HTMLElement) =>
  document.getElementById(button.getAttribute('aria-activedescendant')!);

describe('LanguagePicker', () => {
  it('shows the current language with its flag', () => {
    const { button } = setup('de');
    expect(button).toHaveTextContent('German');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button.querySelector('svg')).toBeInTheDocument();
  });

  it('lists every language with a flag, and picks one by clicking', () => {
    const { onChange, button } = setup();
    fireEvent.click(button);
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(AVAILABLE_LANGUAGES.length);
    for (const option of options) expect(option.querySelector('svg')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'English (US)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    fireEvent.click(screen.getByRole('option', { name: 'Russian' }));
    expect(onChange).toHaveBeenCalledWith('ru');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('works from the keyboard', () => {
    const { onChange, button } = setup('en_US');
    fireEvent.keyDown(button, { key: 'ArrowDown' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(activeOption(button)).toHaveTextContent('English (US)');

    fireEvent.keyDown(button, { key: 'ArrowDown' });
    expect(activeOption(button)).toHaveTextContent('German');
    fireEvent.keyDown(button, { key: 'End' });
    expect(activeOption(button)).toHaveTextContent('Bengali (Bangladesh)');
    fireEvent.keyDown(button, { key: 'Home' });
    fireEvent.keyDown(button, { key: 'ArrowUp' });
    expect(activeOption(button)).toHaveTextContent('English (US)');

    // Type-ahead cycles through languages starting with the letter.
    fireEvent.keyDown(button, { key: 's' });
    expect(activeOption(button)).toHaveTextContent('Spanish (Spain)');
    fireEvent.keyDown(button, { key: 's' });
    expect(activeOption(button)).toHaveTextContent('Spanish (Mexico)');

    fireEvent.keyDown(button, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('es_MX');
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes without changing on Escape or a click outside', () => {
    const { onChange, button } = setup();
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: 'ArrowDown' });
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("doesn't report choosing the language that's already selected", () => {
    const { onChange, button } = setup('fr_QC');
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('option', { name: 'French (Québec)' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
