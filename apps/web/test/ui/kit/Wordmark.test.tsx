import { describe, expect, it } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

import { Wordmark } from '../../../src/ui/kit/Wordmark';

describe('Wordmark', () => {
  it('is a link home labelled for assistive technology', () => {
    render(
      <MemoryRouter>
        <Wordmark />
      </MemoryRouter>,
    );

    const link = screen.getByRole('link', { name: 'Ladera, inicio' });
    expect(link).toHaveAttribute('href', '/');
    expect(link).toHaveTextContent('Ladera');
  });

  it('goes home through the router without reloading the document', () => {
    render(
      <MemoryRouter initialEntries={['/cafes/geisha']}>
        <Wordmark />
        <Routes>
          <Route path="/" element={<p>Catálogo</p>} />
          <Route path="/cafes/:productId" element={<p>Detalle</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Detalle')).toBeInTheDocument();

    const notPrevented = fireEvent.click(screen.getByRole('link', { name: 'Ladera, inicio' }));

    expect(notPrevented).toBe(false);
    expect(screen.getByText('Catálogo')).toBeInTheDocument();
    expect(screen.queryByText('Detalle')).not.toBeInTheDocument();
  });
});
