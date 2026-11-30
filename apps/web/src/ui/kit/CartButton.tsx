import styles from './CartButton.module.css';

interface Props {
  count: number;
  onClick: () => void;
}

export function CartButton({ count, onClick }: Props) {
  return (
    <button
      type="button"
      className={styles.btn}
      onClick={onClick}
      aria-label={`Abrir el carrito, ${count} ${count === 1 ? 'bolsa' : 'bolsas'}`}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 8h14l-1.2 11.2a1.5 1.5 0 0 1-1.5 1.3H7.7a1.5 1.5 0 0 1-1.5-1.3L5 8z" />
        <path d="M9 10V6.5a3 3 0 0 1 6 0V10" />
      </svg>
      {count > 0 && (
        <span key={count} className={styles.badge}>
          {count}
        </span>
      )}
    </button>
  );
}
