import type { App, Stack } from 'aws-cdk-lib';

import type { BootstrapDeployConfig, DeployConfig, StageDeployConfig } from './config/deploy-config.js';
import { resolveLambdaAssets } from './config/lambda-assets.js';
import { BOOTSTRAP_STACK_NAME, REGION, stackName } from './config/names.js';
import { STAGE_SETTINGS } from './config/stage-settings.js';
import { ApiStack } from './stacks/api.stack.js';
import { BootstrapStack } from './stacks/bootstrap.stack.js';
import { DataStack } from './stacks/data.stack.js';
import { WebStack } from './stacks/web.stack.js';

const PROJECT_TAG = 'ladera-store';

function buildBootstrap(app: App, config: BootstrapDeployConfig): readonly Stack[] {
  const bootstrap = new BootstrapStack(app, BOOTSTRAP_STACK_NAME, {
    description: 'Ladera Store: rol de despliegue de GitHub Actions y presupuesto',
    env: { account: config.account, region: REGION },
    tags: { project: PROJECT_TAG },
    githubRepository: config.githubRepository,
    deployEnvironments: config.deployEnvironments,
    alertEmail: config.alertEmail,
    monthlyBudgetUsd: config.monthlyBudgetUsd,
  });
  return [bootstrap];
}

function buildStage(app: App, config: StageDeployConfig): readonly Stack[] {
  const stage = config.target;
  const settings = STAGE_SETTINGS[stage];
  // Falla antes de crear nada si falta un paquete.
  const assets = resolveLambdaAssets(config.lambdaAssetsDir);
  const common = {
    env: { account: config.account, region: REGION },
    terminationProtection: settings.terminationProtection,
    tags: { project: PROJECT_TAG, stage },
  };

  const data = new DataStack(app, stackName(stage, 'data'), {
    ...common,
    description: `Ladera Store (${stage}): tabla de datos`,
    stage,
    settings,
  });
  const api = new ApiStack(app, stackName(stage, 'api'), {
    ...common,
    description: `Ladera Store (${stage}): funciones, API HTTP y alarmas`,
    stage,
    settings,
    table: data.table,
    gatewayBaseUrl: config.gatewayBaseUrl,
    alertEmail: config.alertEmail,
    assets,
    customDomain: config.customDomain,
  });
  const web = new WebStack(app, stackName(stage, 'web'), {
    ...common,
    description: `Ladera Store (${stage}): sitio, CloudFront y cabeceras de seguridad`,
    stage,
    apiDomainName: api.apiDomainName,
    gatewayOrigin: config.gatewayOrigin,
    customDomain: config.customDomain,
  });
  return [data, api, web];
}

/** Crea las pilas del objetivo configurado: `bootstrap`, o las tres de una etapa. */
export function buildLaderaStoreApp(app: App, config: DeployConfig): readonly Stack[] {
  return config.target === 'bootstrap' ? buildBootstrap(app, config) : buildStage(app, config);
}
