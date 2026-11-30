import type { ReactElement } from 'react';
import { useParams } from 'react-router';

import { cartCount, quantityInCart } from '../../domain/cart';
import { api } from '../../store/api';
import { cartActions } from '../../store/cart.slice';
import { checkoutActions } from '../../store/checkout.slice';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { paymentActions } from '../../store/payment.slice';
import { selectCartLines, selectHasPendingPayment } from '../../store/selectors';
import { NotFound } from '../../ui/catalog/NotFound';
import { ProductPage } from '../../ui/catalog/ProductPage';
import { useStoreNavigation } from '../navigation';

export function ProductScreen(): ReactElement {
  const { productId = '' } = useParams();
  const dispatch = useAppDispatch();
  const navigation = useStoreNavigation();
  const { data: products, isError, refetch } = api.endpoints.listProducts.useQuery();
  const cartLines = useAppSelector(selectCartLines);
  const lastPurchase = useAppSelector((state) => state.payment.lastPurchase);
  const paymentPending = useAppSelector(selectHasPendingPayment);

  if (!products) {
    return isError ? (
      <NotFound
        title="No pudimos cargar los cafés."
        actionLabel="Reintentar"
        onAction={() => {
          void refetch();
        }}
      />
    ) : (
      <p className="visually-hidden" role="status">
        Cargando el café
      </p>
    );
  }

  const product = products.find((candidate) => candidate.id === productId);
  if (!product) {
    return (
      <NotFound title="Ese café no existe" actionLabel="Ver los cafés" onAction={navigation.goToCatalog} />
    );
  }

  return (
    <ProductPage
      key={product.id}
      product={product}
      inCart={quantityInCart(cartLines, product.id)}
      cartCount={cartCount(cartLines)}
      otherProducts={products.filter((other) => other.id !== product.id)}
      lastPurchase={lastPurchase}
      onViewPurchase={
        lastPurchase
          ? () => {
              navigation.openOrder({ reference: lastPurchase.reference, email: lastPurchase.email });
            }
          : undefined
      }
      onBack={navigation.goToCatalog}
      onAdd={(quantity) => {
        dispatch(cartActions.itemAdded({ productId: product.id, quantity, stock: product.stock }));
      }}
      onBuyNow={(quantity) => {
        const source = { type: 'direct', productId: product.id, quantity } as const;
        dispatch(checkoutActions.started(source));
        navigation.openCheckout(source);
      }}
      onOpenCart={navigation.openCart}
      onOpenProduct={navigation.openProduct}
      onOpenOrder={() => {
        navigation.openOrder();
      }}
      onDismissNotice={() => {
        dispatch(paymentActions.lastPurchaseDismissed());
      }}
      paymentPending={paymentPending}
    />
  );
}
