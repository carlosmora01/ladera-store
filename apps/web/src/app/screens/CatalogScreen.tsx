import type { ReactElement } from 'react';

import { api } from '../../store/api';
import { cartActions } from '../../store/cart.slice';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { paymentActions } from '../../store/payment.slice';
import { selectCartLines, selectHasPendingPayment } from '../../store/selectors';
import { CatalogPage } from '../../ui/catalog/CatalogPage';
import { useStoreNavigation } from '../navigation';

export function CatalogScreen(): ReactElement {
  const dispatch = useAppDispatch();
  const navigation = useStoreNavigation();
  const { data: products, isError, refetch } = api.endpoints.listProducts.useQuery();
  const cartLines = useAppSelector(selectCartLines);
  const lastPurchase = useAppSelector((state) => state.payment.lastPurchase);
  const paymentPending = useAppSelector(selectHasPendingPayment);

  return (
    <CatalogPage
      products={products ?? null}
      cartLines={cartLines}
      lastPurchase={lastPurchase}
      onViewPurchase={
        lastPurchase
          ? () => {
              navigation.openOrder({ reference: lastPurchase.reference, email: lastPurchase.email });
            }
          : undefined
      }
      onOpenProduct={navigation.openProduct}
      onOpenCart={navigation.openCart}
      onOpenOrder={() => {
        navigation.openOrder();
      }}
      onQuickAdd={(productId) => {
        const product = products?.find((candidate) => candidate.id === productId);
        if (product) dispatch(cartActions.itemAdded({ productId, quantity: 1, stock: product.stock }));
      }}
      onDismissNotice={() => {
        dispatch(paymentActions.lastPurchaseDismissed());
      }}
      loadError={isError}
      onRetry={() => {
        void refetch();
      }}
      paymentPending={paymentPending}
    />
  );
}
