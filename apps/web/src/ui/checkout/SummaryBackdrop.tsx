import { useState } from 'react';

import { BRAND_LABEL } from '../../domain/card';
import { formatPresentation, type Product } from '../../domain/catalog';
import type { CardSummary, Quote } from '../../domain/checkout';
import { formatCOP } from '../../domain/money';
import type { DeliveryForm } from '../../domain/validation';
import { BrandLogo } from '../kit/BrandLogo';
import { cx } from '../kit/class-names';
import { photoVariant } from '../kit/photo-variant';
import { StepIndicator } from '../kit/StepIndicator';
import { useDialog } from '../kit/use-dialog';
import styles from './SummaryBackdrop.module.css';

interface Props {
  /** La cotización del backend; null mientras se calcula. */
  quote: Quote | null;
  quoteError: boolean;
  onRetryQuote: () => void;
  /** Para las fotos de las miniaturas. */
  products: readonly Product[];
  delivery: DeliveryForm;
  card: CardSummary;
  paying: boolean;
  error: string | null;
  onEdit: () => void;
  onPay: () => void;
}

/** Capa trasera con el contexto del pedido y capa frontal con el total. */
export function SummaryBackdrop({
  quote,
  quoteError,
  onRetryQuote,
  products,
  delivery,
  card,
  paying,
  error,
  onEdit,
  onPay,
}: Props) {
  const dialogRef = useDialog<HTMLDivElement>(paying ? undefined : onEdit);
  const [frontOpen, setFrontOpen] = useState(true);
  const lines = quote?.lines ?? [];
  const bags = quote ? `${quote.bags} ${quote.bags === 1 ? 'bolsa' : 'bolsas'}` : '';
  // Todos los cafés vienen en la misma presentación.
  const grams = products.find((product) => product.id === quote?.lines[0]?.productId)?.presentationGrams;
  const presentation = grams === undefined ? null : formatPresentation(grams);
  const total = quote ? formatCOP(quote.totalInCents) : null;

  return (
    <div className={styles.overlay}>
      <div
        ref={dialogRef}
        className={styles.frame}
        role="dialog"
        aria-modal="true"
        aria-labelledby="summary-title"
      >
        <div className={styles.back}>
          <header className={styles.appBar}>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={onEdit}
              disabled={paying}
              aria-label="Volver a tus datos"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M12.5 4.5L7 10l5.5 5.5" />
              </svg>
            </button>
            <h2 id="summary-title" className={styles.title} tabIndex={-1} data-autofocus>
              Revisa tu pedido
            </h2>
          </header>

          <StepIndicator current={3} tone="dark" />

          <dl className={styles.facts}>
            <div>
              <dt>{lines.length === 1 ? 'Producto' : 'Productos'}</dt>
              <dd>
                <ul className={styles.items}>
                  {lines.map((line) => {
                    const product = products.find((candidate) => candidate.id === line.productId);
                    return (
                      <li key={line.productId} className={styles.item}>
                        {product && (
                          <span className={styles.itemThumb}>
                            <img
                              src={photoVariant(product.image, 192)}
                              alt=""
                              width="24"
                              height="24"
                              loading="lazy"
                              decoding="async"
                            />
                          </span>
                        )}
                        {line.quantity} × {line.name}
                      </li>
                    );
                  })}
                </ul>
              </dd>
            </div>
            <div>
              <dt>Envío a</dt>
              <dd>
                {delivery.fullName}
                <br />
                {delivery.address}
                {delivery.addressDetail ? `, ${delivery.addressDetail}` : ''}
                <br />
                {delivery.city}, {delivery.region}
              </dd>
            </div>
            <div>
              <dt>Pago con</dt>
              <dd className={styles.cardLine}>
                {card.brand !== 'UNKNOWN' && (
                  <BrandLogo brand={card.brand} tone="light" className={styles.cardLogo} />
                )}
                <span>
                  {BRAND_LABEL[card.brand]} terminada en {card.last4}
                  <br />
                  <span className={styles.muted}>
                    {card.installments === 1 ? 'En 1 cuota' : `En ${card.installments} cuotas`}
                  </span>
                </span>
              </dd>
            </div>
          </dl>

          <button type="button" className={styles.editBtn} onClick={onEdit} disabled={paying}>
            Editar datos
          </button>
        </div>

        <section
          className={cx(styles.front, frontOpen ? undefined : styles.lowered)}
          aria-labelledby="total-label"
        >
          <button
            type="button"
            className={styles.frontHeader}
            onClick={() => {
              setFrontOpen((open) => !open);
            }}
            aria-expanded={frontOpen}
            aria-controls="summary-breakdown"
          >
            <span id="total-label" className={styles.frontLabel}>
              Total a pagar
            </span>
            <span className={styles.frontTotal}>{total ?? (quoteError ? '—' : 'Calculando el total…')}</span>
            <svg className={styles.chevron} viewBox="0 0 20 20" aria-hidden="true">
              <path d="M5 8l5 5 5-5" />
            </svg>
            <span className="visually-hidden">
              {frontOpen ? 'Bajar para ver los datos' : 'Subir el desglose'}
            </span>
          </button>

          {/* Plegado queda inert para que "Pagar" no reciba foco. */}
          <div id="summary-breakdown" className={styles.collapse} inert={!frontOpen}>
            <div className={styles.clip}>
              <div className={styles.frontBody}>
                {quote && (
                  <dl className={styles.rows}>
                    <div>
                      <dt>
                        Productos
                        <span className={styles.sub}>
                          {presentation ? `${bags} de ${presentation}` : bags}
                        </span>
                      </dt>
                      <dd>{formatCOP(quote.productsInCents)}</dd>
                    </div>
                    <div>
                      <dt>IVA (19 %)</dt>
                      <dd>{formatCOP(quote.vatInCents)}</dd>
                    </div>
                    <div>
                      <dt>Tarifa base</dt>
                      <dd>{formatCOP(quote.baseFeeInCents)}</dd>
                    </div>
                    <div>
                      <dt>Envío</dt>
                      <dd>{formatCOP(quote.deliveryFeeInCents)}</dd>
                    </div>
                    <div className={styles.totalRow}>
                      <dt>Total</dt>
                      <dd>{formatCOP(quote.totalInCents)}</dd>
                    </div>
                  </dl>
                )}

                {quoteError && !quote && (
                  <p className={styles.error} role="alert">
                    No pudimos calcular el total.{' '}
                    <button type="button" className={styles.retry} onClick={onRetryQuote}>
                      Reintentar
                    </button>
                  </p>
                )}

                {error && (
                  <p className={styles.error} role="alert">
                    {error}
                  </p>
                )}

                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={onPay}
                  disabled={paying || quote === null}
                >
                  {paying ? 'Creando la transacción…' : total ? `Pagar ${total}` : 'Pagar'}
                </button>
                <p className={styles.note}>Si el pago no se aprueba, no se hace ningún cobro.</p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
