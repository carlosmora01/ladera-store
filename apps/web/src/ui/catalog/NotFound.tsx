import styles from './NotFound.module.css';

interface Props {
  title: string;
  actionLabel: string;
  onAction: () => void;
}

export function NotFound({ title, actionLabel, onAction }: Props) {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>{title}</h1>
      <button type="button" className="btn btn-primary" onClick={onAction}>
        {actionLabel}
      </button>
    </main>
  );
}
