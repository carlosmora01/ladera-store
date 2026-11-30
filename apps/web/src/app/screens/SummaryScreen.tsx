import { useEffect, useRef, useState, type ReactElement } from 'react';

import { applyShortages, describeAdjustments, type CartLine } from '../../domain/cart';
import type { Product } from '../../domain/catalog';
import { api, type ApiError } from '../../store/api';
import { cartActions } from '../../store/cart.slice';
import { checkoutActions } from '../../store/checkout.slice';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { payOrder } from '../../store/pay-order.thunk';
import { selectCheckoutLines, selectInFlightAttempt, selectProducts } from '../../store/selectors';
import { SummaryBackdrop } from '../../ui/checkout/SummaryBackdrop';
import { cardFromAttempt, deliveryFromRequest, quoteOfAttempt } from '../attempt-view';
import { useStoreNavigation } from '../navigation';
import { payErrorMessage } from '../pay-error-message';

const NOT_AVAILABLE_TEXT = payErrorMessage({ kind: 'product-not-found' });

/** Lo que dice una cotización rechazada por stock o por un café que ya no existe; `null` si no es de eso. */
type StoreApiFailure = Extract<ApiError, { kind: 'api' }>;

function isStoreApiFailure(error: unknown): error is StoreApiFailure {
  return typeof error === 'object' && error !== null && 'kind' in error && error.kind === 'api';
}

function quoteProblemText(
  error: StoreApiFailure,
  lines: readonly CartLine[],
  products: readonly Product[],
): string | null {
  if (error.code === 'PRODUCT_NOT_FOUND') return NOT_AVAILABLE_TEXT;
  if (error.code !== 'OUT_OF_STOCK' || !error.shortages) return null;
  const { adjusted } = applyShortages(lines, error.shortages, products);
  return adjusted.length > 0 ? describeAdjustments(adjusted) : null;
}

export function SummaryScreen(): ReactElement | null {
  const dispatch = useAppDispatch();
  const navigation = useStoreNavigation();
  const checkout = useAppSelector((state) => state.checkout);
  const attempt = useAppSelector(selectInFlightAttempt);
  const lines = useAppSelector(selectCheckoutLines);
  const products = useAppSelector(selectProducts);
  const paying = useAppSelector((state) => state.payment.paying);
  const [payError, setPayError] = useState<string | null>(null);
  const [quoteNotice, setQuoteNotice] = useState<string | null>(null);
  const sending = useRef(false);
  api.endpoints.listProducts.useQuery();
  const quoteResult = api.endpoints.quoteOrder.useQuery(lines);

  // Una cotización rechazada por stock o por un café que ya no existe ajusta el pedido: sin callejón en Reintentar.
  const quoteError = quoteResult.error;
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (!isStoreApiFailure(quoteError) || handled.current === quoteError) return;
    handled.current = quoteError;
    const text = quoteProblemText(quoteError, lines, products);
    if (text === null) return;
    if (quoteError.code === 'OUT_OF_STOCK' && quoteError.shortages) {
      dispatch(cartActions.shortagesApplied({ shortages: quoteError.shortages, products: [...products] }));
    }
    dispatch(api.util.invalidateTags(['Product']));
    setQuoteNotice(text);
  }, [dispatch, lines, products, quoteError]);

  const { delivery, card } = checkout;
  if (!delivery || !card) return null;

  async function pay() {
    if (sending.current) return;
    sending.current = true;
    setPayError(null);
    try {
      const result = await dispatch(payOrder());
      if (result.ok) {
        navigation.openPayment(result.transaction.id);
        return;
      }
      const { error } = result;
      if (error.kind === 'card-expired') {
        dispatch(checkoutActions.cardDiscarded());
        navigation.openCheckout(checkout.source);
        return;
      }
      setPayError(payErrorMessage(error));
    } finally {
      sending.current = false;
    }
  }

  const quote =
    quoteResult.data && attempt ? quoteOfAttempt(quoteResult.data, attempt) : (quoteResult.data ?? null);

  return (
    <SummaryBackdrop
      quote={quote}
      quoteError={quoteResult.isError}
      onRetryQuote={() => {
        void quoteResult.refetch();
      }}
      products={products}
      delivery={attempt ? deliveryFromRequest(attempt.request) : delivery}
      card={attempt ? cardFromAttempt(attempt, card.holder) : card}
      paying={paying}
      error={payError ?? quoteNotice}
      onEdit={() => {
        navigation.openCheckout(checkout.source);
      }}
      onPay={() => {
        void pay();
      }}
    />
  );
}
