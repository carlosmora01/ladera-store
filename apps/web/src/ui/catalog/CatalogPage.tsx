import { useMemo, useState } from 'react';

import { cartCount, maxAddable, quantityInCart, type CartLine } from '../../domain/cart';
import { MAX_BAGS_PER_COFFEE, PROCESSES, type CoffeeProcess, type Product } from '../../domain/catalog';
import { DELIVERY_FEE_IN_CENTS, formatCOP } from '../../domain/money';
import { ProductArt } from '../kit/ProductArt';
import { StoreFooter } from '../kit/StoreFooter';
import { StoreHeader } from '../kit/StoreHeader';
import { Toast } from '../kit/Toast';
import { ProductCard } from './ProductCard';
import styles from './CatalogPage.module.css';

interface Props {
  products: readonly Product[] | null;
  cartLines: readonly CartLine[];
  lastPurchase: { items: readonly CartLine[] } | null;
  /** Abre "Mi pedido" con la compra recién aprobada. */
  onViewPurchase?: () => void;
  onOpenProduct: (productId: string) => void;
  onOpenCart: () => void;
  onOpenOrder: () => void;
  onQuickAdd: (productId: string) => void;
  onDismissNotice: () => void;
  /** El catálogo no cargó: se muestra el error con "Reintentar". */
  loadError: boolean;
  onRetry: () => void;
  paymentPending: boolean;
}

const FEATURED_ID = 'geisha-narino';
type Sort = 'featured' | 'price-asc' | 'price-desc' | 'stock';

const SORTERS: Record<Sort, (a: Product, b: Product) => number> = {
  featured: () => 0,
  'price-asc': (a, b) => a.priceInCents - b.priceInCents,
  'price-desc': (a, b) => b.priceInCents - a.priceInCents,
  stock: (a, b) => b.stock - a.stock,
};

const isSort = (value: string): value is Sort => value in SORTERS;

function purchaseMessage(items: readonly CartLine[], products: readonly Product[]): string {
  const bags = cartCount(items);
  const bagsText = `${bags} ${bags === 1 ? 'bolsa' : 'bolsas'}`;
  const [only] = items;
  const what =
    items.length === 1 && only
      ? (products.find((product) => product.id === only.productId)?.name ?? '1 café')
      : `${items.length} cafés`;
  return `Compraste ${bagsText} de ${what}. Ya estamos preparando tu envío.`;
}

const scrollToGrid = () => {
  document.getElementById('cafes')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

export function CatalogPage({
  products,
  cartLines,
  lastPurchase,
  onViewPurchase,
  onOpenProduct,
  onOpenCart,
  onOpenOrder,
  onQuickAdd,
  onDismissNotice,
  loadError,
  onRetry,
  paymentPending,
}: Props) {
  const [process, setProcess] = useState<CoffeeProcess | null>(null);
  const [sort, setSort] = useState<Sort>('featured');
  const [hideSoldOut, setHideSoldOut] = useState(false);
  const [toast, setToast] = useState<{ id: number; name: string; atLimit: boolean } | null>(null);

  const bought = new Set(lastPurchase?.items.map((item) => item.productId));
  const featured = products?.find((product) => product.id === FEATURED_ID && product.stock > 0) ?? null;

  const visible = useMemo(() => {
    if (!products) return [];
    return products
      .filter((product) => !process || product.process === process)
      .filter((product) => !hideSoldOut || product.stock > 0)
      .sort(SORTERS[sort]);
  }, [products, process, hideSoldOut, sort]);

  function quickAdd(product: Product) {
    onQuickAdd(product.id);
    const atLimit = quantityInCart(cartLines, product.id) + 1 >= MAX_BAGS_PER_COFFEE;
    setToast({ id: Date.now(), name: product.name, atLimit });
  }

  const resetFilters = () => {
    setProcess(null);
    setHideSoldOut(false);
  };

  return (
    <div className={styles.page}>
      <StoreHeader
        cartCount={cartCount(cartLines)}
        onOpenCart={onOpenCart}
        onGoToCatalog={scrollToGrid}
        onOpenOrder={onOpenOrder}
        paymentPending={paymentPending}
      />

      {toast && (
        <Toast
          key={toast.id}
          message={`Agregaste 1 bolsa de ${toast.name}.${
            toast.atLimit ? ` Llegaste al máximo de ${MAX_BAGS_PER_COFFEE} por café.` : ''
          }`}
          actionLabel="Ver carrito"
          onAction={onOpenCart}
          onDone={() => {
            setToast(null);
          }}
        />
      )}

      {lastPurchase && products && (
        <div className={styles.notice} role="status">
          <p>
            {purchaseMessage(lastPurchase.items, products)}{' '}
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

      <main>
        <section className={styles.hero} aria-labelledby="catalog-title">
          <div className={styles.heroText}>
            <h1 id="catalog-title" className={styles.title}>
              Cafés de un solo lote
            </h1>
            <p className={styles.lead}>
              Seis lotes pequeños de fincas colombianas, tostados cada lunes. Cuando un lote se acaba, no
              vuelve.
            </p>
            <div className={styles.heroActions}>
              <button type="button" className="btn btn-primary" onClick={scrollToGrid}>
                Ver los cafés
              </button>
              <a className="btn btn-ghost" href="#envios">
                Cómo enviamos
              </a>
            </div>
            <p className={styles.orderHint}>
              ¿Ya compraste?{' '}
              <button type="button" onClick={onOpenOrder}>
                Consulta tu pedido
              </button>{' '}
              con la referencia y tu correo.
            </p>
          </div>

          {featured && (
            <article className={styles.featured} aria-labelledby="featured-name">
              <div className={styles.featuredArt}>
                <ProductArt
                  name={featured.name}
                  image={featured.image}
                  lot={featured.lot}
                  stock={featured.stock}
                  lotSize={featured.lotSize}
                />
              </div>
              <div className={styles.featuredInfo}>
                <span className={styles.featuredChip}>Edición limitada</span>
                <h2 id="featured-name" className={styles.featuredName}>
                  {featured.name}, {featured.region}
                </h2>
                <p className={styles.featuredText}>{featured.description}</p>
                <p className={styles.featuredStock}>
                  Quedan {featured.stock} de {featured.lotSize} bolsas del lote {featured.lot}.
                </p>
                <button
                  type="button"
                  className={styles.featuredCta}
                  onClick={() => {
                    onOpenProduct(featured.id);
                  }}
                >
                  Ver el lote
                </button>
              </div>
            </article>
          )}
        </section>

        <section id="cafes" className={styles.shop} aria-labelledby="shop-title">
          <div className={styles.toolbar}>
            <h2 id="shop-title" className={styles.shopTitle}>
              Nuestros cafés <span className={styles.count}>{products ? visible.length : ''}</span>
            </h2>
            <div className={styles.controls}>
              <label className={styles.toggle}>
                <input
                  type="checkbox"
                  checked={hideSoldOut}
                  onChange={(event) => {
                    setHideSoldOut(event.target.checked);
                  }}
                />
                <span>Ocultar agotados</span>
              </label>
              <label className={styles.sort}>
                <span className="visually-hidden">Ordenar por</span>
                <select
                  value={sort}
                  onChange={(event) => {
                    const { value } = event.target;
                    if (isSort(value)) setSort(value);
                  }}
                >
                  <option value="featured">Destacados</option>
                  <option value="price-asc">Menor precio</option>
                  <option value="price-desc">Mayor precio</option>
                  <option value="stock">Más disponibles</option>
                </select>
              </label>
            </div>
            <div className={styles.chips} role="group" aria-label="Filtrar por proceso">
              <button
                type="button"
                aria-pressed={process === null}
                onClick={() => {
                  setProcess(null);
                }}
              >
                Todos
              </button>
              {PROCESSES.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={process === option}
                  onClick={() => {
                    setProcess(option);
                  }}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          {!products && loadError ? (
            <div className={styles.loadError} role="alert">
              <p className={styles.loadErrorTitle}>No pudimos cargar los cafés.</p>
              <p>
                Revisa tu conexión e inténtalo de nuevo.
                {cartLines.length > 0 && ' Tu carrito sigue guardado.'}
              </p>
              <button type="button" className="btn btn-primary" onClick={onRetry}>
                Reintentar
              </button>
            </div>
          ) : !products ? (
            <ul className={styles.grid} aria-busy="true">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className={styles.skeleton} />
              ))}
              <li className="visually-hidden">Cargando los cafés</li>
            </ul>
          ) : visible.length === 0 ? (
            <div className={styles.empty}>
              <p>No hay cafés con ese filtro.</p>
              <button type="button" className="btn btn-ghost" onClick={resetFilters}>
                Ver todos los cafés
              </button>
            </div>
          ) : (
            <ul className={styles.grid}>
              {visible.map((product) => (
                <li key={product.id}>
                  <ProductCard
                    product={product}
                    justBought={bought.has(product.id)}
                    onOpen={() => {
                      onOpenProduct(product.id);
                    }}
                    onQuickAdd={() => {
                      quickAdd(product);
                    }}
                    canAdd={maxAddable(product.stock, quantityInCart(cartLines, product.id)) > 0}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      <StoreFooter onOpenOrder={onOpenOrder} deliveryFeeText={formatCOP(DELIVERY_FEE_IN_CENTS)} />
    </div>
  );
}
