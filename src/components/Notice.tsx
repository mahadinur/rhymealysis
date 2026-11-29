import { useEffect } from 'react';
import styles from './Notice.module.css';

export interface NoticeMessage {
  kind: 'info' | 'error';
  text: string;
}

/** A short message at the bottom of the screen that goes away by itself. */
export function Notice({ notice, onDismiss }: { notice: NoticeMessage; onDismiss: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, notice.kind === 'error' ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [notice, onDismiss]);

  return (
    <div
      className={styles.notice}
      data-kind={notice.kind}
      role={notice.kind === 'error' ? 'alert' : 'status'}
    >
      <span>{notice.text}</span>
      <button type="button" className={styles.dismiss} onClick={onDismiss} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
}
