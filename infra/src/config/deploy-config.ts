import { resolve } from 'node:path';

import { GATEWAY_ORIGIN_PATTERN } from '../edge/content-security-policy.js';
import { STAGES } from './names.js';
import type { Stage } from './names.js';

// Todo lo que cambia entre cuentas, o no puede estar en el repo, llega por variables de entorno.

export interface BootstrapDeployConfig {
  readonly target: 'bootstrap';
  readonly account: string;
  readonly alertEmail: string;
  /** `dueño/repo`, exacto: de aquí sale la condición `sub` del rol de despliegue. */
  readonly githubRepository: string;
  readonly deployEnvironments: readonly Stage[];
  readonly monthlyBudgetUsd: number;
}

export interface StageDeployConfig {
  readonly target: Stage;
  readonly account: string;
  readonly alertEmail: string;
  readonly gatewayBaseUrl: string;
  readonly gatewayOrigin: string;
  /** Carpeta absoluta con los paquetes `api/`, `reconcile/` y `seed/`. */
  readonly lambdaAssetsDir: string;
}

export type DeployConfig = BootstrapDeployConfig | StageDeployConfig;

interface Problem {
  readonly variable: string;
  readonly reason: string;
}

/**
 * Error de configuración de despliegue: la entrada de CDK lo captura y lo imprime sin traza.
 * Nombra las variables y nunca sus valores (pueden ser secretos).
 */
export class DeployConfigError extends Error {
  readonly variables: readonly string[];

  constructor(message: string, variables: readonly string[]) {
    super(message);
    this.name = 'DeployConfigError';
    this.variables = variables;
  }
}

// Un solo error con todos los problemas encontrados.
function errorFor(problems: readonly Problem[]): DeployConfigError {
  const lines = problems.map(({ variable, reason }) => `- ${variable}: ${reason}`);
  return new DeployConfigError(
    `Invalid deploy configuration:\n${lines.join('\n')}`,
    problems.map(({ variable }) => variable),
  );
}

type Env = Readonly<Record<string, string | undefined>>;

const DEFAULT_ENVIRONMENTS: readonly Stage[] = ['dev'];
const DEFAULT_BUDGET_USD = 5;
const DEFAULT_ASSETS_DIR = '../apps/api/dist';

const ACCOUNT_PATTERN = /^\d{12}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
const REPOSITORY_PATTERN = /^[\w.-]+\/[\w.-]+$/;
const POSITIVE_INTEGER_PATTERN = /^[1-9]\d{0,8}$/;

// Una variable vacía o en blanco cuenta como ausente.
function read(env: Env, name: string): string | undefined {
  const value = env[name]?.trim();
  return value === undefined || value === '' ? undefined : value;
}

// Cada `parse` devuelve el valor ya tipado, o `undefined` si el texto no es válido.
type Parse<T> = (value: string) => T | undefined;

function readRequired<T>(
  env: Env,
  name: string,
  rule: string,
  parse: Parse<T>,
  problems: Problem[],
): T | undefined {
  const value = read(env, name);
  const parsed = value === undefined ? undefined : parse(value);
  if (parsed === undefined)
    problems.push({ variable: name, reason: value === undefined ? 'is required' : rule });
  return parsed;
}

function readOptional<T>(
  env: Env,
  name: string,
  fallback: T,
  rule: string,
  parse: Parse<T>,
  problems: Problem[],
): T | undefined {
  const value = read(env, name);
  if (value === undefined) return fallback;
  const parsed = parse(value);
  if (parsed === undefined) problems.push({ variable: name, reason: rule });
  return parsed;
}

const matching =
  (pattern: RegExp): Parse<string> =>
  (value) =>
    pattern.test(value) ? value : undefined;

const parseStage: Parse<Stage> = (value) => STAGES.find((stage) => stage === value);

function parseEnvironments(value: string): Stage[] | undefined {
  const stages: Stage[] = [];
  for (const item of value.split(',')) {
    const stage = parseStage(item.trim());
    if (stage === undefined) return undefined;
    if (!stages.includes(stage)) stages.push(stage);
  }
  return stages;
}

function parsePositiveInteger(value: string): number | undefined {
  return POSITIVE_INTEGER_PATTERN.test(value) ? Number(value) : undefined;
}

interface Gateway {
  readonly baseUrl: string;
  readonly origin: string;
}

// Solo HTTPS, sin usuario ni clave, sin `?` ni `#`: la URL va a la función y su origen a la CSP.
function parseGateway(value: string): Gateway | undefined {
  if (value.includes('?') || value.includes('#')) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') return undefined;
    // El analizador URL acepta `;` en el host: el origen va a la CSP y debe ser `https://host[:puerto]`.
    if (!GATEWAY_ORIGIN_PATTERN.test(url.origin)) return undefined;
    return { baseUrl: value, origin: url.origin };
  } catch {
    return undefined;
  }
}

function parseTarget(value: string): DeployConfig['target'] | undefined {
  return value === 'bootstrap' ? value : parseStage(value);
}

function readCommon(env: Env, problems: Problem[]) {
  const account = readRequired(
    env,
    'AWS_ACCOUNT_ID',
    'must be 12 digits',
    matching(ACCOUNT_PATTERN),
    problems,
  );
  const alertEmail = readRequired(
    env,
    'ALERT_EMAIL',
    'must be an email address',
    matching(EMAIL_PATTERN),
    problems,
  );
  return account === undefined || alertEmail === undefined ? undefined : { account, alertEmail };
}

function readBootstrapPart(env: Env, problems: Problem[]) {
  const githubRepository = readRequired(
    env,
    'GITHUB_REPOSITORY',
    'must be <owner>/<repo>, exact, without wildcards',
    matching(REPOSITORY_PATTERN),
    problems,
  );
  const deployEnvironments = readOptional(
    env,
    'DEPLOY_ENVIRONMENTS',
    DEFAULT_ENVIRONMENTS,
    `must be a comma-separated list of: ${STAGES.join(', ')}`,
    parseEnvironments,
    problems,
  );
  const monthlyBudgetUsd = readOptional(
    env,
    'MONTHLY_BUDGET_USD',
    DEFAULT_BUDGET_USD,
    'must be a positive integer',
    parsePositiveInteger,
    problems,
  );
  if (githubRepository === undefined || deployEnvironments === undefined || monthlyBudgetUsd === undefined) {
    return undefined;
  }
  return { githubRepository, deployEnvironments, monthlyBudgetUsd };
}

function readStagePart(env: Env, infraRoot: string, problems: Problem[]) {
  const gateway = readRequired(
    env,
    'PAYMENT_GATEWAY_BASE_URL',
    'must be an https URL with a plain host, without credentials, query or fragment',
    parseGateway,
    problems,
  );
  const assetsDir = read(env, 'LAMBDA_ASSETS_DIR') ?? DEFAULT_ASSETS_DIR;
  if (gateway === undefined) return undefined;
  return {
    gatewayBaseUrl: gateway.baseUrl,
    gatewayOrigin: gateway.origin,
    lambdaAssetsDir: resolve(infraRoot, assetsDir),
  };
}

/** Valida las variables de entorno; si algo falta o sobra, falla con un solo `DeployConfigError`. */
export function loadDeployConfig(env: Env, options: { infraRoot: string }): DeployConfig {
  const problems: Problem[] = [];
  const target = readRequired(
    env,
    'DEPLOY_TARGET',
    `must be one of: bootstrap, ${STAGES.join(', ')}`,
    parseTarget,
    problems,
  );
  const common = readCommon(env, problems);

  if (target === 'bootstrap') {
    const part = readBootstrapPart(env, problems);
    if (common !== undefined && part !== undefined) return { target, ...common, ...part };
  } else if (target !== undefined) {
    const part = readStagePart(env, options.infraRoot, problems);
    if (common !== undefined && part !== undefined) return { target, ...common, ...part };
  }
  throw errorFor(problems);
}
