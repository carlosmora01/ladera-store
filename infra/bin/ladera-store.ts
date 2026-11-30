// Entrada de la aplicación de CDK: lee la configuración del entorno y crea las pilas.
import { fileURLToPath } from 'node:url';

import { App } from 'aws-cdk-lib';

import { buildLaderaStoreApp } from '../src/app.js';
import { DeployConfigError, loadDeployConfig } from '../src/config/deploy-config.js';

try {
  const config = loadDeployConfig(process.env, { infraRoot: fileURLToPath(new URL('..', import.meta.url)) });
  const app = new App({ autoSynth: false });
  buildLaderaStoreApp(app, config);
  app.synth();
} catch (error) {
  if (!(error instanceof DeployConfigError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
