import { isCardUsable } from '../domain/checkout';
import type { KeyValueStorage } from '../ports/key-value-storage.port';
import { checkoutSlice, type CheckoutState } from './checkout.slice';
import { deliverySchema, progressSchema, type Progress } from './persistence.schemas';
import type { RootState } from './root-reducer';

export const PROGRESS_KEY = 'ladera-store:progress:v1';
export const DELIVERY_KEY = 'ladera-store:delivery:v1';
export const PROGRESS_TTL_MS = 86_400_000;

/** Guarda el progreso y, si la persona lo pidió, la entrega por separado. */
export function saveProgress(storage: KeyValueStorage, state: RootState, now: number): void {
  const { checkout, payment } = state;
  const progress: Progress = {
    savedAt: now,
    cart: { lines: state.cart.lines },
    checkout: {
      source: checkout.source,
      delivery: checkout.delivery,
      rememberDelivery: checkout.rememberDelivery,
      card: checkout.card,
      acceptance: checkout.acceptance,
      attempt: checkout.attempt && {
        ...checkout.attempt,
        request: { ...checkout.attempt.request, items: [...checkout.attempt.request.items] },
      },
    },
    payment: {
      current: payment.current,
      lastSettled: payment.lastSettled,
      lastPurchase: payment.lastPurchase,
    },
    order: { query: state.order.query },
  };
  storage.set(PROGRESS_KEY, JSON.stringify(progress));
  if (checkout.rememberDelivery && checkout.delivery) {
    storage.set(DELIVERY_KEY, JSON.stringify(checkout.delivery));
  } else {
    storage.remove(DELIVERY_KEY);
  }
}

/** Lee y valida `key`; si está corrupto o tiene otra forma, la borra. */
function readValid<T>(storage: KeyValueStorage, key: string, parse: (json: unknown) => T | null): T | null {
  const raw = storage.get(key);
  if (raw === null) return null;
  try {
    const json: unknown = JSON.parse(raw);
    const value = parse(json);
    if (value !== null) return value;
  } catch {
    // Texto que no es JSON.
  }
  storage.remove(key);
  return null;
}

function restoreCheckout(
  progress: Progress['checkout'],
  remembered: Progress['checkout']['delivery'],
  now: number,
): CheckoutState {
  const card = isCardUsable(progress.card, now) ? progress.card : null;
  const delivery = progress.delivery ?? remembered;
  const attempt =
    progress.attempt && now - progress.attempt.createdAt < PROGRESS_TTL_MS ? progress.attempt : null;
  return {
    source: progress.source,
    delivery,
    rememberDelivery: progress.delivery === null && remembered !== null ? true : progress.rememberDelivery,
    card,
    acceptance: card ? progress.acceptance : null,
    attempt,
    restored:
      progress.delivery !== null ||
      progress.card !== null ||
      progress.acceptance !== null ||
      attempt !== null,
  };
}

/** Reescribe lo guardado con solo el carrito: lo demás no se queda en el dispositivo pasadas las 24 h. */
function keepOnlyTheCart(storage: KeyValueStorage, lines: Progress['cart']['lines'], now: number): void {
  const { source } = checkoutSlice.getInitialState();
  const cartOnly: Progress = {
    savedAt: now,
    cart: { lines },
    checkout: {
      source,
      delivery: null,
      rememberDelivery: false,
      card: null,
      acceptance: null,
      attempt: null,
    },
    payment: { current: null, lastSettled: null, lastPurchase: null },
    order: { query: null },
  };
  storage.set(PROGRESS_KEY, JSON.stringify(cartOnly));
}

/** El estado con el que arranca el store: el progreso, solo el carrito pasadas 24 h, y la entrega recordada. */
export function loadProgress(storage: KeyValueStorage, now: number): Partial<RootState> | undefined {
  try {
    const progress = readValid(storage, PROGRESS_KEY, (json) => {
      const parsed = progressSchema.safeParse(json);
      return parsed.success ? parsed.data : null;
    });
    const remembered = readValid(storage, DELIVERY_KEY, (json) => {
      const parsed = deliverySchema.safeParse(json);
      return parsed.success ? parsed.data : null;
    });

    const state: Partial<RootState> = {};
    if (progress) state.cart = { lines: progress.cart.lines, notice: null };

    if (progress && now - progress.savedAt < PROGRESS_TTL_MS) {
      state.checkout = restoreCheckout(progress.checkout, remembered, now);
      state.payment = { paying: false, lastFailureRequestId: null, ...progress.payment };
      state.order = progress.order;
    } else {
      if (progress) keepOnlyTheCart(storage, progress.cart.lines, now);
      if (remembered) {
        state.checkout = { ...checkoutSlice.getInitialState(), delivery: remembered, rememberDelivery: true };
      }
    }
    return Object.keys(state).length > 0 ? state : undefined;
  } catch {
    return undefined;
  }
}
