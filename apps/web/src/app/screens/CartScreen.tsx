import type { ReactElement } from 'react';

import { api } from '../../store/api';
import { cartActions } from '../../store/cart.slice';
import { checkoutActions } from '../../store/checkout.slice';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { selectCartLines, selectCurrentPayment, selectPricedCart } from '../../store/selectors';
import { CartPanel } from '../../ui/checkout/CartPanel';
import { useStoreNavigation } from '../navigation';

export function CartScreen(): ReactElement | null {
  const dispatch = useAppDispatch();
  const navigation = useStoreNavigation();
  const { data: products, isError } = api.endpoints.listProducts.useQuery();
  const rawLines = useAppSelector(selectCartLines);
  const lines = useAppSelector(selectPricedCart);
  const cartNotice = useAppSelector((state) => state.cart.notice);
  const current = useAppSelector(selectCurrentPayment);

  // Sin el catálogo no se pueden poner precios: se espera para no mostrar un carrito vacío de más.
  if (!products && !isError && rawLines.length > 0) return null;

  return (
    <CartPanel
      lines={lines}
      notice={isError && !products ? 'No pudimos cargar los cafés. Revisa la conexión.' : cartNotice}
      onQuantityChange={(productId, quantity) => {
        const line = lines.find((candidate) => candidate.productId === productId);
        if (line) {
          dispatch(cartActions.quantityChanged({ productId, quantity, stock: line.product.stock }));
        }
      }}
      onRemove={(productId) => {
        dispatch(cartActions.itemRemoved(productId));
      }}
      onDismissNotice={() => {
        dispatch(cartActions.noticeDismissed());
      }}
      onClose={navigation.closeOverlay}
      onCheckout={() => {
        dispatch(checkoutActions.started({ type: 'cart' }));
        navigation.openCheckout({ type: 'cart' });
      }}
      pendingReference={current?.reference ?? null}
      onViewPending={() => {
        if (current) navigation.openPayment(current.transactionId);
      }}
    />
  );
}
