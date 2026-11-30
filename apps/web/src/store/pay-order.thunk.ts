import type { CardBrand } from '../domain/card';
import { applyShortages, describeAdjustments } from '../domain/cart';
import {
  buildPlaceOrderRequest,
  isCardUsable,
  type CheckoutSource,
  type PlaceOrderRequest,
  type Quote,
} from '../domain/checkout';
import { fingerprintOf } from '../domain/fingerprint';
import { newIdempotencyKey } from '../domain/ids';
import type { Transaction } from '../domain/transaction';
import { api, toApiError, type ApiError } from './api';
import { paymentFailed, paymentRequested, paymentStarted } from './app.actions';
import { cartActions } from './cart.slice';
import { checkoutActions } from './checkout.slice';
import type { AppThunk } from './make-store';
import { selectCheckoutLines, selectProducts } from './selectors';
import type { RootState } from './root-reducer';

export type PayError =
  | { kind: 'incomplete' }
  | { kind: 'card-expired' }
  | { kind: 'out-of-stock'; adjustments: string }
  | { kind: 'amount-mismatch'; quote: Quote }
  | { kind: 'invalid-order'; field: string | null }
  | { kind: 'product-not-found' }
  | { kind: 'key-reused' }
  | { kind: 'connection' }
  | { kind: 'unexpected' };

export type PayResult = { ok: true; transaction: Transaction } | { ok: false; error: PayError };

interface Shipment {
  key: string;
  request: PlaceOrderRequest;
  source: CheckoutSource;
  card: { brand: CardBrand; last4: string };
  /** Un intento nuevo se registra antes de enviarlo. */
  newAttempt: { fingerprint: string } | null;
}

const fail = (error: PayError): PayResult => ({ ok: false, error });

/** Arma el envío de un intento nuevo con lo que hay en el estado, o dice qué falta. */
function prepare(state: RootState, now: number): Shipment | PayError {
  const { delivery, card, acceptance, attempt } = state.checkout;
  const lines = selectCheckoutLines(state);
  const quote = lines.length > 0 ? api.endpoints.quoteOrder.select(lines)(state).data : undefined;
  if (!delivery || !card || !acceptance || !quote) return { kind: 'incomplete' };
  if (!isCardUsable(card, now)) return { kind: 'card-expired' };

  const request = buildPlaceOrderRequest({ lines, quote, delivery, card, acceptance });
  const fingerprint = fingerprintOf(request);
  return {
    key: attempt?.fingerprint === fingerprint ? attempt.key : newIdempotencyKey(),
    request,
    source: state.checkout.source,
    card: { brand: card.brand, last4: card.last4 },
    newAttempt: { fingerprint },
  };
}

const isPayError = (value: Shipment | PayError): value is PayError => 'kind' in value;

/** Un 5xx o un código desconocido no es definitivo: el API pudo haber creado la transacción. */
const isDefinitive = (error: ApiError): error is Extract<ApiError, { kind: 'api' }> =>
  error.kind === 'api' && error.status < 500 && error.code !== 'UNKNOWN';

/** Paga el pedido leyendo todo del estado. Un intento sin respuesta se reenvía tal cual, con su clave. */
export const payOrder =
  (): AppThunk<Promise<PayResult>> =>
  async (dispatch, getState, { ports, now }) => {
    const state = getState();
    if (state.payment.paying || state.payment.current) return fail({ kind: 'incomplete' });

    const { attempt } = state.checkout;
    const prepared: Shipment | PayError = attempt?.inFlight
      ? {
          key: attempt.key,
          request: attempt.request,
          source: attempt.source,
          card: attempt.card,
          newAttempt: null,
        }
      : prepare(state, now());
    if (isPayError(prepared)) return fail(prepared);

    const { key, request, source, card, newAttempt } = prepared;
    if (newAttempt) {
      dispatch(
        checkoutActions.attemptStarted({ key, fingerprint: newAttempt.fingerprint, request, source, card }),
      );
    }
    dispatch(paymentRequested());

    try {
      const { transaction } = await ports.storeApi.placeOrder(request, key);
      dispatch(checkoutActions.attemptAnswered());
      dispatch(
        paymentStarted({
          transactionId: transaction.id,
          reference: transaction.reference,
          email: request.customer.email,
          startedAt: now(),
          source,
          items: request.items.map(({ productId, quantity }) => ({ productId, quantity })),
          card,
        }),
      );
      return { ok: true, transaction };
    } catch (error) {
      const apiError = toApiError(error);
      dispatch(paymentFailed());
      if (!isDefinitive(apiError))
        return fail({ kind: apiError.kind === 'unexpected' ? 'unexpected' : 'connection' });

      dispatch(checkoutActions.attemptAnswered());
      dispatch(checkoutActions.attemptDiscarded());
      return fail(await answerFor(apiError, request, dispatch, getState));
    }
  };

/** Aplica una respuesta de error definitiva y dice qué le pasa a la pantalla. */
async function answerFor(
  error: Extract<ApiError, { kind: 'api' }>,
  request: PlaceOrderRequest,
  dispatch: Parameters<ReturnType<typeof payOrder>>[0],
  getState: () => RootState,
): Promise<PayError> {
  switch (error.code) {
    case 'OUT_OF_STOCK': {
      const shortages = error.shortages ?? [];
      const products = [...selectProducts(getState())];
      const { adjusted } = applyShortages(request.items, shortages, products);
      dispatch(cartActions.shortagesApplied({ shortages, products }));
      dispatch(api.util.invalidateTags(['Product']));
      return { kind: 'out-of-stock', adjustments: describeAdjustments(adjusted) };
    }
    case 'AMOUNT_MISMATCH': {
      if (!error.quote) return { kind: 'unexpected' };
      await dispatch(api.util.upsertQueryData('quoteOrder', request.items, error.quote));
      return { kind: 'amount-mismatch', quote: error.quote };
    }
    case 'PRODUCT_NOT_FOUND':
      dispatch(api.util.invalidateTags(['Product']));
      return { kind: 'product-not-found' };
    case 'INVALID_ORDER':
    case 'VALIDATION_FAILED':
      return { kind: 'invalid-order', field: error.field ?? null };
    case 'IDEMPOTENCY_KEY_REUSED':
      return { kind: 'key-reused' };
    default:
      return { kind: 'unexpected' };
  }
}
