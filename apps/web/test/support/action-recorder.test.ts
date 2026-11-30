import { describe, expect, it } from '@jest/globals';
import { configureStore } from '@reduxjs/toolkit';

import { CARD_DATA, findCardData, makeActionRecorder, parsedStorage } from './action-recorder';

describe('findCardData', () => {
  it('finds the number with or without separators and the cvc as an exact value', () => {
    expect(findCardData({ a: '4242 4242 4242 4242' }, CARD_DATA)).toEqual(['$.a']);
    expect(findCardData({ a: ['x', { b: 'n=4242-4242-4242-4242' }] }, CARD_DATA)).toEqual(['$.a[1].b']);
    expect(findCardData({ a: CARD_DATA.cvc }, CARD_DATA)).toEqual(['$.a']);
    expect(findCardData([Number(CARD_DATA.cvc)], CARD_DATA)).toEqual(['$[0]']);
  });

  it('finds the fields that only a card form has', () => {
    expect(findCardData({ card: { cvc: 'x' } }, CARD_DATA)).toEqual(['$.card.cvc']);
    expect(findCardData({ number: 'x' }, CARD_DATA)).toEqual(['$.number']);
  });

  it('does not take a cvc that is inside a longer value for card data', () => {
    const ids = {
      id: `0191c3a2-${CARD_DATA.cvc}b-7c3a-9d5e-3f2a1b0c9d8e`,
      startedAt: 1_731_000,
      last4: '4242',
    };
    expect(findCardData(ids, CARD_DATA)).toEqual([]);
  });
});

describe('makeActionRecorder', () => {
  it('records a copy of each action and counts by type', () => {
    const recorder = makeActionRecorder();
    const store = configureStore({
      reducer: (state: number | undefined) => state ?? 0,
      middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(recorder.middleware),
    });

    store.dispatch({ type: 'a', payload: 1 });
    store.dispatch({ type: 'a' });
    store.dispatch({ type: 'b' });

    expect(recorder.types()).toEqual(['a', 'a', 'b']);
    expect(recorder.count('a')).toBe(2);
    expect(recorder.actions[0]).toEqual({ type: 'a', payload: 1 });
  });
});

describe('parsedStorage', () => {
  it('parses what is JSON and keeps the rest as text', () => {
    expect(parsedStorage({ a: '{"b":1}', c: 'plain' })).toEqual({ a: { b: 1 }, c: 'plain' });
  });
});
