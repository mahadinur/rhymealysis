import { useEffect } from 'react';
import styles from './Notice.module.css';

export interface NoticeMessage {
  kind: 'info' | 'error';
  text: string;
  /** A button to act on the message, such as Undo. */
  action?: { label: string; run: () => void };
}

/** How long a notice stays up: longer when there's something to read or a button to press. */
const noticeDuration = (notice: NoticeMessage) =>
  notice.kind === 'error' ? 8000 : notice.action ? 7000 : 4000;

/** A short message at the bottom of the screen that goes away by itself. */
export function Notice({ notice, onDismiss }: { notice: NoticeMessage; onDismiss: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, noticeDuration(notice));
    return () => clearTimeout(timer);
  }, [notice, onDismiss]);

  return (
    <div
      className={styles.notice}
      data-kind={notice.kind}
      role={notice.kind === 'error' ? 'alert' : 'status'}
    >
      <span>{notice.text}</span>
      {notice.action && (
        <button
          type="button"
          className={styles.action}
          onClick={() => {
            notice.action!.run();
            onDismiss();
          }}
        >
          {notice.action.label}
        </button>
      )}
      <button type="button" className={styles.dismiss} onClick={onDismiss} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
}
