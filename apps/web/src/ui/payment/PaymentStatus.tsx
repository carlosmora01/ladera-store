import { useEffect, useRef, useState, type RefObject } from 'react';

import { BRAND_LABEL, type CardBrand } from '../../domain/card';
import { formatCOP } from '../../domain/money';
import {
  isFinalStatus,
  type FinalStatus,
  type Transaction,
  type TransactionDelivery,
} from '../../domain/transaction';
import { cx } from '../kit/class-names';
import { StepIndicator } from '../kit/StepIndicator';
import { Wordmark } from '../kit/Wordmark';
import { DeliveryCard } from './DeliveryCard';
import styles from './PaymentStatus.module.css';

interface Props {
  transaction: Transaction;
  /** La tarjeta con la que se paga; null si no se conoce. */
  cardLabel: { brand: CardBrand; last4: string } | null;
  /** El pago lleva demasiado en PENDING: se explica y se deja salir. */
  slow: boolean;
  /** Segundos antes de volver solo a la tienda; null lo desactiva. */
  autoReturnSeconds: number | null;
  /** "Volver a la tienda" o "Volver a Geisha" en una compra directa. */
  backLabel?: string;
  /** Salir sin esperar: el pago se sigue confirmando en segundo plano. */
  onLeavePending?: (to: 'order' | 'store') => void;
  onBackToStore: () => void;
  /** Sin esta función no hay botón para intentar con otra tarjeta. */
  onRetry?: () => void;
  onOpenOrder: () => void;
}

type InnerProps = Props & { headingRef: RefObject<HTMLHeadingElement | null> };
type ResultProps = InnerProps & { status: FinalStatus };

export function PaymentStatus(props: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { status } = props.transaction;
  const { slow } = props;

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [status, slow]);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Wordmark />
      </header>
      <main className={styles.main}>
        {isFinalStatus(status) ? (
          <Result {...props} status={status} headingRef={headingRef} />
        ) : (
          <Processing {...props} headingRef={headingRef} />
        )}
      </main>
    </div>
  );
}

const cardText = (card: Props['cardLabel']) =>
  card ? `${BRAND_LABEL[card.brand]} terminada en ${card.last4}` : null;

function Processing({
  transaction,
  cardLabel,
  slow,
  backLabel = 'Volver a la tienda',
  onLeavePending,
  headingRef,
}: InnerProps) {
  return (
    <section className={styles.panel} aria-busy="true">
      <StepIndicator current={4} />
      <div className={styles.spinner} aria-hidden="true">
        <span />
      </div>
      <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
        {slow ? 'Tu pago sigue en proceso' : 'Procesando tu pago'}
      </h1>
      <p className={styles.lead}>
        {slow
          ? 'La pasarela todavía no confirma el cobro; a veces tarda unos minutos. Puedes esperar aquí o seguirlo desde Mi pedido.'
          : 'No cierres esta ventana. Si se recarga, retomamos donde quedaste.'}
      </p>

      <ol className={styles.progress}>
        <li className={styles.done}>
          <Mark state="done" />
          <span>
            Pedido creado
            <small>{transaction.id}</small>
          </span>
        </li>
        <li className={styles.active}>
          <Mark state="active" />
          <span>
            {slow
              ? 'Esperando la confirmación de la pasarela'
              : `Cobrando a ${cardText(cardLabel) ?? 'tu tarjeta'}`}
            <small>{formatCOP(transaction.totalInCents)}</small>
          </span>
        </li>
        <li>
          <Mark state="todo" />
          <span>Reservando tus bolsas y actualizando el stock</span>
        </li>
      </ol>

      {slow && onLeavePending && (
        <>
          <p className={styles.lookupHint}>
            No hagas otro pago mientras tanto, para no pagar dos veces. Tu referencia es{' '}
            <strong>{transaction.reference}</strong>.
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => {
                onLeavePending('order');
              }}
            >
              Ver el estado en Mi pedido
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-block"
              onClick={() => {
                onLeavePending('store');
              }}
            >
              {backLabel}
            </button>
            <p className={styles.countdown}>Seguimos revisando el pago aunque salgas de esta página.</p>
          </div>
        </>
      )}
    </section>
  );
}

function approvedLead(delivery: TransactionDelivery | null): string {
  if (!delivery) return 'Ya estamos preparando tu café.';
  if (delivery.status === 'ON_HOLD') {
    return 'Tu pago está aprobado. Estamos confirmando que tengamos tus bolsas y te contamos en Mi pedido.';
  }
  return `Ya estamos preparando tu café para enviarlo a ${delivery.city}.`;
}

const FAILED_COPY = {
  DECLINED: {
    title: 'Pago rechazado',
    lead: 'El banco no aprobó el pago y no se hizo ningún cobro. Puedes intentar con otra tarjeta.',
  },
  ERROR: {
    title: 'No pudimos completar el pago',
    lead: 'La pasarela no pudo procesar la tarjeta y no se hizo ningún cobro. Inténtalo de nuevo o usa otra tarjeta.',
  },
  VOIDED: {
    title: 'Pago anulado',
    lead: 'La pasarela anuló el pago y no quedó ningún cobro.',
  },
} as const;

function Result({
  status,
  transaction,
  cardLabel,
  autoReturnSeconds,
  backLabel = 'Volver a la tienda',
  onBackToStore,
  onRetry,
  onOpenOrder,
  headingRef,
}: ResultProps) {
  const { delivery } = transaction;
  const approved = status === 'APPROVED';
  const [stayed, setStayed] = useState(false);
  const seconds = useCountdown(approved && !stayed ? autoReturnSeconds : null, onBackToStore);
  const copy =
    status === 'APPROVED' ? { title: 'Pago aprobado', lead: approvedLead(delivery) } : FAILED_COPY[status];
  const card = cardText(cardLabel);

  return (
    <section className={cx(styles.panel, approved ? styles.ok : styles.fail)}>
      <div className={styles.badge} aria-hidden="true">
        <svg viewBox="0 0 48 48">
          {approved ? (
            <path className={styles.draw} d="M14 25l7 7 14-15" />
          ) : (
            <path className={styles.draw} d="M17 17l14 14M31 17L17 31" />
          )}
        </svg>
      </div>
      <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
        {copy.title}
      </h1>
      <p className={styles.lead}>{copy.lead}</p>

      <dl className={styles.details}>
        <div>
          <dt>Transacción</dt>
          <dd>{transaction.id}</dd>
        </div>
        <div>
          <dt>Referencia</dt>
          <dd>{transaction.reference}</dd>
        </div>
        <div>
          <dt>Bolsas</dt>
          <dd>{transaction.bags}</dd>
        </div>
        <div>
          <dt>{approved ? 'Total pagado' : 'Total'}</dt>
          <dd>{formatCOP(transaction.totalInCents)}</dd>
        </div>
        {card && (
          <div>
            <dt>Tarjeta</dt>
            <dd>{card}</dd>
          </div>
        )}
      </dl>

      {approved && delivery && (
        <>
          <DeliveryCard delivery={delivery} />
          <p className={styles.lookupHint}>
            Guarda la referencia <strong>{transaction.reference}</strong>: con ella y tu correo puedes{' '}
            <button type="button" className={styles.linkBtn} onClick={onOpenOrder}>
              consultar tu pedido
            </button>{' '}
            cuando quieras.
          </p>
        </>
      )}

      <div className={styles.actions}>
        {approved ? (
          <>
            <button type="button" className="btn btn-primary btn-block" onClick={onBackToStore}>
              {backLabel}
            </button>
            {seconds !== null && (
              <>
                <p className={styles.countdown} aria-live="off">
                  Volvemos solos en {seconds} s.
                </p>
                <button
                  type="button"
                  className="btn btn-ghost btn-block"
                  onClick={() => {
                    setStayed(true);
                  }}
                >
                  Quedarme aquí
                </button>
              </>
            )}
          </>
        ) : (
          <>
            {onRetry && (
              <button type="button" className="btn btn-primary btn-block" onClick={onRetry}>
                Intentar con otra tarjeta
              </button>
            )}
            <button
              type="button"
              className={cx('btn btn-block', onRetry ? 'btn-ghost' : 'btn-primary')}
              onClick={onBackToStore}
            >
              {backLabel}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function Mark({ state }: { state: 'done' | 'active' | 'todo' }) {
  return (
    <span className={styles.mark} aria-hidden="true">
      {state === 'done' && (
        <svg viewBox="0 0 16 16">
          <path d="M4 8.5l2.5 2.5L12 5.5" />
        </svg>
      )}
    </span>
  );
}

/** Cuenta atrás en segundos; llama a onDone una vez al llegar a 0. */
function useCountdown(from: number | null, onDone: () => void): number | null {
  const [left, setLeft] = useState(from);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    if (from === null) return;
    setLeft(from);
    const id = window.setInterval(() => {
      setLeft((seconds) => (seconds === null ? seconds : Math.max(0, seconds - 1)));
    }, 1_000);
    return () => {
      window.clearInterval(id);
    };
  }, [from]);

  useEffect(() => {
    if (left === 0) done.current();
  }, [left]);

  return from === null ? null : left;
}
