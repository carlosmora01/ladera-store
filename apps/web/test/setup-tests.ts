import '@testing-library/jest-dom/jest-globals';

import { afterEach } from '@jest/globals';

// Ninguna prueba sale a la red: los adaptadores reciben su propio `fetch`.
globalThis.fetch = () => Promise.reject(new Error('Network access in tests: inject a fetch'));

// jsdom no implementa estos dos métodos.
window.scrollTo = () => undefined;
Element.prototype.scrollIntoView = () => undefined;

afterEach(() => {
  window.localStorage.clear();
});
