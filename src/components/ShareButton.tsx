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

/** How long the Copy button says "Copied" before going back to normal. */
export const COPY_FEEDBACK_MS = 2000;

const COPY_SHORTCUT =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘C' : 'Ctrl+C';

/** What the last copy attempt did; `count` restarts the animation on every click. */
interface CopyFeedback {
  kind: 'copied' | 'failed';
  count: number;
}

/** A button that makes a share link for the current song and shows it, copied, in a popover. */
export function ShareButton({ onShare, disabled }: ShareButtonProps) {
  const [state, setState] = useState<State>({ status: 'idle' });
  const [feedback, setFeedback] = useState<CopyFeedback | null>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const linkInput = useRef<HTMLInputElement>(null);
  const feedbackTimer = useRef<number | undefined>(undefined);
  const open = state.status === 'shared' || state.status === 'error';

  useEffect(() => () => window.clearTimeout(feedbackTimer.current), []);

  const selectLink = () => {
    linkInput.current?.focus();
    linkInput.current?.select();
  };

  const showFeedback = (kind: CopyFeedback['kind']) => {
    setFeedback((previous) => ({ kind, count: (previous?.count ?? 0) + 1 }));
    window.clearTimeout(feedbackTimer.current);
    feedbackTimer.current = window.setTimeout(() => setFeedback(null), COPY_FEEDBACK_MS);
  };

  const copyLink = async (url: string) => {
    const copied = await copy(url);
    // Couldn't copy: select the link so one keyboard shortcut does it.
    if (!copied) selectLink();
    showFeedback(copied ? 'copied' : 'failed');
    return copied;
  };

  useEffect(() => {
    // Select the link when copying failed on opening (the input only exists once open).
    if (state.status === 'shared' && !state.copied) {
      linkInput.current?.focus();
      linkInput.current?.select();
    }
  }, [state]);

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
      const copied = await copy(url);
      setState({ status: 'shared', url, copied });
      showFeedback(copied ? 'copied' : 'failed');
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
          <div className={styles.row} data-feedback={feedback?.kind}>
            <input
              ref={linkInput}
              className={styles.link}
              aria-label="Share link"
              value={state.url}
              readOnly
              onFocus={(event) => event.target.select()}
            />
            <button
              type="button"
              className={styles.copy}
              data-feedback={feedback?.kind}
              onClick={async () => {
                const copied = await copyLink(state.url);
                if (copied && !state.copied) setState({ ...state, copied });
              }}
            >
              {/* Keyed by click, so the pop animation replays every time. */}
              <span key={feedback?.count ?? 0} className={feedback ? styles.pop : undefined}>
                {feedback?.kind === 'copied' ? (
                  <>
                    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
                      <path
                        d="M3 8.5 6.5 12 13 4.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    Copied
                  </>
                ) : feedback?.kind === 'failed' ? (
                  `Press ${COPY_SHORTCUT}`
                ) : (
                  'Copy'
                )}
              </span>
            </button>
          </div>
          <p className={styles.note}>
            Anyone with the link can open a copy of these lyrics, and anyone can find them by their
            title in search.
          </p>
          <span className={styles.visuallyHidden} aria-live="polite">
            {feedback?.kind === 'copied'
              ? 'Link copied to clipboard'
              : feedback?.kind === 'failed'
                ? `Couldn't copy automatically. The link is selected: press ${COPY_SHORTCUT} to copy it.`
                : ''}
          </span>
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
