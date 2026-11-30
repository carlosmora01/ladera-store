import { afterEach, describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';

describe('test environment', () => {
  it('renders with Testing Library and jest-dom matchers', () => {
    render(<p>Ladera Store</p>);

    expect(screen.getByText('Ladera Store')).toBeInTheDocument();
  });

  it('global fetch fails on purpose', async () => {
    await expect(fetch('http://localhost/')).rejects.toThrow(/inject a fetch/);
  });

  it("exposes Node's Request and AbortController", () => {
    expect(() => new Request('http://localhost/', { signal: new AbortController().signal })).not.toThrow();
  });

  it('loads react-router through the swc transform', () => {
    expect(typeof createMemoryRouter).toBe('function');
  });

  it('defines the scroll methods that jsdom lacks', () => {
    expect(() => {
      window.scrollTo(0, 0);
      document.createElement('div').scrollIntoView();
    }).not.toThrow();
  });
});

describe('localStorage between tests', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('starts with a value written by this test', () => {
    window.localStorage.setItem('ladera-store:probe', 'visible');

    expect(window.localStorage.getItem('ladera-store:probe')).toBe('visible');
  });

  it('is empty again in the next test', () => {
    expect(window.localStorage.getItem('ladera-store:probe')).toBeNull();
  });
});
