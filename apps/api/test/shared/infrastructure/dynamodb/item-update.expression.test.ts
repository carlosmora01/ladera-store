import { describe, expect, it } from '@jest/globals';

import { setAttributes } from '../../../../src/shared/infrastructure/dynamodb/item-update.expression.js';

describe('setAttributes', () => {
  it('sets every attribute of the item except its key', () => {
    const update = setAttributes({ PK: 'A#1', SK: 'A', name: 'Ana', status: null });

    expect(update).toEqual({
      expression: 'SET #a0 = :v0, #a1 = :v1',
      names: { '#a0': 'name', '#a1': 'status' },
      values: { ':v0': 'Ana', ':v1': null },
    });
  });

  it('keeps the stored value of the attributes listed in keepFirst', () => {
    const update = setAttributes({ PK: 'A#1', SK: 'A', id: 'first', name: 'Ana' }, { keepFirst: ['id'] });

    expect(update.expression).toBe('SET #a0 = if_not_exists(#a0, :v0), #a1 = :v1');
    expect(update.names).toEqual({ '#a0': 'id', '#a1': 'name' });
  });

  it('removes the attributes listed in remove', () => {
    const update = setAttributes({ PK: 'A#1', SK: 'A', name: 'Ana' }, { remove: ['GSI1PK', 'GSI1SK'] });

    expect(update.expression).toBe('SET #a0 = :v0 REMOVE #r0, #r1');
    expect(update.names).toEqual({ '#a0': 'name', '#r0': 'GSI1PK', '#r1': 'GSI1SK' });
  });
});
