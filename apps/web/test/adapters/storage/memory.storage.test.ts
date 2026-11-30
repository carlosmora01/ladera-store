import { describe, expect, it } from '@jest/globals';

import { memoryStorage } from '../../../src/adapters/storage/memory.storage';

describe('memoryStorage', () => {
  it('round-trips', () => {
    const storage = memoryStorage();

    expect(storage.get('key')).toBeNull();
    storage.set('key', 'value');
    expect(storage.get('key')).toBe('value');
    storage.set('key', 'other');
    expect(storage.dump()).toEqual({ key: 'other' });
    storage.remove('key');
    expect(storage.get('key')).toBeNull();
    expect(storage.dump()).toEqual({});
  });

  it('starts from the values it is given and dumps a copy', () => {
    const storage = memoryStorage({ a: '1' });
    const dump = storage.dump();
    dump.b = '2';

    expect(storage.get('a')).toBe('1');
    expect(storage.get('b')).toBeNull();
  });
});
