import { skipToken } from '@reduxjs/toolkit/query';
import type { ReactElement } from 'react';

import type { OrderQuery } from '../../domain/checkout';
import { api } from '../../store/api';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { orderActions } from '../../store/order.slice';
import { selectCartCount, selectHasPendingPayment } from '../../store/selectors';
import { OrderPage } from '../../ui/order/OrderPage';
import { toLookupState } from '../order-lookup-state';
import { useStoreNavigation } from '../navigation';

const POLLING_MS = 3_000;

/** «Mi pedido»: busca por referencia y correo y, mientras el pago siga `PENDING`, lo refresca cada 3 s. */
export function OrderScreen(): ReactElement {
  const dispatch = useAppDispatch();
  const navigation = useStoreNavigation();
  const query = useAppSelector((state) => state.order.query);
  const cartCount = useAppSelector(selectCartCount);
  const paymentPending = useAppSelector(selectHasPendingPayment);

  const argument = query ?? skipToken;
  const cached = api.endpoints.lookUpTransaction.useQueryState(argument);
  const lookup = api.endpoints.lookUpTransaction.useQuery(argument, {
    pollingInterval: cached.currentData?.status === 'PENDING' ? POLLING_MS : 0,
  });

  function search(next: OrderQuery) {
    const repeated = query?.reference === next.reference && query.email === next.email;
    dispatch(orderActions.queryChanged(next));
    if (repeated) void lookup.refetch();
  }

  return (
    <OrderPage
      cartCount={cartCount}
      initialQuery={query}
      result={toLookupState(query !== null, lookup)}
      onSearch={search}
      onOpenCart={navigation.openCart}
      onGoToCatalog={navigation.goToCatalog}
      onOpenOrder={() => {
        navigation.openOrder();
      }}
      paymentPending={paymentPending}
    />
  );
}
