import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react';

import { Wordmark } from '../../../src/ui/kit/Wordmark';

describe('Wordmark', () => {
  it('is a link home labelled for assistive technology', () => {
    render(<Wordmark />);

    const link = screen.getByRole('link', { name: 'Ladera, inicio' });
    expect(link).toHaveAttribute('href', '/');
    expect(link).toHaveTextContent('Ladera');
  });
});
