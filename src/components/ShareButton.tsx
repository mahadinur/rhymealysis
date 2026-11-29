import { useEffect, useRef, useState } from 'react';
import styles from './ShareButton.module.css';

type State =
  | { status: 'idle' }
  | { status: 'sharing' }
  | { status: 'shared'; url: string; copied: boolean }
  | { status: 'error'; message: string };

interface ShareButtonProps {
  /** Makes (or reuses) a link for the song and returns it. */
  onShare: () => Promise<string>;
  disabled?: boolean;
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false; // No clipboard access (older browser, insecure page): the link is still shown.
  }
}

/** A button that makes a share link for the current song and shows it, copied, in a popover. */
export function ShareButton({ onShare, disabled }: ShareButtonProps) {
  const [state, setState] = useState<State>({ status: 'idle' });
  const wrapper = useRef<HTMLDivElement>(null);
  const open = state.status === 'shared' || state.status === 'error';

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === 'Escape'
          : !wrapper.current?.contains(event.target as Node)
      ) {
        setState({ status: 'idle' });
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const share = async () => {
    setState({ status: 'sharing' });
    try {
      const url = await onShare();
      setState({ status: 'shared', url, copied: await copy(url) });
    } catch (error) {
      setState({
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  return (
    <div className={styles.wrapper} ref={wrapper}>
      <button
        type="button"
        className={styles.button}
        onClick={share}
        disabled={disabled || state.status === 'sharing'}
        title={disabled ? 'Write some lyrics to share' : 'Get a link to these lyrics'}
      >
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path
            d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
        {state.status === 'sharing' ? 'Sharing…' : 'Share'}
      </button>

      {state.status === 'shared' && (
        <div className={styles.popover} role="dialog" aria-label="Share link">
          <p className={styles.heading}>{state.copied ? 'Link copied!' : 'Share this link'}</p>
          <div className={styles.row}>
            <input
              className={styles.link}
              aria-label="Share link"
              value={state.url}
              readOnly
              onFocus={(event) => event.target.select()}
            />
            <button
              type="button"
              className={styles.copy}
              onClick={async () => setState({ ...state, copied: await copy(state.url) })}
            >
              Copy
            </button>
          </div>
          <p className={styles.note}>Anyone with the link can open a copy of these lyrics.</p>
        </div>
      )}

      {state.status === 'error' && (
        <div className={styles.popover} role="alert">
          <p className={styles.error}>{state.message}</p>
        </div>
      )}
    </div>
  );
}
