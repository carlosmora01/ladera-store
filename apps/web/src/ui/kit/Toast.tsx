import { useEffect, useRef } from 'react';

import styles from './Toast.module.css';

interface Props {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDone: () => void;
  durationMs?: number;
}

export function Toast({ message, actionLabel, onAction, onDone, durationMs = 4000 }: Props) {
  // Ref: un onDone nuevo no reinicia el temporizador.
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const id = window.setTimeout(() => {
      done.current();
    }, durationMs);
    return () => {
      window.clearTimeout(id);
    };
  }, [durationMs]);

  return (
    <div className={styles.toast} role="status">
      <p>{message}</p>
      {actionLabel && onAction && (
        <button type="button" className={styles.action} onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
