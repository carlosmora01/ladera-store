import { useEffect, useState, type ReactElement } from 'react';

import { describeOrder } from '../../domain/cart';
import { isCardUsable } from '../../domain/checkout';
import { api } from '../../store/api';
import { checkoutActions } from '../../store/checkout.slice';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { selectPricedCheckout } from '../../store/selectors';
import { CheckoutModal } from '../../ui/checkout/CheckoutModal';
import { useNow } from '../ports-context';
import { useStoreNavigation } from '../navigation';
import { payErrorMessage } from '../pay-error-message';
import { useTokenizeCard } from '../use-tokenize-card';

const RESTORED_NOTICE = 'Recuperamos tu pedido. Revisa los datos y sigue donde ibas.';
const EXPIRED_NOTICE = payErrorMessage({ kind: 'card-expired' });

export function DetailsScreen(): ReactElement | null {
  const dispatch = useAppDispatch();
  const navigation = useStoreNavigation();
  const now = useNow();
  const tokenize = useTokenizeCard();
  const checkout = useAppSelector((state) => state.checkout);
  const lines = useAppSelector(selectPricedCheckout);
  const { data: legal, isError: legalError, refetch } = api.endpoints.getLegalTerms.useQuery();
  api.endpoints.listProducts.useQuery();

  // La tarjeta guardada que venció se descarta al llegar aquí, y la persona sabe por qué.
  const [cardExpired] = useState(() => checkout.card !== null && !isCardUsable(checkout.card, now()));
  useEffect(() => {
    if (cardExpired) dispatch(checkoutActions.cardDiscarded());
  }, [cardExpired, dispatch]);

  // Sin el catálogo no hay nombres que mostrar en el resumen del pedido.
  if (lines.length === 0) return null;

  return (
    <CheckoutModal
      contextLine={describeOrder(lines)}
      closeLabel={
        checkout.source.type === 'direct' ? 'Cerrar y volver al café' : 'Cerrar y volver al carrito'
      }
      initialDelivery={checkout.delivery}
      savedCard={isCardUsable(checkout.card, now()) ? checkout.card : null}
      notice={cardExpired ? EXPIRED_NOTICE : checkout.restored ? RESTORED_NOTICE : null}
      initialRemember={checkout.rememberDelivery}
      initialAccepted={checkout.acceptance !== null && !cardExpired}
      onForgetDelivery={() => {
        dispatch(checkoutActions.deliveryForgotten());
      }}
      legal={legal ?? null}
      legalError={legalError && !legal}
      onRetryLegal={() => {
        void refetch();
      }}
      onClose={navigation.closeOverlay}
      onTokenize={tokenize}
      onSubmit={(details) => {
        dispatch(checkoutActions.detailsSubmitted(details));
        navigation.openSummary();
      }}
    />
  );
}
