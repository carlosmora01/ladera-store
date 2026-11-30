import styles from './StockMeter.module.css';
import { cx } from './class-names';

interface Props {
  stock: number;
  lotSize: number;
  lot: string;
  /** Bolsas de este café en el carrito (siguen contando en el stock). */
  inCart?: number;
  /** Bolsas que sumaría el botón de agregar (vista previa). */
  preview?: number;
}

const tone = (stock: number) => (stock === 0 ? styles.out : stock <= 5 ? styles.low : styles.ok);

function headline(stock: number): string {
  if (stock === 0) return 'Lote agotado';
  if (stock === 1) return 'Queda 1 bolsa';
  if (stock <= 5) return `Últimas ${stock} bolsas`;
  return `Quedan ${stock} bolsas`;
}

function cartLegend(mine: number, stock: number): string {
  if (mine === stock) return stock === 1 ? 'Está en tu carrito' : `Las ${stock} en tu carrito`;
  return `${mine} en tu carrito`;
}

const percent = (part: number, whole: number) => (whole === 0 ? 0 : (part / whole) * 100);

export function StockMeter({ stock, lotSize, lot, inCart = 0, preview = 0 }: Props) {
  const sold = lotSize - stock;
  const mine = Math.min(inCart, stock);
  const next = Math.min(preview, stock - mine);
  const valueText = `${stock} de ${lotSize} bolsas disponibles` + (mine > 0 ? `, ${mine} en tu carrito` : '');

  return (
    <div className={cx(styles.meter, tone(stock))}>
      <div className={styles.top}>
        <p className={styles.headline} aria-live="polite">
          {headline(stock)}
        </p>
        {mine > 0 && (
          <p key={mine} className={styles.legend}>
            <span className={styles.swatch} aria-hidden="true" />
            {cartLegend(mine, stock)}
          </p>
        )}
      </div>
      <div
        className={styles.track}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={lotSize}
        aria-valuenow={stock}
        aria-valuetext={valueText}
        aria-label={`Bolsas disponibles del lote ${lot}`}
      >
        <span className={styles.fill} style={{ width: `${percent(stock, lotSize)}%` }}>
          <span
            className={styles.next}
            style={{ width: `${percent(next, stock)}%`, right: `${percent(mine, stock)}%` }}
          />
          {/* Ancho mínimo para que una sola bolsa se vea. */}
          <span
            className={styles.mine}
            style={{ width: `${percent(mine, stock)}%`, minWidth: mine > 0 ? 12 : 0 }}
          />
        </span>
      </div>
      <div className={styles.foot}>
        <span>{sold === lotSize ? 'Se vendió todo el lote' : `${sold} vendidas`}</span>
        <span>
          Lote {lot} de {lotSize} bolsas
        </span>
      </div>
    </div>
  );
}
