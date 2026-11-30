import { CartButton } from './CartButton';
import styles from './StoreHeader.module.css';
import { Wordmark } from './Wordmark';
import { cx } from './class-names';

interface Props {
  cartCount: number;
  onOpenCart: () => void;
  /** Ir al catálogo (o bajar a la grilla si ya estás en él). */
  onGoToCatalog: () => void;
  onOpenOrder: () => void;
  /** Marca "Mi pedido" como la página actual. */
  current?: 'order';
  /** Hay un pago confirmándose en segundo plano: "Mi pedido" lo señala. */
  paymentPending?: boolean;
}

export function StoreHeader({
  cartCount,
  onOpenCart,
  onGoToCatalog,
  onOpenOrder,
  current,
  paymentPending,
}: Props) {
  const onOrderPage = current === 'order';

  return (
    <>
      <p className={styles.announcement}>Tostamos cada lunes y enviamos a toda Colombia.</p>
      <header className={styles.header}>
        <div className={styles.inner}>
          <Wordmark />
          <nav className={styles.nav} aria-label="Principal">
            <a
              href="#cafes"
              onClick={(e) => {
                e.preventDefault();
                onGoToCatalog();
              }}
            >
              Cafés
            </a>
            <a href="#envios">Envíos</a>
            <a href="#nosotros">Nosotros</a>
          </nav>
          <div className={styles.end}>
            <button
              type="button"
              className={cx(styles.orderBtn, onOrderPage ? styles.orderBtnActive : undefined)}
              onClick={onOpenOrder}
              aria-current={onOrderPage ? 'page' : undefined}
              title={paymentPending ? 'Tienes un pago en proceso' : undefined}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
                <path d="M4 7.5l8 4.5 8-4.5M12 12v9" />
              </svg>
              Mi pedido
              {paymentPending && (
                <>
                  <span className={styles.pendingDot} aria-hidden="true" />
                  <span className="visually-hidden">, tienes un pago en proceso</span>
                </>
              )}
            </button>
            <CartButton count={cartCount} onClick={onOpenCart} />
          </div>
        </div>
      </header>
    </>
  );
}
