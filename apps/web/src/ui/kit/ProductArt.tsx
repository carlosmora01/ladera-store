import { useId } from 'react';

import styles from './ProductArt.module.css';
import { cx } from './class-names';

interface Props {
  name: string;
  /** Texto pequeño de la etiqueta, p. ej. "Huila, 1.750 m". */
  region: string;
  lot: string;
  stock: number;
  lotSize: number;
  color: string;
  colorDeep: string;
  /** Anima el sello cuando el stock acaba de cambiar. */
  animateStamp?: boolean;
}

const BODY =
  'M58 62 C51 160 45 300 51 372 Q53 393 74 395 L246 395 Q267 393 269 372 C275 300 269 160 262 62 Z';

export function ProductArt({
  name,
  region,
  lot,
  stock,
  lotSize,
  color,
  colorDeep,
  animateStamp = false,
}: Props) {
  const uid = useId();
  const shadeId = `${uid}-shade`;
  const shadowId = `${uid}-shadow`;
  const [first, ...rest] = name.split(' ');
  const second = rest.join(' ');
  const soldOut = stock === 0;

  return (
    <svg
      className={styles.art}
      viewBox="0 0 320 430"
      role="img"
      aria-label={`Bolsa de café ${name}, lote ${lot}`}
    >
      <defs>
        <linearGradient id={shadeId} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0.16" />
          <stop offset="0.12" stopColor="#000" stopOpacity="0" />
          <stop offset="0.74" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.8" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="0.86" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.18" />
        </linearGradient>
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

      <g className={styles.pouch}>
        <path d={BODY} fill={color} />
        <path d={BODY} fill={`url(#${shadeId})`} />
        <path
          d="M62 374 Q160 364 258 374"
          stroke="#22203a"
          strokeOpacity="0.18"
          strokeWidth="2"
          fill="none"
        />

        {/* sello superior */}
        <path d="M52 28 L268 28 L263 64 L57 64 Z" fill={colorDeep} />
        <g stroke="#000" strokeOpacity="0.14" strokeWidth="1.5">
          {Array.from({ length: 34 }, (_, i) => (
            <line key={i} x1={60 + i * 6.1} y1="33" x2={60 + i * 6.1} y2="59" />
          ))}
        </g>

        {/* válvula */}
        <circle cx="160" cy="102" r="12" fill={colorDeep} />
        <circle cx="160" cy="102" r="6.5" fill="none" stroke="#000" strokeOpacity="0.3" strokeWidth="1.5" />

        {/* etiqueta */}
        <rect x="80" y="142" width="160" height="200" rx="6" fill="#fbfaf6" />
        <text x="160" y="172" textAnchor="middle" className={styles.brand}>
          Ladera
        </text>
        <line x1="108" y1="184" x2="212" y2="184" stroke="#22203a" strokeOpacity="0.25" />
        {second ? (
          <>
            <text x="160" y="222" textAnchor="middle" className={styles.name}>
              {first}
            </text>
            <text x="160" y="254" textAnchor="middle" className={styles.name}>
              {second}
            </text>
          </>
        ) : (
          <text x="160" y="240" textAnchor="middle" className={styles.name}>
            {first}
          </text>
        )}
        <text x="160" y="280" textAnchor="middle" className={styles.region}>
          {region}
        </text>
        <text x="160" y="318" textAnchor="middle" className={styles.weight}>
          340 g en grano
        </text>
      </g>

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
