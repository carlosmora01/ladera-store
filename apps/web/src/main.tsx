import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './styles/global.css';

// Marcador: la tarea de composición lo reemplaza por el router, el store y los puertos.
const root = document.getElementById('root');
if (root === null) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <p>Ladera Store</p>
  </StrictMode>,
);
