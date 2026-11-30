import { useId } from 'react';

import { formatDeliveryWindow } from '../../domain/dates';
import type { DeliveryStatus, TransactionDelivery } from '../../domain/transaction';
import styles from './DeliveryCard.module.css';

const STATUS_LABEL: Record<DeliveryStatus, string> = {
  PREPARING: 'Preparando envío',
  ON_HOLD: 'Confirmando disponibilidad',
  SHIPPED: 'En camino',
  DELIVERED: 'Entregado',
  CANCELLED: 'Envío cancelado',
};

const ON_HOLD_TEXT =
  'Tu pago está aprobado. Estamos confirmando que tengamos tus bolsas y te contamos en Mi pedido.';

type TimelineStatus = Exclude<DeliveryStatus, 'CANCELLED'>;

// Posición de cada estado en la línea de tiempo: el pago aprobado es la 0.
const POSITION: Record<TimelineStatus, number> = { PREPARING: 1, ON_HOLD: 1, SHIPPED: 2, DELIVERED: 3 };

function timelineLabels(status: TimelineStatus): readonly string[] {
  return [
    'Pago aprobado',
    status === 'ON_HOLD' ? STATUS_LABEL.ON_HOLD : 'Preparando envío',
    'En camino',
    'Entregado',
  ];
}

interface Props {
  delivery: TransactionDelivery;
  /** Muestra la línea de tiempo completa (en "Mi pedido"). */
  withTimeline?: boolean;
  /** Nivel del título: 2 en el estado del pago; 3 dentro de «Mi pedido». */
  headingLevel?: 2 | 3;
}

/** La entrega que el backend asignó al cliente al aprobarse el pago. */
export function DeliveryCard({ delivery, withTimeline = false, headingLevel = 2 }: Props) {
  const titleId = useId();
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  const { status, city, region, address, addressDetail } = delivery;
  const place = region ? `${city}, ${region}` : city;

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <div className={styles.head}>
        <Heading id={titleId} className={styles.title}>
          Tu envío
        </Heading>
        <span className={styles.chip}>{STATUS_LABEL[status]}</span>
      </div>
      <p className={styles.address}>
        {address ? (
          <>
            {address}
            {addressDetail ? `, ${addressDetail}` : ''}
            <br />
          </>
        ) : null}
        {place}
      </p>
      {status === 'ON_HOLD' && <p className={styles.eta}>{ON_HOLD_TEXT}</p>}
      {status === 'CANCELLED' && <p className={styles.eta}>Este envío se canceló.</p>}
      {status !== 'ON_HOLD' && status !== 'CANCELLED' && (
        <p className={styles.eta}>
          Llega {formatDeliveryWindow(delivery.estimatedFrom, delivery.estimatedTo)}.
        </p>
      )}

      {withTimeline && status !== 'CANCELLED' && (
        <ol className={styles.timeline}>
          {timelineLabels(status).map((label, i) => {
            const current = POSITION[status];
            const state = i < current ? styles.done : i === current ? styles.current : undefined;
            return (
              <li key={label} className={state} aria-current={i === current ? 'step' : undefined}>
                <span className={styles.dot} aria-hidden="true" />
                {label}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
