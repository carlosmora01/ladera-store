import { BRAND_LABEL, formatCardNumber, formatExpiry, onlyDigits } from '../../domain/card';
import type { CardSummary } from '../../domain/checkout';
import { validateCard } from '../../domain/validation';
import { BrandLogo } from '../kit/BrandLogo';
import { Field, fieldInputClass } from '../kit/Field';
import { CardPreview } from './CardPreview';
import styles from './CardStep.module.css';
import type { CheckoutForm } from './use-checkout-form';

interface Props {
  form: CheckoutForm;
  /** La tarjeta que venía guardada, para volver a ella desde "Usar otra tarjeta". */
  savedCard: CardSummary | null;
}

const INSTALLMENTS = Array.from({ length: 36 }, (_, i) => i + 1);

const describedBy = (id: string, error: string | undefined) => (error ? `${id}-msg` : undefined);

const advance = (nextId: string) => {
  document.getElementById(nextId)?.focus();
};

export function CardStep({ form, savedCard }: Props) {
  const { card, cardSummary, useNewCard, updateCard, cardError, touch } = form;

  if (cardSummary && !useNewCard) {
    return (
      <>
        <div className={styles.savedCard}>
          <span className={styles.savedChip}>
            {cardSummary.brand !== 'UNKNOWN' && <BrandLogo brand={cardSummary.brand} tone="light" />}
          </span>
          <span className={styles.savedText}>
            <strong>
              {BRAND_LABEL[cardSummary.brand]} terminada en {cardSummary.last4}
            </strong>
            <span>{cardSummary.holder}</span>
          </span>
        </div>
        <Field id="cc-installments-saved" label="Cuotas" float="always">
          <select
            id="cc-installments-saved"
            className={fieldInputClass}
            value={cardSummary.installments}
            onChange={(event) => {
              form.setCardSummary({ ...cardSummary, installments: Number(event.target.value) });
            }}
          >
            {INSTALLMENTS.map((n) => (
              <option key={n} value={n}>
                {n === 1 ? '1 cuota' : `${n} cuotas`}
              </option>
            ))}
          </select>
        </Field>
        <button
          type="button"
          className={styles.linkBtn}
          onClick={() => {
            form.setUseNewCard(true);
          }}
        >
          Usar otra tarjeta
        </button>
        <p className={styles.secure}>
          <LockIcon />
          Guardamos solo un código de la pasarela, nunca el número de tu tarjeta.
        </p>
      </>
    );
  }

  const numberError = cardError('number');
  const expiryError = cardError('expiry');
  const cvcError = cardError('cvc');
  const holderError = cardError('holder');

  return (
    <>
      <div className={styles.preview}>
        <CardPreview
          number={card.number}
          holder={card.holder}
          expiry={card.expiry}
          cvcLength={card.cvc.length}
          flipped={form.cvcFocused}
        />
      </div>

      <Field id="cc-number" label="Número de la tarjeta" error={numberError}>
        <input
          id="cc-number"
          className={fieldInputClass}
          inputMode="numeric"
          autoComplete="cc-number"
          placeholder="0000 0000 0000 0000"
          value={card.number}
          maxLength={19}
          onChange={(event) => {
            const value = formatCardNumber(event.target.value);
            updateCard('number', value);
            if (onlyDigits(value).length === 16 && !validateCard({ ...card, number: value }).number) {
              advance('cc-exp');
            }
          }}
          onBlur={() => {
            touch('card.number');
          }}
          aria-invalid={numberError !== undefined}
          aria-describedby={describedBy('cc-number', numberError)}
          style={{ paddingRight: 96 }}
        />
        <span className={styles.brands} aria-hidden="true">
          {form.brand === 'UNKNOWN' ? (
            <>
              <BrandLogo brand="VISA" className={styles.brandDim} />
              <BrandLogo brand="MASTERCARD" className={styles.brandDim} />
            </>
          ) : (
            <BrandLogo brand={form.brand} className={styles.brandOn} />
          )}
        </span>
      </Field>

      <div className={styles.trio}>
        <Field id="cc-exp" label="Vence" error={expiryError}>
          <input
            id="cc-exp"
            className={fieldInputClass}
            inputMode="numeric"
            autoComplete="cc-exp"
            placeholder="MM/AA"
            value={card.expiry}
            maxLength={5}
            onChange={(event) => {
              const value = formatExpiry(event.target.value);
              updateCard('expiry', value);
              if (value.length === 5 && !validateCard({ ...card, expiry: value }).expiry) advance('cc-csc');
            }}
            onBlur={() => {
              touch('card.expiry');
            }}
            aria-invalid={expiryError !== undefined}
            aria-describedby={describedBy('cc-exp', expiryError)}
          />
        </Field>
        <Field id="cc-csc" label="CVC" error={cvcError}>
          <input
            id="cc-csc"
            className={fieldInputClass}
            inputMode="numeric"
            autoComplete="cc-csc"
            placeholder="123"
            value={card.cvc}
            maxLength={3}
            onChange={(event) => {
              const value = onlyDigits(event.target.value).slice(0, 3);
              updateCard('cvc', value);
              if (value.length === 3) advance('cc-name');
            }}
            onFocus={() => {
              form.setCvcFocused(true);
            }}
            onBlur={() => {
              form.setCvcFocused(false);
              touch('card.cvc');
            }}
            aria-invalid={cvcError !== undefined}
            aria-describedby={describedBy('cc-csc', cvcError)}
          />
        </Field>
        <Field id="cc-installments" label="Cuotas" float="always">
          <select
            id="cc-installments"
            className={fieldInputClass}
            value={card.installments}
            onChange={(event) => {
              updateCard('installments', Number(event.target.value));
            }}
          >
            {INSTALLMENTS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field id="cc-name" label="Nombre como aparece en la tarjeta" error={holderError}>
        <input
          id="cc-name"
          className={fieldInputClass}
          autoComplete="cc-name"
          autoCapitalize="characters"
          placeholder="ANA M GÓMEZ"
          value={card.holder}
          onChange={(event) => {
            updateCard('holder', event.target.value);
          }}
          onBlur={() => {
            touch('card.holder');
          }}
          aria-invalid={holderError !== undefined}
          aria-describedby={describedBy('cc-name', holderError)}
        />
      </Field>

      {savedCard && (
        <button
          type="button"
          className={styles.linkBtn}
          onClick={() => {
            form.setCardSummary(savedCard);
            form.setUseNewCard(false);
          }}
        >
          Volver a {BRAND_LABEL[savedCard.brand]} terminada en {savedCard.last4}
        </button>
      )}
    </>
  );
}

function LockIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
    >
      <rect x="3" y="7" width="10" height="7" rx="1.5" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
}
