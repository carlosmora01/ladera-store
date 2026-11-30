import type { ReactNode } from 'react';

import styles from './Field.module.css';
import { cx } from './class-names';

interface Props {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  className?: string;
  /** "always" para selects: la etiqueta queda arriba siempre. */
  float?: 'auto' | 'always';
  children: ReactNode;
}

/** Campo con etiqueta flotante: el control lleva placeholder=" " y aria-describedby="{id}-msg". */
export function Field({ id, label, error, hint, className, float = 'auto', children }: Props) {
  return (
    <div className={cx(styles.field, error ? styles.invalid : undefined, className)}>
      <div className={styles.control}>
        {children}
        <label htmlFor={id} className={cx(styles.label, float === 'always' ? styles.floated : undefined)}>
          {label}
        </label>
      </div>
      {error ? (
        <p id={`${id}-msg`} className={styles.error}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="7" />
            <path d="M8 4.5v4.2M8 11.2v.3" />
          </svg>
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-msg`} className={styles.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export const fieldInputClass = styles.input;
export const fieldAdornmentClass = styles.adornment;
export const fieldPrefixClass = styles.prefix;
