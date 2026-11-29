import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COPY_FEEDBACK_MS, ShareButton } from './ShareButton';

const URL = 'https://rhymealysis.vercel.app/s/Abcdef1234';

function mockClipboard(works = true) {
  const writeText = vi.fn(() => (works ? Promise.resolve() : Promise.reject(new Error('denied'))));
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  return writeText;
}

async function openShare() {
  render(<ShareButton onShare={() => Promise.resolve(URL)} />);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Share' })));
}

const copyButton = () => screen.getByRole('button', { name: /copy|copied|press/i });

describe('ShareButton', () => {
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('copies the link on opening, and says so on the button', async () => {
    const writeText = mockClipboard();
    await openShare();
    expect(writeText).toHaveBeenCalledWith(URL);
    expect(screen.getByText('Link copied!')).toBeInTheDocument();
    expect(copyButton()).toHaveTextContent('Copied');
    expect(copyButton()).toHaveAttribute('data-feedback', 'copied');
  });

  it('shows "Copied" again on every click, then goes back to "Copy"', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const writeText = mockClipboard();
    await openShare();
    await act(async () => vi.advanceTimersByTime(COPY_FEEDBACK_MS));
    expect(copyButton()).toHaveTextContent('Copy');
    expect(copyButton()).not.toHaveAttribute('data-feedback');

    await act(async () => fireEvent.click(copyButton()));
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(copyButton()).toHaveTextContent('Copied');
    expect(screen.getByText('Link copied to clipboard')).toBeInTheDocument();

    // A second click restarts the timer instead of being swallowed.
    await act(async () => vi.advanceTimersByTime(COPY_FEEDBACK_MS - 500));
    await act(async () => fireEvent.click(copyButton()));
    await act(async () => vi.advanceTimersByTime(COPY_FEEDBACK_MS - 500));
    expect(copyButton()).toHaveTextContent('Copied');
    await act(async () => vi.advanceTimersByTime(500));
    expect(copyButton()).toHaveTextContent('Copy');
  });

  it("selects the link and says how to copy it when the browser won't", async () => {
    mockClipboard(false);
    await openShare();
    const link = screen.getByRole('textbox', { name: 'Share link' }) as HTMLInputElement;
    expect(document.activeElement).toBe(link);
    expect(link.selectionEnd! - link.selectionStart!).toBe(URL.length);
    expect(copyButton()).toHaveTextContent(/Press (Ctrl\+C|⌘C)/);
    expect(copyButton()).toHaveAttribute('data-feedback', 'failed');
  });
});
