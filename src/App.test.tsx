import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { SETTLE_MS } from './components/SongTabs';
import { RETIRED_SAMPLE_LYRICS } from './hooks/useSongs';
import { SHARE_ID_PATTERN } from './lib/shares';
import { testShareStore } from './test/setup';

describe('App', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  const savedSongs = () =>
    JSON.parse(localStorage.getItem('rhymealysis.songs')!) as {
      songs: { title: string | null; lyrics: string }[];
    };

  const languageMenu = () => screen.getByRole('combobox', { name: 'Language' });
  const chooseLanguage = (name: string) => {
    fireEvent.click(languageMenu());
    fireEvent.click(screen.getByRole('option', { name }));
  };

  it('colours lyrics once the dictionary has loaded, and saves them', async () => {
    const { container } = render(<App />);
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: 'the time of my life' } });

    expect(
      await screen.findByText('time', { selector: '[data-vowel]' }, { timeout: 10_000 }),
    ).toHaveAttribute('data-vowel', 'aɪ');
    expect(container.querySelectorAll('[data-vowel="aɪ"]')).toHaveLength(3);
    expect(savedSongs().songs[0]!.lyrics).toBe('the time of my life');
  });

  it('isolates one vowel sound from the legend', async () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: 'my day' } });
    const day = await screen.findByText('day', { selector: '[data-vowel]' }, { timeout: 10_000 });

    fireEvent.click(screen.getByRole('button', { name: /^aɪ\s*my$/ }));
    expect(day).toHaveStyle({ opacity: '0.15' });
    expect(screen.getByText('my', { selector: '[data-vowel]' })).toHaveStyle({ opacity: '1' });
  });

  it('only colours rhyming words in "Rhymes only" mode, and remembers the choice', async () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Lyrics'), {
      target: { value: 'I sat alone at night\nand drank a glass of milk by the light' },
    });
    await screen.findByText('night', { selector: '[data-vowel]' }, { timeout: 10_000 });
    expect(screen.getByText('milk', { selector: '[data-vowel]' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Rhymes only' }));
    expect(screen.getByText('night', { selector: '[data-vowel]' })).toBeInTheDocument();
    expect(screen.getByText('light', { selector: '[data-vowel]' })).toBeInTheDocument();
    expect(screen.queryByText('milk', { selector: '[data-vowel]' })).toBeNull();
    expect(localStorage.getItem('highlightMode')).toBe('rhymes');
  });

  it('finds rhymes for highlighted words', async () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Lyrics'), {
      target: { value: 'chasing a crazy night again' },
    });
    await screen.findByText('night', { selector: '[data-vowel]' }, { timeout: 10_000 });

    // Highlight "crazy night" in the coloured lyrics.
    const word = (text: string) =>
      screen.getAllByText(
        (_, el) => el?.getAttribute('data-word-id') !== null && el?.textContent === text,
      )[0]!;
    // Drag from inside "crazy" to inside "night": the highlight snaps out to whole words.
    const textIn = (element: Element) =>
      document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode() as Text;
    const range = document.createRange();
    range.setStart(textIn(word('crazy')), 2);
    range.setEnd(textIn(word('night')), 1);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(range);
    fireEvent(document, new Event('selectionchange'));

    const button = await screen.findByRole('button', { name: 'Find rhymes' });
    expect(document.getSelection()!.toString()).toBe('crazy night');
    fireEvent.click(button);
    const builder = screen.getByRole('dialog', { name: 'Rhymes for crazy night' });
    expect(
      await within(builder).findByRole('button', { name: 'light' }, { timeout: 20_000 }),
    ).toBeInTheDocument();
    expect(within(builder).getByRole('button', { name: '2 + 1' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(localStorage.getItem('rhymeMatchEnding')).toBe('true');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  }, 30_000);

  it('shows what a hovered word rhymes with', async () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Lyrics'), {
      target: { value: 'the night\nthe light' },
    });
    fireEvent.mouseOver(await screen.findByText('night', {}, { timeout: 10_000 }));
    expect(screen.getByText('light', { selector: 'span[class*="partners"]' })).toBeInTheDocument();
  });

  it('estimates and colours words that are not in the dictionary', async () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: 'shmoney' } });
    const word = await screen.findByText('shmo', { selector: '[data-vowel]' }, { timeout: 10_000 });
    expect(word).toHaveAttribute('data-vowel', 'ə');
    fireEvent.mouseOver(word);
    expect(screen.getByText('estimated')).toBeInTheDocument();
  });

  it('opens lyrics saved by the version before tabs as the first tab', () => {
    localStorage.setItem('lyrics', 'my old verse');
    render(<App />);
    expect(screen.getByLabelText('Lyrics')).toHaveValue('my old verse');
    expect(screen.getByRole('tab', { name: 'my old verse' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('starts with an empty song and a hint where the colours will go', async () => {
    render(<App />);
    expect(screen.getByLabelText('Lyrics')).toHaveValue('');
    expect(
      await screen.findByText(/Your lyrics will show up here/, {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: 'hello' } });
    expect(screen.queryByText(/Your lyrics will show up here/)).not.toBeInTheDocument();
  });

  it('clears the old sample lyrics from a tab nobody edited, keeping real songs', () => {
    localStorage.setItem(
      'rhymealysis.songs',
      JSON.stringify({
        songs: [
          { id: 'a', title: null, lyrics: RETIRED_SAMPLE_LYRICS, language: 'en_US' },
          { id: 'b', title: null, lyrics: 'my own verse', language: 'en_US' },
        ],
        activeId: 'a',
      }),
    );
    render(<App />);
    expect(screen.getByLabelText('Lyrics')).toHaveValue('');
    fireEvent.click(screen.getByRole('tab', { name: 'my own verse' }));
    expect(screen.getByLabelText('Lyrics')).toHaveValue('my own verse');
  });

  it('keeps separate lyrics in each tab', () => {
    render(<App />);
    const editor = () => screen.getByLabelText('Lyrics');
    fireEvent.change(editor(), { target: { value: 'first song' } });

    fireEvent.click(screen.getByRole('button', { name: 'New song' }));
    expect(editor()).toHaveValue('');
    fireEvent.change(editor(), { target: { value: 'second song' } });
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'first song',
      'second song',
    ]);

    fireEvent.click(screen.getByRole('tab', { name: 'first song' }));
    expect(editor()).toHaveValue('first song');
    expect(savedSongs().songs.map((s) => s.lyrics)).toEqual(['first song', 'second song']);
  });

  it('renames a tab by double-clicking it', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: 'some words' } });
    fireEvent.doubleClick(screen.getByRole('tab', { name: 'some words' }));
    const input = screen.getByLabelText('Song name');
    fireEvent.change(input, { target: { value: 'Night Drive' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('tab', { name: 'Night Drive' })).toBeInTheDocument();
    expect(savedSongs().songs[0]!.title).toBe('Night Drive');
  });

  it('closes a tab with lyrics straight away, with Undo to bring it back', () => {
    const confirm = vi.spyOn(window, 'confirm');
    render(<App />);
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: 'keep me' } });
    fireEvent.click(screen.getByRole('button', { name: 'New song' }));
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: 'second' } });

    fireEvent.click(screen.getByRole('button', { name: 'Close keep me' }));
    expect(screen.queryByRole('tab', { name: 'keep me' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Closed “keep me”.');
    // No browser dialog: people can block those, which would make tabs unclosable.
    expect(confirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['keep me', 'second']);
    expect(screen.getByRole('tab', { name: 'keep me' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Lyrics')).toHaveValue('keep me');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('brings back the last tab in place of the empty one closing it left', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: 'only song' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close only song' }));
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Untitled']);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['only song']);
  });

  it('closes an empty tab quietly, with nothing to undo', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'New song' }));
    expect(screen.getAllByRole('tab')).toHaveLength(2);
    fireEvent.click(screen.getAllByRole('button', { name: 'Close Untitled' }).at(-1)!);
    expect(screen.getAllByRole('tab')).toHaveLength(1);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows section headings as headings, without colours', async () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: '[Outro]\nthe night' } });
    await screen.findByText('night', { selector: '[data-vowel]' }, { timeout: 10_000 });
    const heading = screen.getByRole('heading', { name: 'Outro' });
    expect(heading.querySelector('[data-vowel]')).toBeNull();
    expect(screen.getByRole('tab', { name: 'the night' })).toBeInTheDocument();
  });

  it('analyses each song in its own language', async () => {
    render(<App />);
    chooseLanguage('Spanish (Mexico)');
    fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: 'corazón' } });

    // Split and coloured with Spanish pronunciations: co-ra-zón.
    const zon = await screen.findByText('zón', { selector: '[data-vowel]' }, { timeout: 15_000 });
    expect(zon).toHaveAttribute('data-vowel', 'o');
    expect(screen.getByRole('button', { name: /^a\s*cal$/ })).toBeInTheDocument();
    expect(savedSongs().songs[0]).toMatchObject({ lyrics: 'corazón', language: 'es_MX' });

    // A new tab starts in the same language; switching back to English re-analyses.
    fireEvent.click(screen.getByRole('button', { name: 'New song' }));
    expect(languageMenu()).toHaveTextContent('Spanish (Mexico)');
    fireEvent.click(screen.getByRole('tab', { name: 'corazón' }));
    chooseLanguage('English (US)');
    expect(await screen.findByRole('button', { name: /^aɪ\s*my$/ })).toBeInTheDocument();
  });

  describe('resizing the lyrics panel', () => {
    const divider = () => screen.getByRole('separator', { name: 'Resize the lyrics panel' });
    const width = () => screen.getByRole('main').style.getPropertyValue('--editor-width');

    /** A pointer event at `clientX` (set by hand: jsdom's events may not carry it). */
    const pointer = (type: string, clientX: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { clientX, button: 0, pointerId: 1 });
      fireEvent(divider(), event);
    };

    it('follows the pointer while dragging, and remembers the width', () => {
      render(<App />);
      vi.spyOn(screen.getByRole('main'), 'getBoundingClientRect').mockReturnValue(
        DOMRect.fromRect({ x: 0, y: 0, width: 1000, height: 600 }),
      );
      expect(width()).toBe('30%');

      pointer('pointerdown', 300);
      pointer('pointermove', 420);
      expect(width()).toBe('42%');
      pointer('pointermove', 990); // as far as it goes
      expect(width()).toBe('75%');
      pointer('pointermove', 500);
      pointer('pointerup', 500);
      expect(width()).toBe('50%');
      expect(divider()).toHaveAttribute('aria-valuenow', '50');
      expect(localStorage.getItem('editorWidth')).toBe('50');
    });

    it('can be resized with the keyboard, and reset with a double-click', () => {
      localStorage.setItem('editorWidth', '40');
      render(<App />);
      expect(width()).toBe('40%');
      fireEvent.keyDown(divider(), { key: 'ArrowLeft' });
      expect(width()).toBe('38%');
      fireEvent.keyDown(divider(), { key: 'ArrowRight', shiftKey: true });
      expect(width()).toBe('48%');
      fireEvent.doubleClick(divider());
      expect(width()).toBe('30%');
    });
  });

  describe('reordering tabs', () => {
    const tabNames = () => screen.getAllByRole('tab').map((t) => t.textContent);

    const threeSongs = () => {
      render(<App />);
      const editor = () => screen.getByLabelText('Lyrics');
      fireEvent.change(editor(), { target: { value: 'one' } });
      for (const name of ['two', 'three']) {
        fireEvent.click(screen.getByRole('button', { name: 'New song' }));
        fireEvent.change(editor(), { target: { value: name } });
      }
      expect(tabNames()).toEqual(['one', 'two', 'three']);
    };

    /** Lays the tabs out side by side: 100px wide, 4px apart. */
    const layOutTabs = () =>
      screen.getAllByRole('tab').forEach((tab, i) => {
        vi.spyOn(tab.closest('[data-tab]')!, 'getBoundingClientRect').mockReturnValue(
          DOMRect.fromRect({ x: i * 104, y: 0, width: 100, height: 30 }),
        );
      });

    /** A pointer event at `clientX` (set by hand: jsdom's events may not carry it). */
    const pointer = (type: string, target: EventTarget, clientX: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { clientX, button: 0, pointerType: 'mouse' });
      fireEvent(target as Element, event);
    };

    /** Drags tab `from` by the mouse to `toX`, and lets go (or presses Escape first). */
    const drag = (from: string, toX: number, { cancel = false } = {}) => {
      layOutTabs();
      const startX = tabNames().indexOf(from) * 104 + 50; // its middle
      pointer('pointerdown', screen.getByRole('tab', { name: from }), startX);
      pointer('pointermove', window, startX + 10);
      pointer('pointermove', window, toX);
      if (cancel) fireEvent.keyDown(window, { key: 'Escape' });
      pointer('pointerup', window, toX);
    };

    /** Over the left or right half of the tab at `index`. */
    const over = (index: number, half: 'left' | 'right') =>
      index * 104 + (half === 'left' ? 10 : 90);

    it('moves a tab by dragging it, sliding the others out of the way', async () => {
      threeSongs();
      layOutTabs();
      // Mid-drag: "one" follows the pointer and the tabs it passed move left to make room.
      pointer('pointerdown', screen.getByRole('tab', { name: 'one' }), 50);
      pointer('pointermove', window, 60);
      pointer('pointermove', window, over(2, 'right'));
      const tabOf = (name: string) => screen.getByRole('tab', { name }).closest('[data-tab]')!;
      expect(tabOf('one')).toHaveAttribute('data-lifted');
      expect((tabOf('one') as HTMLElement).style.translate).toBe('208px'); // to the far end, no further
      expect((tabOf('two') as HTMLElement).style.translate).toBe('-104px');
      expect((tabOf('three') as HTMLElement).style.translate).toBe('-104px');
      pointer('pointerup', window, over(2, 'right'));
      await vi.waitFor(() => expect(tabNames()).toEqual(['two', 'three', 'one']));

      drag('one', over(0, 'left'));
      await vi.waitFor(() => expect(tabNames()).toEqual(['one', 'two', 'three']));
      drag('three', over(1, 'left'));
      await vi.waitFor(() => expect(tabNames()).toEqual(['one', 'three', 'two']));
      expect(savedSongs().songs.map((s) => s.lyrics)).toEqual(['one', 'three', 'two']);
      // The dragged tab is selected, as in a browser's tab bar.
      expect(screen.getByRole('tab', { name: 'three' })).toHaveAttribute('aria-selected', 'true');
    });

    it('treats a press without movement as a click, and Escape as cancelling a drag', async () => {
      threeSongs();
      drag('one', 53); // moved 3px: not a drag
      fireEvent.click(screen.getByRole('tab', { name: 'one' }));
      expect(screen.getByRole('tab', { name: 'one' })).toHaveAttribute('aria-selected', 'true');
      expect(tabNames()).toEqual(['one', 'two', 'three']);

      drag('one', over(2, 'right'), { cancel: true });
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS + 50));
      expect(tabNames()).toEqual(['one', 'two', 'three']);
    });

    it('moves the selected tab with Alt + arrow keys', () => {
      threeSongs();
      const three = screen.getByRole('tab', { name: 'three' });
      fireEvent.keyDown(three, { key: 'ArrowLeft', altKey: true });
      expect(tabNames()).toEqual(['one', 'three', 'two']);
      fireEvent.keyDown(screen.getByRole('tab', { name: 'three' }), {
        key: 'ArrowLeft',
        altKey: true,
      });
      expect(tabNames()).toEqual(['three', 'one', 'two']);
      expect(screen.getByRole('tab', { name: 'three' })).toHaveAttribute('aria-selected', 'true');
    });
  });

  describe('fullscreen mode', () => {
    it('shows only the highlighted lyrics, larger, and exits with the button or Esc', async () => {
      render(<App />);
      fireEvent.change(screen.getByLabelText('Lyrics'), {
        target: { value: 'the night\nthe light' },
      });
      await screen.findByText('night', { selector: '[data-vowel]' }, { timeout: 10_000 });

      fireEvent.click(screen.getByRole('button', { name: 'Fullscreen' }));
      const view = screen.getByRole('dialog', { name: 'Fullscreen lyrics' });
      expect(view.querySelector('[class*="large"]')).not.toBeNull();
      expect(view).toHaveTextContent('the nightthe light');
      expect(view.querySelector('[data-vowel="aɪ"]')).not.toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Exit fullscreen' }));
      expect(screen.queryByRole('dialog')).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Fullscreen' }));
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('can switch to rhymes only without leaving fullscreen', async () => {
      render(<App />);
      fireEvent.change(screen.getByLabelText('Lyrics'), {
        target: { value: 'the night with milk\nthe light' },
      });
      await screen.findByText('night', { selector: '[data-vowel]' }, { timeout: 10_000 });
      fireEvent.click(screen.getByRole('button', { name: 'Fullscreen' }));
      const view = screen.getByRole('dialog', { name: 'Fullscreen lyrics' });

      const radios = view.querySelectorAll<HTMLButtonElement>('[role="radio"]');
      fireEvent.click([...radios].find((r) => r.textContent === 'Rhymes only')!);
      expect(view.querySelector('[data-vowel="aɪ"]')).not.toBeNull();
      expect([...view.querySelectorAll('[data-vowel]')].map((e) => e.textContent)).not.toContain(
        'milk',
      );
    });
  });

  describe('sharing', () => {
    const shareCalls = () =>
      vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'POST');

    afterEach(() => window.history.replaceState(null, '', '/'));

    it('makes a link to the song, and reuses it until the song changes', async () => {
      render(<App />);
      chooseLanguage('Spanish (Mexico)');
      fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: 'mi corazón' } });
      const before = shareCalls().length;

      fireEvent.click(screen.getByRole('button', { name: 'Share' }));
      const link = await screen.findByRole('textbox', { name: 'Share link' });
      const url = (link as HTMLInputElement).value;
      expect(url).toMatch(/^http:\/\/localhost(:\d+)?\/s\/[A-Za-z0-9]{10}$/);
      const id = url.split('/').pop()!;
      expect(JSON.parse((await testShareStore.get(id))!)).toMatchObject({
        lyrics: 'mi corazón',
        language: 'es_MX',
      });

      // Unchanged: same link, no new share.
      fireEvent.keyDown(document, { key: 'Escape' });
      fireEvent.click(screen.getByRole('button', { name: 'Share' }));
      expect(
        ((await screen.findByRole('textbox', { name: 'Share link' })) as HTMLInputElement).value,
      ).toBe(url);
      expect(shareCalls().length - before).toBe(1);

      // Changed: a new link.
      fireEvent.keyDown(document, { key: 'Escape' });
      fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: 'mi corazón roto' } });
      fireEvent.click(screen.getByRole('button', { name: 'Share' }));
      await vi.waitFor(() => expect(shareCalls().length - before).toBe(2));
    });

    it('finds a shared song by its title and opens it in a new tab', async () => {
      await testShareStore.create(
        'Searchable',
        JSON.stringify({
          title: 'Velvet Thunder',
          lyrics: 'rolling in the dark',
          language: 'en_US',
        }),
      );
      await testShareStore.index('Searchable', {
        title: 'Velvet Thunder',
        language: 'en_US',
        createdAt: '2026-11-29T00:00:00Z',
      });
      render(<App />);
      const box = screen.getByRole('combobox', { name: 'Search shared songs by title' });
      fireEvent.change(box, { target: { value: 'velv' } });
      const result = await screen.findByRole('option', { name: /Velvet Thunder/ });

      fireEvent.click(result);
      const tab = await screen.findByRole('tab', { name: 'Velvet Thunder' });
      expect(tab).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByLabelText('Lyrics')).toHaveValue('rolling in the dark');
      expect(screen.getByRole('status')).toHaveTextContent('Opened “Velvet Thunder” from search');
      expect(box).toHaveValue('');
    });

    it('says when no shared song matches', async () => {
      render(<App />);
      fireEvent.change(screen.getByRole('combobox', { name: 'Search shared songs by title' }), {
        target: { value: 'zzqx' },
      });
      expect(await screen.findByText('No shared songs called “zzqx”.')).toBeInTheDocument();
    });

    it("can't share an empty song", () => {
      render(<App />);
      fireEvent.change(screen.getByLabelText('Lyrics'), { target: { value: '   ' } });
      expect(screen.getByRole('button', { name: 'Share' })).toBeDisabled();
    });

    it('opens a shared link as a new tab', async () => {
      const id = 'SharedSng1';
      await testShareStore.create(
        id,
        JSON.stringify({ title: 'Mon refrain', lyrics: "Je pense à l'amour", language: 'fr_FR' }),
      );
      expect(id).toMatch(SHARE_ID_PATTERN);
      window.history.replaceState(null, '', `/s/${id}`);

      render(<App />);
      const tab = await screen.findByRole('tab', { name: 'Mon refrain' });
      expect(tab).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByLabelText('Lyrics')).toHaveValue("Je pense à l'amour");
      expect(languageMenu()).toHaveTextContent('French (France)');
      expect(screen.getByRole('status')).toHaveTextContent('Opened “Mon refrain”');
      expect(window.location.pathname).toBe('/');
      expect(screen.getAllByRole('tab')).toHaveLength(2);
    });

    it('opens a song shared in a language the app no longer has in US English', async () => {
      await testShareStore.create(
        'OldArabic1',
        JSON.stringify({ title: 'قديم', lyrics: 'يا قلبي', language: 'ar' }),
      );
      window.history.replaceState(null, '', '/s/OldArabic1');
      render(<App />);
      expect(await screen.findByRole('tab', { name: 'قديم' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      expect(languageMenu()).toHaveTextContent('English (US)');
    });

    it('explains when a shared link doesn’t exist', async () => {
      window.history.replaceState(null, '', '/s/Nope123456');
      render(<App />);
      expect(await screen.findByRole('alert')).toHaveTextContent(/doesn.t exist/);
      expect(screen.getAllByRole('tab')).toHaveLength(1);
    });
  });
});
