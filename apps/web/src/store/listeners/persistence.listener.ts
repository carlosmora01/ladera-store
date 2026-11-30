import type { KeyValueStorage } from '../../ports/key-value-storage.port';
import type { AppStartListening } from '../make-store';
import { saveProgress } from '../persistence';

/** Guarda después de cada acción que cambia el carrito, el checkout, el pago o «Mi pedido». */
export function registerPersistence(
  startListening: AppStartListening,
  deps: { storage: KeyValueStorage; now: () => number },
): void {
  startListening({
    predicate: (_action, state, previous) =>
      state.cart !== previous.cart ||
      state.checkout !== previous.checkout ||
      state.payment !== previous.payment ||
      state.order !== previous.order,
    effect: (_action, listenerApi) => {
      try {
        saveProgress(deps.storage, listenerApi.getState(), deps.now());
      } catch {
        // Sin almacenamiento.
      }
    },
  });
}
