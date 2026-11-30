import { useEffect, type ReactElement } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router';

import type { CheckoutSource } from '../../domain/checkout';
import { api } from '../../store/api';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { checkoutActions } from '../../store/checkout.slice';
import { paymentActions } from '../../store/payment.slice';
import { selectCurrentPayment } from '../../store/selectors';
import { NotFound } from '../../ui/catalog/NotFound';
import { PaymentStatus } from '../../ui/payment/PaymentStatus';
import { isNotFound } from '../order-lookup-state';
import { useStoreNavigation } from '../navigation';
import { useNow } from '../ports-context';
import { productPath } from '../route-paths';
import { useSlowPayment } from '../use-slow-payment';

const OTHER_PAYMENT_POLLING_MS = 3_000;
const AUTO_RETURN_SECONDS = 20;

/** El estado de un pago: el de este navegador se lee de la caché que refresca el vigilante; uno ajeno se sondea. */
export function PaymentScreen(): ReactElement {
  const { transactionId = '' } = useParams();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const navigation = useStoreNavigation();
  const now = useNow();
  const current = useAppSelector(selectCurrentPayment);
  const lastSettled = useAppSelector((state) => state.payment.lastSettled);
  const lastPurchase = useAppSelector((state) => state.payment.lastPurchase);

  const ownPending = current?.transactionId === transactionId ? current : null;
  const ownSettled = lastSettled?.transactionId === transactionId ? lastSettled : null;
  const own = ownPending ?? ownSettled;

  const cached = api.endpoints.getTransaction.useQueryState(transactionId);
  const query = api.endpoints.getTransaction.useQuery(transactionId, {
    pollingInterval: own === null && cached.currentData?.status === 'PENDING' ? OTHER_PAYMENT_POLLING_MS : 0,
  });
  const transaction = query.currentData;
  const pending = transaction?.status === 'PENDING';

  const slow = useSlowPayment({ startedAt: ownPending?.startedAt ?? null, pending, now });
  const blocker = useBlocker(ownPending !== null && pending && !slow);
  useEffect(() => {
    if (blocker.state === 'blocked') blocker.reset();
  }, [blocker]);

  const toastPending = ownSettled?.toastPending === true;
  useEffect(() => {
    if (toastPending) dispatch(paymentActions.settledToastDismissed());
  }, [dispatch, toastPending]);

  if (!transaction) {
    if (query.isError && isNotFound(query.error)) {
      return (
        <NotFound
          title="No encontramos ese pago."
          actionLabel="Ir al catálogo"
          onAction={navigation.goToCatalog}
        />
      );
    }
    if (query.isError) {
      return (
        <NotFound
          title="No pudimos consultar el pago. Revisa la conexión e inténtalo de nuevo."
          actionLabel="Reintentar"
          onAction={() => {
            void query.refetch();
          }}
        />
      );
    }
    return (
      <div role="status" className="visually-hidden">
        Consultando tu pago…
      </div>
    );
  }

  const source: CheckoutSource = own?.source ?? { type: 'cart' };
  const directName =
    source.type === 'direct'
      ? (transaction.lines.find((line) => line.productId === source.productId)?.name ?? null)
      : null;
  const failed = ownSettled !== null && ownSettled.status !== 'APPROVED';
  const ownQuery = own ? { reference: own.reference, email: own.email } : undefined;

  function backToStore() {
    if (source.type === 'direct') navigation.openProduct(source.productId);
    else navigation.goToCatalog();
  }

  return (
    <PaymentStatus
      transaction={transaction}
      cardLabel={own?.card ?? transaction.card}
      slow={slow}
      autoReturnSeconds={lastPurchase?.transactionId === transactionId ? AUTO_RETURN_SECONDS : null}
      backLabel={directName ? `Volver a ${directName}` : undefined}
      onLeavePending={(to) => {
        if (to === 'order') navigation.openOrder(ownQuery);
        else backToStore();
      }}
      onBackToStore={backToStore}
      onRetry={
        failed
          ? () => {
              dispatch(checkoutActions.started(source));
              const background = { pathname: source.type === 'direct' ? productPath(source.productId) : '/' };
              void navigate('/pago/datos', { state: { background } });
            }
          : undefined
      }
      onOpenOrder={() => {
        navigation.openOrder(ownQuery);
      }}
    />
  );
}
