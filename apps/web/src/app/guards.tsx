import type { ReactElement, ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';

import { useAppSelector } from '../store/hooks';
import { selectCheckoutLines, selectCheckoutReady, selectCurrentPayment } from '../store/selectors';
import { resolveBackground } from './navigation';
import { useNow } from './ports-context';
import { paymentPath, productPath } from './route-paths';

/** Redirige conservando la página de fondo del overlay. */
function useRedirect() {
  const location = useLocation();
  const source = useAppSelector((state) => state.checkout.source);
  return (to: string): ReactElement => (
    <Navigate to={to} replace state={{ background: resolveBackground(location, source) }} />
  );
}

/** La página de un pago que acaba de resolverse y que la persona todavía no ha visto, si lo hay. */
function useUnseenResult(): string | null {
  const settled = useAppSelector((state) => state.payment.lastSettled);
  return settled?.toastPending ? paymentPath(settled.transactionId) : null;
}

/** Con un pago en curso no se vuelve a pagar: se lleva a su estado. */
export function RequirePaymentIdle({ children }: { children: ReactNode }): ReactElement {
  const redirect = useRedirect();
  const current = useAppSelector(selectCurrentPayment);
  return current ? redirect(paymentPath(current.transactionId)) : <>{children}</>;
}

/**
 * Sin nada que pagar se vuelve al carrito, o al café en una compra directa. Si el pedido quedó vacío
 * porque su pago se aprobó antes de que terminara la navegación, se va al resultado.
 */
export function RequireCheckoutLines({ children }: { children: ReactNode }): ReactElement {
  const redirect = useRedirect();
  const lines = useAppSelector(selectCheckoutLines);
  const source = useAppSelector((state) => state.checkout.source);
  const unseenResult = useUnseenResult();
  if (lines.length > 0) return <>{children}</>;
  return redirect(unseenResult ?? (source.type === 'direct' ? productPath(source.productId) : '/carrito'));
}

/**
 * Sin entrega, tarjeta vigente y aceptación no hay resumen: se vuelve a los datos. Un pago que se
 * resolvió antes de terminar la navegación limpia la tarjeta: se va a su resultado.
 */
export function RequireCheckoutReady({ children }: { children: ReactNode }): ReactElement {
  const redirect = useRedirect();
  const now = useNow();
  const ready = useAppSelector((state) => selectCheckoutReady(state, now()));
  const unseenResult = useUnseenResult();
  return ready ? <>{children}</> : redirect(unseenResult ?? '/pago/datos');
}
