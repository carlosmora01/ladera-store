import { useEffect, useRef, useState, type SubmitEvent } from 'react';

import { cardFieldOf, detectBrand, type CardField } from '../../domain/card';
import type { Acceptance, CardSummary, LegalTerms } from '../../domain/checkout';
import {
  validateCard,
  validateDelivery,
  type CardForm,
  type DeliveryForm,
  type Errors,
} from '../../domain/validation';

export type Step = 1 | 2;

export interface SubmittedDetails {
  delivery: DeliveryForm;
  card: CardSummary;
  acceptance: Acceptance;
  /** Recordar los datos de entrega en este dispositivo. */
  remember: boolean;
}

interface Options {
  initialDelivery: DeliveryForm | null;
  savedCard: CardSummary | null;
  initialRemember: boolean;
  initialAccepted: boolean;
  legal: LegalTerms | null;
  legalError: boolean;
  onForgetDelivery: () => void;
  onTokenize: (card: CardForm) => Promise<CardSummary>;
  onSubmit: (details: SubmittedDetails) => void;
}

const EMPTY_CARD: CardForm = { number: '', holder: '', expiry: '', cvc: '', installments: 1 };
const EMPTY_DELIVERY: DeliveryForm = {
  fullName: '',
  email: '',
  phone: '',
  address: '',
  addressDetail: '',
  city: '',
  region: '',
};

// Orden de los campos de cada paso: el foco va al primer error.
const REJECTED_CARD_TEXT: Record<CardField, string> = {
  number: 'Esta tarjeta no se puede usar.',
  expiry: 'Revisa la fecha de vencimiento.',
  cvc: 'Revisa el código de seguridad.',
  holder: 'Revisa el nombre del titular.',
};

const CARD_FIELDS: readonly (readonly [keyof CardForm, string])[] = [
  ['number', 'cc-number'],
  ['expiry', 'cc-exp'],
  ['cvc', 'cc-csc'],
  ['holder', 'cc-name'],
];
const DELIVERY_FIELDS: readonly (readonly [keyof DeliveryForm, string])[] = [
  ['fullName', 'd-name'],
  ['email', 'd-email'],
  ['phone', 'd-phone'],
  ['address', 'd-address'],
  ['city', 'd-city'],
  ['region', 'd-region'],
];

const focusById = (id: string) => {
  document.getElementById(id)?.focus();
};

export function useCheckoutForm({
  initialDelivery,
  savedCard,
  initialRemember,
  initialAccepted,
  legal,
  legalError,
  onForgetDelivery,
  onTokenize,
  onSubmit,
}: Options) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<Step>(1);
  const [direction, setDirection] = useState<'forward' | 'back' | null>(null);

  const [card, setCard] = useState<CardForm>(EMPTY_CARD);
  const [cardSummary, setCardSummary] = useState<CardSummary | null>(savedCard);
  const [useNewCard, setUseNewCard] = useState(savedCard === null);
  const [delivery, setDelivery] = useState<DeliveryForm>(initialDelivery ?? EMPTY_DELIVERY);
  const [acceptedPolicy, setAcceptedPolicy] = useState(initialAccepted);
  const [acceptedData, setAcceptedData] = useState(initialAccepted);
  const [remember, setRemember] = useState(initialRemember);
  const [usingRemembered, setUsingRemembered] = useState(initialRemember && initialDelivery !== null);

  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState<Record<Step, boolean>>({ 1: false, 2: false });
  const [cvcFocused, setCvcFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  /** El campo que la pasarela rechazó, hasta que la persona lo cambie. */
  const [rejectedField, setRejectedField] = useState<CardField | null>(null);

  const cardErrors: Errors<CardForm> = validateCard(card);
  const deliveryErrors: Errors<DeliveryForm> = validateDelivery(delivery);
  const accepted = acceptedPolicy && acceptedData;

  const show = (current: Step, key: string) => submitted[current] || touched[key] === true;
  const cardError = (key: keyof CardForm) => {
    if (rejectedField === key) return REJECTED_CARD_TEXT[key];
    return show(1, `card.${key}`) ? cardErrors[key] : undefined;
  };
  const deliveryError = (key: keyof DeliveryForm) =>
    show(2, `delivery.${key}`) ? deliveryErrors[key] : undefined;
  const touch = (key: string) => {
    setTouched((current) => ({ ...current, [key]: true }));
  };

  const updateCard = <K extends keyof CardForm>(key: K, value: CardForm[K]) => {
    setCard((current) => ({ ...current, [key]: value }));
    if (rejectedField === key) setRejectedField(null);
  };
  const updateDelivery = <K extends keyof DeliveryForm>(key: K, value: DeliveryForm[K]) => {
    setDelivery((current) => ({ ...current, [key]: value }));
  };

  // Al cambiar de paso, el foco va al primer campo vacío del paso nuevo.
  useEffect(() => {
    if (!direction) return;
    const fields = bodyRef.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select');
    const target = Array.from(fields ?? []).find((field) => !field.value) ?? fields?.[0];
    target?.focus({ preventScroll: true });
  }, [step, direction]);

  function goTo(next: Step) {
    setDirection(next > step ? 'forward' : 'back');
    setSubmitError(null);
    setStep(next);
  }

  async function continueFromCard() {
    if (cardSummary && !useNewCard) {
      goTo(2);
      return;
    }
    const firstInvalid = CARD_FIELDS.find(([key]) => cardErrors[key]);
    if (firstInvalid) {
      setSubmitted((current) => ({ ...current, 1: true }));
      focusById(firstInvalid[1]);
      return;
    }
    setBusy(true);
    setSubmitError(null);
    setRejectedField(null);
    try {
      const summary = await onTokenize(card);
      setCardSummary(summary);
      setUseNewCard(false);
      // El número completo deja de existir en memoria.
      setCard(EMPTY_CARD);
      goTo(2);
    } catch (error) {
      const rejected = cardFieldOf(error);
      setRejectedField(rejected);
      if (rejected) {
        setSubmitted((current) => ({ ...current, 1: true }));
        focusById(CARD_FIELDS.find(([key]) => key === rejected)?.[1] ?? 'cc-number');
      } else {
        setSubmitError('No pudimos verificar la tarjeta. Revisa los datos o inténtalo de nuevo.');
      }
    } finally {
      setBusy(false);
    }
  }

  /** Vuelve a la tarjeta guardada y borra lo que se había escrito de la otra. */
  function discardCard() {
    setCard(EMPTY_CARD);
    setRejectedField(null);
    setCardSummary(savedCard);
    setUseNewCard(false);
  }

  function continueFromDelivery() {
    const firstInvalid = DELIVERY_FIELDS.find(([key]) => deliveryErrors[key]);
    if (firstInvalid || !accepted) {
      setSubmitted((current) => ({ ...current, 2: true }));
      focusById(firstInvalid ? firstInvalid[1] : acceptedPolicy ? 'terms-data' : 'terms-policy');
      return;
    }
    if (!legal) {
      setSubmitError(
        legalError
          ? 'No pudimos cargar los contratos de la pasarela. Reintenta para continuar.'
          : 'Estamos cargando los contratos de la pasarela. Inténtalo en un momento.',
      );
      return;
    }
    if (cardSummary) {
      onSubmit({
        delivery,
        card: cardSummary,
        acceptance: {
          acceptanceToken: legal.endUserPolicy.token,
          personalAuthToken: legal.personalDataAuth.token,
        },
        remember,
      });
    }
  }

  /** Borra los datos recordados de este dispositivo y vacía el formulario. */
  function forgetDelivery() {
    setDelivery(EMPTY_DELIVERY);
    setRemember(false);
    setUsingRemembered(false);
    setTouched({});
    onForgetDelivery();
    focusById('d-name');
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 1) void continueFromCard();
    else continueFromDelivery();
  }

  const stepHasErrors =
    step === 1
      ? submitted[1] && useNewCard && CARD_FIELDS.some(([key]) => cardErrors[key])
      : submitted[2] && (DELIVERY_FIELDS.some(([key]) => deliveryErrors[key]) || !accepted);

  return {
    step,
    direction,
    bodyRef,
    goTo,
    handleSubmit,
    busy,
    submitError,
    stepHasErrors,
    card,
    updateCard,
    brand: detectBrand(card.number),
    cardSummary,
    setCardSummary,
    discardCard,
    useNewCard,
    setUseNewCard,
    cvcFocused,
    setCvcFocused,
    cardError,
    delivery,
    setDelivery,
    updateDelivery,
    deliveryError,
    remember,
    setRemember,
    usingRemembered,
    forgetDelivery,
    acceptedPolicy,
    setAcceptedPolicy,
    acceptedData,
    setAcceptedData,
    policyError: submitted[2] && !acceptedPolicy ? 'Acepta el reglamento para continuar.' : undefined,
    dataError: submitted[2] && !acceptedData ? 'Autoriza el tratamiento de datos para continuar.' : undefined,
    touch,
  };
}

export type CheckoutForm = ReturnType<typeof useCheckoutForm>;
