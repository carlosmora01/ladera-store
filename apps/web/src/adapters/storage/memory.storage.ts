import type { KeyValueStorage } from '../../ports/key-value-storage.port';

export type MemoryStorage = KeyValueStorage & { dump(): Record<string, string> };

export function memoryStorage(initial: Record<string, string> = {}): MemoryStorage {
  const values = new Map(Object.entries(initial));
  return {
    get: (key) => values.get(key) ?? null,
    set: (key, value) => {
      values.set(key, value);
    },
    remove: (key) => {
      values.delete(key);
    },
    dump: () => Object.fromEntries(values),
  };
}
