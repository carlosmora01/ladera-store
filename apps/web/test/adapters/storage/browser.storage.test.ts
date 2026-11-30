import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { browserStorage } from '../../../src/adapters/storage/browser.storage';

afterEach(() => {
  jest.restoreAllMocks();
});

describe('browserStorage', () => {
  it('round-trips through the storage it is given and through localStorage by default', () => {
    const given = browserStorage(window.sessionStorage);
    given.set('key', 'value');
    expect(window.sessionStorage.getItem('key')).toBe('value');
    expect(given.get('key')).toBe('value');
    given.remove('key');
    expect(given.get('key')).toBeNull();

    const byDefault = browserStorage();
    byDefault.set('key', 'value');
    expect(window.localStorage.getItem('key')).toBe('value');
    byDefault.remove('key');
    expect(window.localStorage.getItem('key')).toBeNull();
  });

  it('survives a throwing setItem and getItem', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Access denied', 'SecurityError');
    });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('Access denied', 'SecurityError');
    });
    const storage = browserStorage();

    expect(storage.get('key')).toBeNull();
    expect(() => {
      storage.set('key', 'value');
    }).not.toThrow();
    expect(() => {
      storage.remove('key');
    }).not.toThrow();
  });
});
