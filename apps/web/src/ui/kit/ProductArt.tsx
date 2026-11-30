import { useId } from 'react';

import styles from './ProductArt.module.css';
import { cx } from './class-names';
import { photoVariant } from './photo-variant';

interface Props {
  name: string;
  /** Foto de la bolsa (WebP con fondo transparente, 1024×1024; se muestra la de 640). */
  image: string;
  lot: string;
  stock: number;
  lotSize: number;
  /** Anima el sello cuando el stock acaba de cambiar. */
  animateStamp?: boolean;
}

/** Foto de la bolsa con el sello del lote encima: el stock cambia en vivo, por eso el sello va en SVG. */
export function ProductArt({ name, image, lot, stock, lotSize, animateStamp = false }: Props) {
  const shadowId = `${useId()}-shadow`;
  const soldOut = stock === 0;

  return (
    <svg
      className={styles.art}
      viewBox="0 0 320 430"
      role="img"
      aria-label={`Bolsa de café ${name}, lote ${lot}`}
    >
      <defs>
        <filter id={shadowId} x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>

      <ellipse
        cx="160"
        cy="404"
        rx="118"
        ry="11"
        fill="#22203a"
        opacity="0.22"
        filter={`url(#${shadowId})`}
      />

      {/* La bolsa ocupa ~x 210–810, y 60–960 del lienzo de 1024. */}
      <image href={photoVariant(image, 640)} x="-67" y="-17" width="455" height="455" />

      {/* sello del lote */}
      <g transform="translate(236 330) rotate(-14)">
        <g key={stock} className={cx(styles.stamp, animateStamp ? styles.stampAnimated : undefined)}>
          <circle r="38" fill="#fbfaf6" fillOpacity="0.55" />
          <circle r="35" fill="none" stroke="var(--violet)" strokeWidth="2.5" />
          <circle r="29" fill="none" stroke="var(--violet)" strokeWidth="1" strokeDasharray="2 3" />
          <text y="-9" textAnchor="middle" className={styles.stampLabel}>
            Lote {lot}
          </text>
          <text y="13" textAnchor="middle" className={soldOut ? styles.stampSoldOut : styles.stampCount}>
            {soldOut ? 'Agotado' : `${stock}/${lotSize}`}
          </text>
        </g>
      </g>
    </svg>
  );
}

/** Miniatura sin textos para listas (carrito, resumen). */
export function PouchThumb({ color, colorDeep }: { color: string; colorDeep: string }) {
  return (
    <svg className={styles.thumb} viewBox="0 0 60 80" aria-hidden="true">
      <path
        d="M10 12 C8.5 30 7.5 56 8.6 70 Q9 74.2 13 74.4 L47 74.4 Q51 74.2 51.4 70 C52.5 56 51.5 30 50 12 Z"
        fill={color}
      />
      <path d="M9 5 L51 5 L50 12.5 L10 12.5 Z" fill={colorDeep} />
      <circle cx="30" cy="20" r="2.4" fill={colorDeep} />
      <rect x="17" y="30" width="26" height="30" rx="2" fill="#fbfaf6" />
      <rect x="21" y="37" width="18" height="3" rx="1" fill="#22203a" opacity="0.75" />
      <rect x="23" y="43" width="14" height="2" rx="1" fill="#22203a" opacity="0.3" />
      <rect x="25" y="52" width="10" height="1.6" rx="0.8" fill="#22203a" opacity="0.25" />
    </svg>
  );
}
