import { formatAltitude, type Product } from '../../domain/catalog';
import { formatCOP } from '../../domain/money';
import { cx } from '../kit/class-names';
import { ProductArt } from '../kit/ProductArt';
import styles from './ProductCard.module.css';

interface Props {
  product: Product;
  /** Se acaba de comprar: el sello se anima con el stock nuevo. */
  justBought?: boolean;
  onOpen: () => void;
  /** Agregar una bolsa sin entrar al detalle. Si no se pasa, no hay botón. */
  onQuickAdd?: () => void;
  /** false cuando ya no se puede agregar más (agotado o tope alcanzado). */
  canAdd?: boolean;
}

type Tone = 'ok' | 'low' | 'out';

export function stockLabel(stock: number): { text: string; tone: Tone } {
  if (stock === 0) return { text: 'Agotado', tone: 'out' };
  if (stock === 1) return { text: 'Queda 1', tone: 'low' };
  if (stock <= 5) return { text: `Últimas ${stock}`, tone: 'low' };
  return { text: `Quedan ${stock}`, tone: 'ok' };
}

/** ["Frambuesa", "Panela", "Jazmín"] -> "Frambuesa, panela y jazmín" */
export function listNotes(notes: readonly string[]): string {
  const words = notes.map((note, i) => (i === 0 ? note : note.toLowerCase()));
  const last = words.at(-1);
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} y ${last}` : (words[0] ?? '');
}

const BADGE_CLASS = { out: styles.out, low: styles.low, new: styles.new } as const;

function badgeFor(product: Product): { text: string; tone: keyof typeof BADGE_CLASS } | null {
  if (product.stock === 0) return { text: 'Agotado', tone: 'out' };
  if (product.stock <= 5) {
    return { text: product.stock === 1 ? 'Última bolsa' : `Últimas ${product.stock}`, tone: 'low' };
  }
  if (product.isNewLot) return { text: 'Nuevo lote', tone: 'new' };
  return null;
}

export function ProductCard({ product, justBought = false, onOpen, onQuickAdd, canAdd = true }: Props) {
  const stock = stockLabel(product.stock);
  const soldOut = stock.tone === 'out';
  const badge = badgeFor(product);

  return (
    <article className={cx(styles.card, soldOut ? styles.soldOut : undefined)}>
      <div className={styles.media}>
        <div className={styles.art}>
          <ProductArt
            name={product.name}
            region={`${product.region}, ${formatAltitude(product.altitudeMeters)}`}
            lot={product.lot}
            stock={product.stock}
            lotSize={product.lotSize}
            color={product.color}
            colorDeep={product.colorDeep}
            animateStamp={justBought}
          />
        </div>
        {badge && <span className={cx(styles.badge, BADGE_CLASS[badge.tone])}>{badge.text}</span>}
        {onQuickAdd && !soldOut && (
          <button
            type="button"
            className={styles.quickAdd}
            onClick={onQuickAdd}
            disabled={!canAdd}
            aria-label={
              canAdd
                ? `Agregar una bolsa de ${product.name} al carrito`
                : `Ya tienes el máximo de ${product.name}`
            }
            title={canAdd ? 'Agregar al carrito' : 'Ya tienes el máximo en el carrito'}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M10 4.5v11M4.5 10h11" />
            </svg>
          </button>
        )}
      </div>
      <div className={styles.body}>
        <h3 className={styles.name}>
          <button type="button" className={styles.open} onClick={onOpen}>
            {product.name}
          </button>
        </h3>
        <p className={styles.origin}>
          {product.region}, {product.process.toLowerCase()}
        </p>
        <p className={styles.notes}>{listNotes(product.notes)}</p>
        <p className={styles.meta}>
          <span className={styles.price}>{formatCOP(product.priceInCents)}</span>
          {stock.tone === 'ok' && <span className={styles.stock}>{stock.text}</span>}
        </p>
      </div>
    </article>
  );
}
