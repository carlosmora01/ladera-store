import { cartCount, type PricedLine } from '../../domain/cart';
import { MAX_BAGS_PER_COFFEE } from '../../domain/catalog';
import { formatCOP } from '../../domain/money';
import { PouchThumb } from '../kit/ProductArt';
import { photoVariant } from '../kit/photo-variant';
import { QuantityStepper } from '../kit/QuantityStepper';
import { useDialog } from '../kit/use-dialog';
import styles from './CartPanel.module.css';

interface Props {
  lines: readonly PricedLine[];
  notice: string | null;
  onQuantityChange: (productId: string, quantity: number) => void;
  onRemove: (productId: string) => void;
  onDismissNotice: () => void;
  onClose: () => void;
  onCheckout: () => void;
  /** Referencia de un pago que todavía se confirma: no se puede pagar otra vez. */
  pendingReference: string | null;
  onViewPending: () => void;
}

const bagsText = (count: number) => `${count} ${count === 1 ? 'bolsa' : 'bolsas'}`;

export function CartPanel({
  lines,
  notice,
  onQuantityChange,
  onRemove,
  onDismissNotice,
  onClose,
  onCheckout,
  pendingReference,
  onViewPending,
}: Props) {
  const dialogRef = useDialog<HTMLDivElement>(onClose);
  const bags = cartCount(lines);
  const subtotalInCents = lines.reduce((sum, line) => sum + line.lineTotalInCents, 0);

  return (
    <div className={styles.overlay}>
      <div className={styles.scrim} onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-title"
      >
        <header className={styles.header}>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Cerrar el carrito">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M12.5 4.5L7 10l5.5 5.5" />
            </svg>
          </button>
          <h2 id="cart-title" className={styles.title} tabIndex={-1} data-autofocus>
            Tu carrito
          </h2>
          {bags > 0 && <span className={styles.count}>{bagsText(bags)}</span>}
        </header>

        {notice && (
          <div className={styles.notice} role="status">
            <p>{notice}</p>
            <button type="button" onClick={onDismissNotice} aria-label="Cerrar aviso">
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            </button>
          </div>
        )}

        {lines.length === 0 ? (
          <div className={styles.empty}>
            <div className={styles.emptyArt} aria-hidden="true">
              <PouchThumb color="#dddce8" colorDeep="#c4c2d4" />
            </div>
            <p className={styles.emptyTitle}>Tu carrito está vacío.</p>
            <p className={styles.emptyText}>Elige uno de los lotes y agrégalo para pagarlo aquí.</p>
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Ver cafés
            </button>
          </div>
        ) : (
          <>
            <ul className={styles.lines}>
              {lines.map((line) => {
                const { product } = line;
                const max = Math.min(product.stock, MAX_BAGS_PER_COFFEE);
                return (
                  <li key={line.productId} className={styles.line}>
                    <div className={styles.thumb}>
                      <img
                        src={photoVariant(product.image, 192)}
                        alt=""
                        width="72"
                        height="72"
                        loading="lazy"
                        decoding="async"
                      />
                    </div>
                    <div className={styles.lineInfo}>
                      <div className={styles.lineTop}>
                        <p className={styles.lineName}>
                          {product.name}
                          <span>
                            {line.quantity} × {formatCOP(product.priceInCents)}
                          </span>
                        </p>
                        <p className={styles.lineTotal}>{formatCOP(line.lineTotalInCents)}</p>
                      </div>
                      {product.stock <= 5 && (
                        <p className={styles.low}>
                          {product.stock === 1 ? 'Queda 1 en el lote' : `Últimas ${product.stock} del lote`}
                        </p>
                      )}
                      {line.quantity >= MAX_BAGS_PER_COFFEE && (
                        <p className={styles.limit}>Máximo {MAX_BAGS_PER_COFFEE} bolsas por café</p>
                      )}
                      <div className={styles.lineActions}>
                        <QuantityStepper
                          value={line.quantity}
                          max={max}
                          onChange={(quantity) => {
                            onQuantityChange(line.productId, quantity);
                          }}
                          label={`Cantidad de ${product.name}`}
                        />
                        <button
                          type="button"
                          className={styles.remove}
                          onClick={() => {
                            onRemove(line.productId);
                          }}
                        >
                          Quitar
                          <span className="visually-hidden"> {product.name}</span>
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <footer className={styles.footer}>
              <p className={styles.subtotal}>
                <span>Subtotal, {bagsText(bags)}</span>
                <strong>{formatCOP(subtotalInCents)}</strong>
              </p>
              <p className={styles.footNote}>La tarifa base y el envío se suman en el resumen.</p>
              {pendingReference ? (
                <p className={styles.pending} role="status">
                  Tu pago {pendingReference} todavía se está confirmando. Podrás pagar de nuevo cuando
                  termine.{' '}
                  <button type="button" onClick={onViewPending}>
                    Ver estado
                  </button>
                </p>
              ) : (
                <button type="button" className="btn btn-primary btn-block" onClick={onCheckout}>
                  <svg
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    aria-hidden="true"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  >
                    <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
                    <path d="M2.5 9.5h19M6 15h4" strokeLinecap="round" />
                  </svg>
                  Pagar con tarjeta de crédito
                </button>
              )}
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
