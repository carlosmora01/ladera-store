import '@testing-library/jest-dom/jest-globals';

import { afterEach } from '@jest/globals';

// Ninguna prueba sale a la red: los adaptadores reciben su propio `fetch`.
globalThis.fetch = () => Promise.reject(new Error('Network access in tests: inject a fetch'));

// jest-fixed-jsdom pone el FormData de Node, que no acepta un <form> de jsdom. React lo usa al enviar un
// formulario dentro de una transición (como la navegación del router).
const NodeFormData = globalThis.FormData;
globalThis.FormData = class extends NodeFormData {
  constructor(form?: HTMLFormElement) {
    super();
    for (const element of Array.from(form?.elements ?? [])) {
      if (
        'name' in element &&
        'value' in element &&
        typeof element.name === 'string' &&
        typeof element.value === 'string'
      ) {
        if (element.name !== '') this.append(element.name, element.value);
      }
    }
  }
};

// jsdom no implementa estos dos métodos.
window.scrollTo = () => undefined;
Element.prototype.scrollIntoView = () => undefined;

afterEach(() => {
  window.localStorage.clear();
});
