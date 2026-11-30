import type { CartLine } from '../../src/domain/cart';
import type { Acceptance, CardSummary } from '../../src/domain/checkout';
import type { DeliveryForm } from '../../src/domain/validation';
import { api } from '../../src/store/api';
import { cartActions } from '../../src/store/cart.slice';
import { checkoutActions } from '../../src/store/checkout.slice';
import { makeCardSummary, makeTransaction } from './transaction-fixtures';
import { TEST_NOW, type TestStore } from './test-store';

export const PINK = 'pink-bourbon-huila';
export const PINK_LINES: CartLine[] = [{ productId: PINK, quantity: 2 }];

export const DELIVERY: DeliveryForm = {
  fullName: 'Ana Gómez',
  email: 'ana@example.com',
  phone: '3112345678',
  address: 'Calle 10 # 5-20',
  addressDetail: '',
  city: 'Medellín',
  region: 'Antioquia',
};

export const ACCEPTANCE: Acceptance = {
  acceptanceToken: 'fake-end-user-policy',
  personalAuthToken: 'fake-personal-data-auth',
};

/** Un token de tarjeta que sirve 30 minutos más desde el reloj de las pruebas. */
export const usableCard = (): CardSummary => makeCardSummary({ expiresAt: TEST_NOW + 1_800_000 });

/** Lo que la persona ya hizo antes de pagar: 2 Pink Bourbon, el catálogo, la cotización, entrega, tarjeta y contratos. */
export async function prepareCheckout(
  store: TestStore,
  options: { card?: CardSummary; remember?: boolean } = {},
): Promise<void> {
  store.dispatch(cartActions.itemAdded({ productId: PINK, quantity: 2, stock: 24 }));
  store.dispatch(checkoutActions.started({ type: 'cart' }));
  await store.dispatch(api.endpoints.listProducts.initiate());
  await store.dispatch(api.endpoints.quoteOrder.initiate(PINK_LINES));
  store.dispatch(
    checkoutActions.detailsSubmitted({
      delivery: DELIVERY,
      card: options.card ?? usableCard(),
      acceptance: ACCEPTANCE,
      remember: options.remember ?? false,
    }),
  );
}

export const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Lo que responde `placeOrder` cuando el pago se crea. */
export const placed = (status: 'PENDING' | 'APPROVED' = 'PENDING') => ({
  transaction: makeTransaction({ status }),
  replayed: false,
});

/** Las claves de idempotencia de cada llamada a `placeOrder`. */
export const requestKeys = (calls: readonly (readonly unknown[])[]): unknown[] =>
  calls.map((call) => call[1]);
