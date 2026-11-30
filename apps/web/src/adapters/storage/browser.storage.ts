import type { KeyValueStorage } from '../../ports/key-value-storage.port';

/** `localStorage` que no lanza: en modo privado o lleno lee `null` y no guarda. */
export function browserStorage(storage?: Storage): KeyValueStorage {
  const target = (): Storage => storage ?? window.localStorage;
  return {
    get(key) {
      try {
        return target().getItem(key);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        target().setItem(key, value);
      } catch {
        // Sin espacio o sin permiso.
      }
    },
    remove(key) {
      try {
        target().removeItem(key);
      } catch {
        // Sin permiso.
      }
    },
  };
}
