import type { FocusEvent } from 'react';

import type { CardSummary, LegalTerms } from '../../domain/checkout';
import type { CardForm, DeliveryForm } from '../../domain/validation';
import { cx } from '../kit/class-names';
import { StepIndicator } from '../kit/StepIndicator';
import { useDialog } from '../kit/use-dialog';
import { CardStep } from './CardStep';
import styles from './CheckoutModal.module.css';
import { DeliveryStep } from './DeliveryStep';
import { useCheckoutForm, type SubmittedDetails } from './use-checkout-form';

export type { SubmittedDetails } from './use-checkout-form';

/** Deja a la vista el campo que recibe el foco, también cuando el teclado del celular achica el espacio. */
function revealFocused(event: FocusEvent<HTMLFormElement>): void {
  event.target.scrollIntoView({ block: 'nearest' });
}

interface Props {
  /** Resumen del pedido, p. ej. "3 cafés, 5 bolsas". */
  contextLine: string;
  /** Texto accesible del botón de cerrar, según de dónde se abrió. */
  closeLabel: string;
  initialDelivery: DeliveryForm | null;
  /** Tarjeta ya tokenizada (solo token y últimos 4): no hay que volver a escribirla. */
  savedCard: CardSummary | null;
  /** Aviso arriba del formulario, p. ej. al recuperar el progreso. */
  notice: string | null;
  /** Los datos de entrega vienen de los que la persona pidió recordar. */
  initialRemember: boolean;
  initialAccepted: boolean;
  onForgetDelivery: () => void;
  /** Contratos de la pasarela; null mientras cargan. */
  legal: LegalTerms | null;
  legalError: boolean;
  onRetryLegal: () => void;
  onClose: () => void;
  /** Tokeniza en la pasarela; el número completo no sale de aquí. */
  onTokenize: (card: CardForm) => Promise<CardSummary>;
  onSubmit: (details: SubmittedDetails) => void;
}

export function CheckoutModal({
  contextLine,
  closeLabel,
  initialDelivery,
  savedCard,
  notice,
  initialRemember,
  initialAccepted,
  onForgetDelivery,
  legal,
  legalError,
  onRetryLegal,
  onClose,
  onTokenize,
  onSubmit,
}: Props) {
  const dialogRef = useDialog<HTMLDivElement>(onClose);
  const form = useCheckoutForm({
    initialDelivery,
    savedCard,
    initialRemember,
    initialAccepted,
    legal,
    legalError,
    onForgetDelivery,
    onTokenize,
    onSubmit,
  });
  const { step, direction } = form;
  const stepClass =
    direction === 'forward' ? styles.fromRight : direction === 'back' ? styles.fromLeft : undefined;

  return (
    <div className={styles.overlay}>
      <div className={styles.scrim} onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkout-title"
      >
        <header className={styles.header}>
          <div className={styles.headerRow}>
            <div>
              <h2 id="checkout-title" className={styles.title} tabIndex={-1} data-autofocus>
                {step === 1 ? 'Tarjeta de crédito' : 'Datos de entrega'}
              </h2>
              <p className={styles.context}>{contextLine}</p>
            </div>
            <button type="button" className={styles.close} onClick={onClose} aria-label={closeLabel}>
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
              </svg>
            </button>
          </div>
          <StepIndicator current={step} />
        </header>

        <form
          id="checkout-form"
          className={styles.body}
          onSubmit={form.handleSubmit}
          onFocus={revealFocused}
          noValidate
        >
          <div ref={form.bodyRef} key={step} className={cx(styles.step, stepClass)}>
            {notice && step === 1 && (
              <p className={styles.notice} role="status">
                {notice}
              </p>
            )}
            {step === 2 && form.usingRemembered && (
              <p className={styles.notice} role="status">
                Usamos los datos que guardaste en este dispositivo.{' '}
                <button type="button" className={styles.noticeLink} onClick={form.forgetDelivery}>
                  Olvidarlos
                </button>
              </p>
            )}

            {step === 1 ? (
              <CardStep form={form} savedCard={savedCard} />
            ) : (
              <DeliveryStep form={form} legal={legal} legalError={legalError} onRetryLegal={onRetryLegal} />
            )}
          </div>
        </form>

        <footer className={styles.footer}>
          {form.submitError && (
            <p className={styles.submitError} role="alert">
              {form.submitError}
            </p>
          )}
          <div className={styles.actions}>
            {step === 2 && (
              <button
                type="button"
                className={styles.backBtn}
                onClick={() => {
                  form.goTo(1);
                }}
                aria-label="Volver a la tarjeta"
              >
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M12.5 4.5L7 10l5.5 5.5" />
                </svg>
              </button>
            )}
            <button
              type="submit"
              form="checkout-form"
              className="btn btn-primary btn-block"
              disabled={form.busy}
            >
              {form.busy
                ? 'Verificando la tarjeta…'
                : step === 1
                  ? 'Continuar a la entrega'
                  : 'Continuar al resumen'}
            </button>
          </div>
          <p className={styles.footerNote}>
            {form.stepHasErrors
              ? 'Revisa los campos marcados en rojo.'
              : step === 1
                ? 'Solo verificamos la tarjeta. Aún no se cobra nada.'
                : 'Verás el total antes de pagar.'}
          </p>
        </footer>
      </div>
    </div>
  );
}
