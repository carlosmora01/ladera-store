import type { CardBrand } from '../domain/card';
import { applyShortages, describeAdjustments, type CartLine } from '../domain/cart';
import {
  buildPlaceOrderRequest,
  isCardUsable,
  type Acceptance,
  type CardSummary,
  type CheckoutSource,
  type PlaceOrderRequest,
  type Quote,
} from '../domain/checkout';
import { fingerprintOf } from '../domain/fingerprint';
import { newIdempotencyKey } from '../domain/ids';
import { isFinalStatus, type Transaction } from '../domain/transaction';
import type { DeliveryForm } from '../domain/validation';
import { api, toApiError, type ApiError } from './api';
import { paymentFailed, paymentRequested, paymentStarted } from './app.actions';
import { cartActions } from './cart.slice';
import { checkoutActions } from './checkout.slice';
import type { AppDispatch, AppThunk } from './make-store';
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

type PayDispatch = AppDispatch;

interface Shipment {
  key: string;
  request: PlaceOrderRequest;
  source: CheckoutSource;
  card: { brand: CardBrand; last4: string };
}

/** Lo que hace falta para armar un intento nuevo, ya comprobado. */
interface Ready {
  lines: readonly CartLine[];
  quote: Quote;
  delivery: DeliveryForm;
  card: CardSummary;
}

const fail = (error: PayError): PayResult => ({ ok: false, error });

/** Lo que hay en el estado para un intento nuevo, o qué falta. */
function check(state: RootState, now: number): Ready | PayError {
  const { delivery, card, acceptance } = state.checkout;
  const lines = selectCheckoutLines(state);
  const quote = lines.length > 0 ? api.endpoints.quoteOrder.select(lines)(state).data : undefined;
  if (card && !isCardUsable(card, now)) return { kind: 'card-expired' };
  if (!delivery || !card || !acceptance || !quote) return { kind: 'incomplete' };
  return { lines, quote, delivery, card };
}

const isPayError = (value: Ready | PayError): value is PayError => 'kind' in value;

/** Lee los contratos de la pasarela de nuevo para cada intento nuevo. */
async function readAcceptance(dispatch: PayDispatch): Promise<Acceptance | null> {
  try {
    const terms = await dispatch(
      api.endpoints.getLegalTerms.initiate(undefined, { subscribe: false, forceRefetch: true }),
    ).unwrap();
    return { acceptanceToken: terms.endUserPolicy.token, personalAuthToken: terms.personalDataAuth.token };
  } catch {
    return null;
  }
}

/** Un 5xx o un código `UNKNOWN` no es una respuesta definitiva. */
const isDefinitive = (error: Extract<ApiError, { kind: 'api' }>): boolean =>
  error.status < 500 && error.code !== 'UNKNOWN';

/** Paga el pedido leyendo todo del estado. Un intento sin respuesta se reenvía tal cual, con su clave. */
export const payOrder =
  (): AppThunk<Promise<PayResult>> =>
  async (dispatch, getState, { ports, now }) => {
    const state = getState();
    if (state.payment.paying || state.payment.current) return fail({ kind: 'incomplete' });

    const { attempt } = state.checkout;
    let shipment: Shipment;
    if (attempt?.inFlight) {
      shipment = { key: attempt.key, request: attempt.request, source: attempt.source, card: attempt.card };
      dispatch(paymentRequested());
    } else {
      const ready = check(state, now());
      if (isPayError(ready)) return fail(ready);
      // `paying` se enciende antes de esperar.
      dispatch(paymentRequested());
      const acceptance = await readAcceptance(dispatch);
      if (!acceptance) {
        dispatch(paymentFailed());
        return fail({ kind: 'connection' });
      }
      const request = buildPlaceOrderRequest({ ...ready, acceptance });
      const fingerprint = fingerprintOf(request);
      shipment = {
        key: attempt?.fingerprint === fingerprint ? attempt.key : newIdempotencyKey(),
        request,
        source: state.checkout.source,
        card: { brand: ready.card.brand, last4: ready.card.last4 },
      };
      dispatch(checkoutActions.attemptStarted({ ...shipment, fingerprint, createdAt: now() }));
    }

    const { key, request, source, card } = shipment;
    try {
      const { transaction } = await ports.storeApi.placeOrder(request, key);
      dispatch(checkoutActions.attemptAnswered());
      if (isFinalStatus(transaction.status)) {
        await dispatch(api.util.upsertQueryData('getTransaction', transaction.id, transaction));
      }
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
      if (apiError.kind !== 'api' || !isDefinitive(apiError)) {
        dispatch(paymentFailed(apiError.kind === 'api' ? apiError.requestId : null));
        return fail({ kind: apiError.kind === 'unexpected' ? 'unexpected' : 'connection' });
      }

      dispatch(paymentFailed());
      dispatch(checkoutActions.attemptAnswered());
      dispatch(checkoutActions.attemptDiscarded());
      return fail(await answerFor(apiError, request, dispatch, getState));
    }
  };

/** Aplica una respuesta de error definitiva y dice qué le pasa a la pantalla. */
async function answerFor(
  error: Extract<ApiError, { kind: 'api' }>,
  request: PlaceOrderRequest,
  dispatch: PayDispatch,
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
