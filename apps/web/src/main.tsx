import './zod-config';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './styles/global.css';
import { browserStorage } from './adapters/storage/browser.storage';
import { buildPorts } from './app/build-ports';
import { createApp } from './app/create-app';
import { parseWebConfig } from './config/web-config';

const root = document.getElementById('root');
if (root === null) throw new Error('Missing #root element');

const config = parseWebConfig(import.meta.env, import.meta.env.MODE);
const storage = browserStorage();
const ports = buildPorts(config, {
  fetch: (url, init) => fetch(url, init),
  storage,
  now: Date.now,
});
const { element } = createApp({
  ports,
  storage,
  router: { kind: 'browser' },
  devTools: import.meta.env.DEV,
});

createRoot(root).render(<StrictMode>{element}</StrictMode>);
