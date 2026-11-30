import { Link } from 'react-router';

import styles from './Wordmark.module.css';

export function Wordmark() {
  return (
    <Link className={styles.mark} to="/" aria-label="Ladera, inicio">
      <svg viewBox="0 0 28 20" aria-hidden="true">
        <path d="M1 18 L10 6 L15 12 L19 8 L27 18 Z" fill="var(--ink)" />
        <circle cx="21" cy="4" r="2.6" fill="var(--mustard)" />
      </svg>
      <span>Ladera</span>
    </Link>
  );
}
