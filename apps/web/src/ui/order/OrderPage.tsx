import { useEffect, useRef, useState, type SubmitEvent } from 'react';

import type { OrderQuery } from '../../domain/checkout';
import { formatDateTime } from '../../domain/dates';
import { DELIVERY_FEE_IN_CENTS, formatCOP } from '../../domain/money';
import { isReference, normalizeReference } from '../../domain/reference';
import type { Transaction, TransactionStatus } from '../../domain/transaction';
import { isEmail } from '../../domain/validation';
import { cx } from '../kit/class-names';
import { Field, fieldInputClass } from '../kit/Field';
import { StoreFooter } from '../kit/StoreFooter';
import { StoreHeader } from '../kit/StoreHeader';
import { DeliveryCard } from '../payment/DeliveryCard';
import styles from './OrderPage.module.css';

export type OrderLookupState =
  { kind: 'idle' | 'loading' | 'missing' | 'error' } | { kind: 'found'; transaction: Transaction };

interface Props {
  cartCount: number;
  /** Lo último que se consultó: llena el formulario, no busca por sí solo. */
  initialQuery: OrderQuery | null;
  result: OrderLookupState;
  onSearch: (query: OrderQuery) => void;
  onOpenCart: () => void;
  onGoToCatalog: () => void;
  onOpenOrder: () => void;
  paymentPending: boolean;
}

const STATUS_TEXT: Record<TransactionStatus, string> = {
  APPROVED: 'Pago aprobado',
  DECLINED: 'Pago rechazado',
  ERROR: 'Pago con error',
  PENDING: 'Pago en proceso',
  VOIDED: 'Pago anulado',
};

const STATUS_CLASS: Record<TransactionStatus, string | undefined> = {
  APPROVED: styles.approved,
  DECLINED: styles.declined,
  ERROR: styles.error,
  PENDING: styles.pending,
  VOIDED: styles.voided,
};

const focusById = (id: string) => {
  document.getElementById(id)?.focus();
};

export function OrderPage({
  cartCount,
  initialQuery,
  result,
  onSearch,
  onOpenCart,
  onGoToCatalog,
  onOpenOrder,
  paymentPending,
}: Props) {
  const [reference, setReference] = useState(initialQuery?.reference ?? '');
  const [email, setEmail] = useState(initialQuery?.email ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const previousKind = useRef(result.kind);

  // Al terminar una búsqueda, el foco va al resultado; al abrir la página no se mueve.
  useEffect(() => {
    const finished = result.kind !== 'idle' && result.kind !== 'loading';
    if (finished && previousKind.current !== result.kind) resultRef.current?.focus();
    previousKind.current = result.kind;
  }, [result.kind]);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = normalizeReference(reference);
    if (!isReference(normalized)) {
      setFormError('La referencia tiene la forma LAD-7K2Q9DXM4P y te la mostramos al terminar el pago.');
      focusById('o-ref');
      return;
    }
    if (!isEmail(email)) {
      setFormError('Escribe el correo con el que hiciste la compra.');
      focusById('o-email');
      return;
    }
    setFormError(null);
    setReference(normalized);
    onSearch({ reference: normalized, email: email.trim() });
  }

  return (
    <div className={styles.page}>
      <StoreHeader
        cartCount={cartCount}
        onOpenCart={onOpenCart}
        onGoToCatalog={onGoToCatalog}
        onOpenOrder={onOpenOrder}
        current="order"
        paymentPending={paymentPending}
      />

      <main className={styles.main}>
        <h1 className={styles.title}>Consulta tu pedido</h1>
        <p className={styles.lead}>
          Escribe la referencia que te mostramos al pagar y el correo con el que compraste. No necesitas
          cuenta.
        </p>

        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <Field id="o-ref" label="Referencia">
            <input
              id="o-ref"
              className={fieldInputClass}
              placeholder="LAD-7K2Q9DXM4P"
              autoCapitalize="characters"
              autoComplete="off"
              value={reference}
              onChange={(event) => {
                setReference(event.target.value);
              }}
            />
          </Field>
          <Field id="o-email" label="Correo de la compra">
            <input
              id="o-email"
              className={fieldInputClass}
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="nombre@example.com"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
              }}
            />
          </Field>
          {formError && (
            <p className={styles.formError} role="alert">
              {formError}
            </p>
          )}
          <button type="submit" className="btn btn-primary" disabled={result.kind === 'loading'}>
            {result.kind === 'loading' ? 'Buscando tu pedido…' : 'Consultar'}
          </button>
        </form>

        <div ref={resultRef} tabIndex={-1} className={styles.result}>
          {result.kind === 'missing' && (
            <p className={styles.missing}>
              No encontramos un pedido con esa referencia y ese correo. Revisa los dos datos e inténtalo de
              nuevo.
            </p>
          )}

          {result.kind === 'error' && (
            <p className={styles.missing}>
              No pudimos consultar tu pedido. Revisa la conexión e inténtalo de nuevo.
            </p>
          )}

          {result.kind === 'found' && <OrderSummary transaction={result.transaction} />}
        </div>
      </main>

      <StoreFooter onOpenOrder={onOpenOrder} deliveryFeeText={formatCOP(DELIVERY_FEE_IN_CENTS)} />
    </div>
  );
}

function noDeliveryText(status: TransactionStatus): string {
  if (status === 'PENDING')
    return 'Estamos confirmando el pago con tu banco. El envío se asigna apenas se apruebe.';
  if (status === 'APPROVED') return 'Tu pago está aprobado. Estamos asignando el envío.';
  return 'Este pedido no se cobró, así que no tiene envío.';
}

function OrderSummary({ transaction }: { transaction: Transaction }) {
  const { status, delivery, customer } = transaction;
  return (
    <article className={styles.order} aria-labelledby="order-ref">
      <header className={styles.orderHead}>
        <div>
          <h2 id="order-ref" className={styles.orderRef}>
            {transaction.reference}
          </h2>
          <p className={styles.orderMeta}>
            {formatDateTime(transaction.createdAt)}
            {customer.fullName ? `, a nombre de ${customer.fullName}` : ''}
          </p>
        </div>
        <span className={cx(styles.status, STATUS_CLASS[status])}>{STATUS_TEXT[status]}</span>
      </header>

      <ul className={styles.items}>
        {transaction.lines.map((line) => (
          <li key={line.productId}>
            <span>
              {line.quantity} × {line.name}
            </span>
            <span>{formatCOP(line.lineTotalInCents)}</span>
          </li>
        ))}
        <li className={styles.total}>
          <span>{status === 'APPROVED' ? 'Total pagado' : 'Total'}</span>
          <span>{formatCOP(transaction.totalInCents)}</span>
        </li>
      </ul>

      {delivery ? (
        <DeliveryCard delivery={delivery} withTimeline headingLevel={3} />
      ) : (
        <p className={styles.noDelivery}>{noDeliveryText(status)}</p>
      )}
    </article>
  );
}
