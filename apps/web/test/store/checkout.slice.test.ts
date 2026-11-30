import { describe, expect, it } from '@jest/globals';

import { checkoutActions } from '../../src/store/checkout.slice';
import { PINK, acceptance, card, delivery, submit } from '../support/checkout-slice-flow';
import { makeTestStore } from '../support/test-store';

describe('checkout slice', () => {
  it('starts on the cart with nothing filled in', () => {
    expect(makeTestStore().store.getState().checkout).toEqual({
      source: { type: 'cart' },
      delivery: null,
      rememberDelivery: false,
      card: null,
      acceptance: null,
      restored: false,
      attempt: null,
    });
  });

  it('started sets the source and clears the restored flag', () => {
    const first = makeTestStore();
    submit(first.store);
    const { store } = makeTestStore({ storage: first.storage });
    expect(store.getState().checkout.restored).toBe(true);

    store.dispatch(checkoutActions.started({ type: 'direct', productId: PINK, quantity: 2 }));

    expect(store.getState().checkout.source).toEqual({ type: 'direct', productId: PINK, quantity: 2 });
    expect(store.getState().checkout.restored).toBe(false);
  });

  it('detailsSubmitted stores only the card summary', () => {
    const { store } = makeTestStore();
    const smuggled = { ...card, number: '4242424242424242', cvc: '731' };

    store.dispatch(
      checkoutActions.detailsSubmitted({ delivery, card: smuggled, acceptance, remember: true }),
    );

    const state = store.getState().checkout;
    expect(state.card).toEqual(card);
    expect(state.delivery).toEqual(delivery);
    expect(state.acceptance).toEqual(acceptance);
    expect(state.rememberDelivery).toBe(true);
    const text = JSON.stringify(store.getState());
    expect(text).not.toContain('4242424242424242');
    expect(text).not.toContain('731');
    expect(text).not.toContain('"cvc"');
  });

  it('deliveryForgotten clears delivery and remember', () => {
    const { store } = makeTestStore();
    submit(store, true);

    store.dispatch(checkoutActions.deliveryForgotten());

    expect(store.getState().checkout).toMatchObject({ delivery: null, rememberDelivery: false });
    expect(store.getState().checkout.card).toEqual(card);
  });

  it('cardDiscarded drops the card and the acceptance but keeps the delivery', () => {
    const { store } = makeTestStore();
    submit(store);

    store.dispatch(checkoutActions.cardDiscarded());

    expect(store.getState().checkout).toMatchObject({ card: null, acceptance: null, delivery });
  });

  it('closed goes back to the cart source and keeps what was filled in', () => {
    const { store } = makeTestStore();
    store.dispatch(checkoutActions.started({ type: 'direct', productId: PINK, quantity: 1 }));
    submit(store);

    store.dispatch(checkoutActions.closed());

    expect(store.getState().checkout).toMatchObject({
      source: { type: 'cart' },
      delivery,
      card,
      restored: false,
    });
  });
});
