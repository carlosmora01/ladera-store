import { useEffect, useRef, type ReactElement } from 'react';
import { Route, Routes, useLocation } from 'react-router';

import { checkoutActions } from '../store/checkout.slice';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { paymentActions, type SettledPayment } from '../store/payment.slice';
import { Toast } from '../ui/kit/Toast';
import { RequireCheckoutLines, RequireCheckoutReady, RequirePaymentIdle } from './guards';
import { resolveBackground, useStoreNavigation } from './navigation';
import { PAGE_PATHS, isOverlayPath, paymentPath } from './route-paths';
import { CartScreen } from './screens/CartScreen';
import { CatalogScreen } from './screens/CatalogScreen';
import { DetailsScreen } from './screens/DetailsScreen';
import { NotFoundScreen } from './screens/NotFoundScreen';
import { OrderScreen } from './screens/OrderScreen';
import { PaymentScreen } from './screens/PaymentScreen';
import { ProductScreen } from './screens/ProductScreen';
import { SummaryScreen } from './screens/SummaryScreen';

const SETTLED_TOAST_MS = 9_000;

function settledMessage(settled: SettledPayment): string {
  if (settled.status === 'APPROVED') {
    return `Tu pago ${settled.reference} quedó aprobado. Ya estamos preparando tu café.`;
  }
  const cartNote = settled.source.type === 'cart' ? ' Tus cafés siguen en el carrito.' : '';
  return `Tu pago ${settled.reference} no se aprobó y no se hizo ningún cobro.${cartNote}`;
}

/** Las páginas, el overlay encima (con la página inert) y el aviso de un pago resuelto fuera de su página. */
export function AppShell(): ReactElement {
  const location = useLocation();
  const dispatch = useAppDispatch();
  const navigation = useStoreNavigation();
  const source = useAppSelector((state) => state.checkout.source);
  const settled = useAppSelector((state) => state.payment.lastSettled);
  const overlay = isOverlayPath(location.pathname);
  const page = overlay ? resolveBackground(location, source) : location;

  // Cada página nueva empieza arriba; abrir o cerrar un overlay no mueve el scroll.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page.pathname]);

  // Una compra directa vale mientras su overlay esté abierto: al cerrarlo, el checkout vuelve al carrito.
  const direct = source.type === 'direct';
  const wasOverlay = useRef(overlay);
  useEffect(() => {
    if (wasOverlay.current && !overlay && direct) dispatch(checkoutActions.closed());
    wasOverlay.current = overlay;
  }, [dispatch, overlay, direct]);

  const toastPending = settled?.toastPending === true;
  const onItsOwnPage = settled !== null && location.pathname === paymentPath(settled.transactionId);
  // En su propia página el resultado ya se ve: el aviso no hace falta.
  useEffect(() => {
    if (toastPending && onItsOwnPage) dispatch(paymentActions.settledToastDismissed());
  }, [dispatch, toastPending, onItsOwnPage]);

  return (
    <>
      <div inert={overlay}>
        <Routes location={page}>
          <Route path={PAGE_PATHS.catalog} element={<CatalogScreen />} />
          <Route path={PAGE_PATHS.product} element={<ProductScreen />} />
          <Route path={PAGE_PATHS.order} element={<OrderScreen />} />
          <Route path={PAGE_PATHS.payment} element={<PaymentScreen />} />
          <Route path="*" element={<NotFoundScreen />} />
        </Routes>
      </div>

      {overlay && (
        <Routes>
          <Route path="/carrito" element={<CartScreen />} />
          <Route
            path="/pago/datos"
            element={
              <RequirePaymentIdle>
                <RequireCheckoutLines>
                  <DetailsScreen />
                </RequireCheckoutLines>
              </RequirePaymentIdle>
            }
          />
          <Route
            path="/pago/resumen"
            element={
              <RequirePaymentIdle>
                <RequireCheckoutLines>
                  <RequireCheckoutReady>
                    <SummaryScreen />
                  </RequireCheckoutReady>
                </RequireCheckoutLines>
              </RequirePaymentIdle>
            }
          />
        </Routes>
      )}

      {settled && toastPending && !onItsOwnPage && (
        <Toast
          key={settled.transactionId}
          message={settledMessage(settled)}
          actionLabel="Ver pedido"
          onAction={() => {
            dispatch(paymentActions.settledToastDismissed());
            navigation.openOrder({ reference: settled.reference, email: settled.email });
          }}
          onDone={() => {
            dispatch(paymentActions.settledToastDismissed());
          }}
          durationMs={SETTLED_TOAST_MS}
        />
      )}
    </>
  );
}
