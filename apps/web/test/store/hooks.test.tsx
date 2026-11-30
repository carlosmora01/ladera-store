import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';

import { cartActions } from '../../src/store/cart.slice';
import { useAppDispatch, useAppSelector } from '../../src/store/hooks';
import { selectCartCount } from '../../src/store/selectors';
import { makeTestStore } from '../support/test-store';

function AddButton() {
  const count = useAppSelector(selectCartCount);
  const dispatch = useAppDispatch();
  return (
    <button
      type="button"
      onClick={() => {
        dispatch(cartActions.itemAdded({ productId: 'pink-bourbon-huila', quantity: 1, stock: 24 }));
      }}
    >
      Bolsas: {count}
    </button>
  );
}

describe('the typed hooks', () => {
  it('read the state and dispatch to the store of the provider', async () => {
    const { store } = makeTestStore();
    render(
      <Provider store={store}>
        <AddButton />
      </Provider>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Bolsas: 0' }));

    expect(screen.getByRole('button', { name: 'Bolsas: 1' })).toBeInTheDocument();
    expect(store.getState().cart.lines).toEqual([{ productId: 'pink-bourbon-huila', quantity: 1 }]);
  });
});
