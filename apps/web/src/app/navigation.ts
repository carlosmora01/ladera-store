import { useNavigate, useLocation, type Location } from 'react-router';

import type { CheckoutSource, OrderQuery } from '../domain/checkout';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { orderActions } from '../store/order.slice';
import { isOverlayPath, paymentPath, productPath } from './route-paths';

interface Background {
  pathname: string;
}

/** El fondo que viaja en `location.state`, si trae la forma esperada. */
function backgroundFromState(state: unknown): Background | null {
  if (typeof state !== 'object' || state === null || !('background' in state)) return null;
  const { background } = state;
  if (typeof background !== 'object' || background === null || !('pathname' in background)) return null;
  return typeof background.pathname === 'string' ? { pathname: background.pathname } : null;
}

/** La página de detrás de un overlay: la del estado, el café de una compra directa o el catálogo. */
export function resolveBackground(location: Location, source: CheckoutSource): { pathname: string } {
  const fromState = backgroundFromState(location.state);
  if (fromState) return fromState;
  return { pathname: source.type === 'direct' ? productPath(source.productId) : '/' };
}

export function useStoreNavigation() {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useAppDispatch();
  const source = useAppSelector((state) => state.checkout.source);

  /** La página que queda detrás: la actual, o el fondo si ya hay un overlay abierto. */
  const currentBackground = (): Background =>
    isOverlayPath(location.pathname) ? resolveBackground(location, source) : { pathname: location.pathname };

  const openOverlay = (path: string, options: { replace?: boolean; background?: Background } = {}) => {
    void navigate(path, {
      replace: options.replace ?? false,
      state: { background: options.background ?? currentBackground() },
    });
  };

  return {
    goToCatalog: () => {
      void navigate('/');
    },
    openProduct: (id: string) => {
      void navigate(productPath(id));
    },
    openCart: () => {
      openOverlay('/carrito');
    },
    openCheckout: (next: CheckoutSource) => {
      const background =
        next.type === 'direct' ? { pathname: productPath(next.productId) } : currentBackground();
      openOverlay('/pago/datos', { background });
    },
    openSummary: () => {
      openOverlay('/pago/resumen');
    },
    /** Cierra el overlay: los datos vuelven al carrito (o al café en una compra directa). */
    closeOverlay: () => {
      const background = currentBackground();
      if (location.pathname !== '/carrito' && source.type === 'cart') {
        openOverlay('/carrito', { replace: true, background });
        return;
      }
      void navigate(background.pathname, { replace: true });
    },
    openOrder: (query?: OrderQuery) => {
      if (query) dispatch(orderActions.queryChanged(query));
      void navigate('/pedido');
    },
    openPayment: (transactionId: string) => {
      void navigate(paymentPath(transactionId), { replace: true });
    },
  };
}
