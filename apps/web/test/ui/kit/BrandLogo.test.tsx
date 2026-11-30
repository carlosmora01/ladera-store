import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react';

import { BrandLogo } from '../../../src/ui/kit/BrandLogo';

describe('BrandLogo', () => {
  it('draws Visa with its name for assistive technology', () => {
    render(<BrandLogo brand="VISA" />);

    expect(screen.getByRole('img', { name: 'Visa' })).toHaveTextContent('VISA');
  });

  it('draws Mastercard with its name for assistive technology', () => {
    render(<BrandLogo brand="MASTERCARD" />);

    expect(screen.getByRole('img', { name: 'Mastercard' })).toBeInTheDocument();
    expect(screen.queryByText('VISA')).not.toBeInTheDocument();
  });

  it('writes Visa in blue by default and in white on the dark card', () => {
    const { rerender } = render(<BrandLogo brand="VISA" />);
    expect(screen.getByText('VISA')).toHaveAttribute('fill', '#1a1f71');

    rerender(<BrandLogo brand="VISA" tone="light" />);
    expect(screen.getByText('VISA')).toHaveAttribute('fill', '#ffffff');
  });

  it('passes the class name to the SVG', () => {
    render(<BrandLogo brand="MASTERCARD" className="logo" />);

    expect(screen.getByRole('img', { name: 'Mastercard' })).toHaveClass('logo');
  });
});
