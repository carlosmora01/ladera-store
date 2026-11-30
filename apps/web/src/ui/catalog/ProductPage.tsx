import { useEffect, useState } from 'react';

import { maxAddable, type CartLine } from '../../domain/cart';
import { MAX_BAGS_PER_COFFEE, formatAltitude, formatPresentation, type Product } from '../../domain/catalog';
import { DELIVERY_FEE_IN_CENTS, formatCOP } from '../../domain/money';
import { cx } from '../kit/class-names';
import { ProductArt } from '../kit/ProductArt';
import { QuantityStepper } from '../kit/QuantityStepper';
import { StockMeter } from '../kit/StockMeter';
import { StoreFooter } from '../kit/StoreFooter';
import { StoreHeader } from '../kit/StoreHeader';
import { Toast } from '../kit/Toast';
import { ProductCard } from './ProductCard';
import styles from './ProductPage.module.css';

interface Props {
  product: Product;
  /** Bolsas de este café que ya están en el carrito. */
  inCart: number;
  cartCount: number;
  otherProducts: readonly Product[];
  onBack: () => void;
  onAdd: (quantity: number) => void;
  /** Compra directa: paga solo este café sin pasar por el carrito. */
  onBuyNow: (quantity: number) => void;
  onOpenCart: () => void;
  onOpenProduct: (productId: string) => void;
  onOpenOrder: () => void;
  /** Compra recién aprobada (si incluye este café, se muestra el aviso y se anima el sello). */
  lastPurchase: { items: readonly CartLine[] } | null;
  /** Abre "Mi pedido" con la compra recién aprobada. */
  onViewPurchase?: () => void;
  onDismissNotice: () => void;
  /** Hay un pago sin confirmar: no se puede pagar otra vez hasta que se resuelva. */
  paymentPending: boolean;
}

export function ProductPage({
  product,
  inCart,
  cartCount,
  otherProducts,
  onBack,
  onAdd,
  onBuyNow,
  onOpenCart,
  onOpenProduct,
  onOpenOrder,
  lastPurchase,
  onViewPurchase,
  onDismissNotice,
  paymentPending,
}: Props) {
  const max = Math.min(product.stock, MAX_BAGS_PER_COFFEE);
  const addable = maxAddable(product.stock, inCart);
  const [quantity, setQuantity] = useState(1);
  const [toast, setToast] = useState<{ id: number; added: number; capped: boolean } | null>(null);
  // Con cursor o foco de teclado sobre "Agregar", la barra muestra lo que se sumaría.
  const [previewing, setPreviewing] = useState(false);
  const soldOut = product.stock === 0;
  const lowStock = product.stock > 0 && product.stock <= 5;
  const bought = lastPurchase?.items.find((item) => item.productId === product.id);

  // Si el stock baja, la cantidad elegida se ajusta.
  useEffect(() => {
    setQuantity((current) => Math.max(1, Math.min(current, max)));
  }, [max]);

  function add() {
    const added = Math.min(quantity, addable);
    onAdd(added);
    setToast({ id: Date.now(), added, capped: added < quantity });
  }

  const addLabel = addable === 0 && !soldOut ? 'Ya tienes el máximo en el carrito' : 'Agregar al carrito';

  /** Aviso del tope por café; con menos stock que el tope lo explica el medidor. */
  function limitHint(): string | null {
    if (product.stock < MAX_BAGS_PER_COFFEE) return null;
    if (inCart >= MAX_BAGS_PER_COFFEE) {
      return `Ya tienes ${MAX_BAGS_PER_COFFEE} en el carrito, el máximo por café.`;
    }
    if (inCart > 0 && quantity > addable) {
      return `Tienes ${inCart} en el carrito: puedes agregar ${addable} más. Máximo ${MAX_BAGS_PER_COFFEE} por café.`;
    }
    if (quantity >= MAX_BAGS_PER_COFFEE) return `Máximo ${MAX_BAGS_PER_COFFEE} bolsas por café.`;
    return null;
  }
  const payLabel = soldOut
    ? 'Lote agotado'
    : paymentPending
      ? 'Tienes un pago en proceso'
      : 'Pagar con tarjeta de crédito';

  return (
    <div className={styles.page}>
      <StoreHeader
        cartCount={cartCount}
        onOpenCart={onOpenCart}
        onGoToCatalog={onBack}
        onOpenOrder={onOpenOrder}
        paymentPending={paymentPending}
      />

      <nav className={styles.crumbs} aria-label="Ruta de navegación">
        <button type="button" onClick={onBack}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M12.5 4.5L7 10l5.5 5.5" />
          </svg>
          Cafés
        </button>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{product.name}</span>
      </nav>

      {bought && (
        <div className={styles.notice} role="status">
          <p>
            Compraste {bought.quantity} {bought.quantity === 1 ? 'bolsa' : 'bolsas'} de {product.name}. Ya
            estamos preparando tu envío.{' '}
            {onViewPurchase && (
              <button type="button" className={styles.noticeAction} onClick={onViewPurchase}>
                Ver pedido
              </button>
            )}
          </p>
          <button
            type="button"
            className={styles.noticeClose}
            onClick={onDismissNotice}
            aria-label="Cerrar aviso"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </div>
      )}

      {toast && (
        <Toast
          key={toast.id}
          message={`Agregaste ${toast.added} ${toast.added === 1 ? 'bolsa' : 'bolsas'} de ${product.name}${
            !toast.capped
              ? '.'
              : product.stock >= MAX_BAGS_PER_COFFEE
                ? `. Llegaste al máximo de ${MAX_BAGS_PER_COFFEE} por café.`
                : ', el máximo para tu carrito.'
          }${lowStock ? ' Quedan pocas y se apartan cuando pagas.' : ''}`}
          actionLabel="Ver carrito"
          onAction={onOpenCart}
          onDone={() => {
            setToast(null);
          }}
        />
      )}

      <main className={styles.main}>
        <div className={styles.hero}>
          <div className={styles.artWrap}>
            <ProductArt
              name={product.name}
              image={product.image}
              lot={product.lot}
              stock={product.stock}
              lotSize={product.lotSize}
              animateStamp={bought !== undefined}
            />
          </div>
        </div>

        <section className={styles.info} aria-labelledby="product-name">
          <h1 id="product-name" className={styles.name}>
            {product.name}
          </h1>
          <p className={styles.origin}>{product.origin}</p>
          <p className={styles.desc}>{product.description}</p>

          <dl className={styles.specs}>
            <div>
              <dt>Altura</dt>
              <dd>{formatAltitude(product.altitudeMeters)}</dd>
            </div>
            <div>
              <dt>Proceso</dt>
              <dd>{product.process}</dd>
            </div>
            <div>
              <dt>Peso</dt>
              <dd>{formatPresentation(product.presentationGrams)}</dd>
            </div>
          </dl>

          <div className={styles.notes}>
            <h2 className={styles.notesTitle}>En taza se siente</h2>
            <ul>
              {product.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>

          <div className={styles.stock}>
            <StockMeter
              stock={product.stock}
              lotSize={product.lotSize}
              lot={product.lot}
              inCart={inCart}
              preview={previewing ? Math.min(quantity, addable) : 0}
            />
          </div>

          <div className={styles.buy}>
            <div className={styles.buyRow}>
              <p className={styles.price}>
                <span className={styles.priceValue}>{formatCOP(product.priceInCents)}</span>
                <span className={styles.priceUnit}>por bolsa</span>
              </p>
              {!soldOut && <QuantityStepper value={quantity} max={max} onChange={setQuantity} />}
            </div>
            <p className={styles.limit} aria-live="polite">
              {limitHint()}
            </p>
            <div className={styles.actions}>
              <button
                type="button"
                className={cx('btn btn-ghost', styles.addBtn)}
                onClick={add}
                // Solo con mouse o teclado: en táctil el "hover" se queda pegado tras tocar.
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse') setPreviewing(true);
                }}
                onPointerLeave={() => {
                  setPreviewing(false);
                }}
                onFocus={(event) => {
                  if (event.currentTarget.matches(':focus-visible')) setPreviewing(true);
                }}
                onBlur={() => {
                  setPreviewing(false);
                }}
                disabled={addable === 0}
                aria-label={addLabel}
                title={addLabel}
              >
                <BagPlusIcon />
                <span className={styles.addText}>{addLabel}</span>
              </button>
              <button
                type="button"
                className={cx('btn btn-primary', styles.payBtn)}
                onClick={() => {
                  onBuyNow(quantity);
                }}
                disabled={soldOut || paymentPending}
              >
                {!soldOut && !paymentPending && <CardIcon className={styles.payIcon} />}
                {payLabel}
              </button>
            </div>
          </div>
        </section>
      </main>

      {otherProducts.length > 0 && (
        <section className={styles.more} aria-labelledby="more-title">
          <h2 id="more-title" className={styles.moreTitle}>
            Otros lotes
          </h2>
          <ul className={styles.moreList}>
            {otherProducts.map((other) => (
              <li key={other.id}>
                <ProductCard
                  product={other}
                  onOpen={() => {
                    onOpenProduct(other.id);
                  }}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <StoreFooter onOpenOrder={onOpenOrder} deliveryFeeText={formatCOP(DELIVERY_FEE_IN_CENTS)} />
    </div>
  );
}

function CardIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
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
  );
}

function BagPlusIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 8h14l-1.2 11.2a1.5 1.5 0 0 1-1.5 1.3H7.7a1.5 1.5 0 0 1-1.5-1.3L5 8z" />
      <path d="M9 10V6.5a3 3 0 0 1 6 0V10M12 12.5v5M9.5 15h5" />
    </svg>
  );
}
