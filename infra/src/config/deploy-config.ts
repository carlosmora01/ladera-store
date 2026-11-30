import { resolve } from 'node:path';

import { GATEWAY_ORIGIN_PATTERN } from '../edge/content-security-policy.js';
import { STAGES, WWW_SUBDOMAIN } from './names.js';
import type { Stage } from './names.js';

export interface BootstrapDeployConfig {
  readonly target: 'bootstrap';
  readonly account: string;
  readonly alertEmail: string;
  /** `dueño/repo`, exacto. */
  readonly githubRepository: string;
  /** Prefijo del `sub` del token OIDC: `repo:<dueño>/<repo>` o, con sujeto inmutable, con los ids. */
  readonly oidcSubjectPrefix: string;
  readonly deployEnvironments: readonly Stage[];
  readonly monthlyBudgetUsd: number;
}

export interface CustomDomain {
  /** Dominio raíz en minúsculas. */
  readonly domainName: string;
  /** Id de la zona pública de Route 53. */
  readonly hostedZoneId: string;
}

export interface StageDeployConfig {
  readonly target: Stage;
  readonly account: string;
  readonly alertEmail: string;
  readonly gatewayBaseUrl: string;
  readonly gatewayOrigin: string;
  /** Llave pública de la pasarela: no es un secreto. */
  readonly gatewayPublicKey: string;
  /** Carpeta absoluta con los paquetes `api/`, `reconcile/` y `seed/`. */
  readonly lambdaAssetsDir: string;
  readonly customDomain: CustomDomain | undefined;
}

export type DeployConfig = BootstrapDeployConfig | StageDeployConfig;

interface Problem {
  readonly variable: string;
  readonly reason: string;
}

/** Error de configuración de despliegue: nombra las variables, nunca sus valores. */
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
const PUBLIC_KEY_PATTERN = /^\S{1,256}$/;
const SUBJECT_PREFIX_PATTERN = /^repo:[A-Za-z0-9-]+(@\d+)?\/[A-Za-z0-9._-]+(@\d+)?$/;
const DOMAIN_PATTERN = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const HOSTED_ZONE_PATTERN = /^Z[A-Z0-9]{1,31}$/;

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

// Solo HTTPS, sin usuario, clave, `?` ni `#`.
function parseGateway(value: string): Gateway | undefined {
  if (value.includes('?') || value.includes('#')) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') return undefined;
    // El analizador URL acepta `;` en el host.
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

// Con el sujeto inmutable de GitHub el `sub` lleva los ids: `repo:<dueño>@<id>/<repo>@<id>`.
function readSubjectPrefix(
  env: Env,
  githubRepository: string | undefined,
  problems: Problem[],
): string | undefined {
  const value = read(env, 'GITHUB_OIDC_SUBJECT_PREFIX');
  if (value === undefined) return githubRepository === undefined ? undefined : `repo:${githubRepository}`;
  if (SUBJECT_PREFIX_PATTERN.test(value)) return value;
  problems.push({
    variable: 'GITHUB_OIDC_SUBJECT_PREFIX',
    reason:
      'must be repo:<owner>/<repo>, with @<id> after the owner and the repo when subjects are immutable',
  });
  return undefined;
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
  const oidcSubjectPrefix = readSubjectPrefix(env, githubRepository, problems);
  if (
    githubRepository === undefined ||
    oidcSubjectPrefix === undefined ||
    deployEnvironments === undefined ||
    monthlyBudgetUsd === undefined
  ) {
    return undefined;
  }
  return { githubRepository, oidcSubjectPrefix, deployEnvironments, monthlyBudgetUsd };
}

// `DOMAIN_NAME` y `HOSTED_ZONE_ID` van juntas o ninguna.
function readCustomDomain(env: Env, problems: Problem[]): CustomDomain | undefined {
  const domainName = read(env, 'DOMAIN_NAME');
  const hostedZoneId = read(env, 'HOSTED_ZONE_ID');
  if (domainName === undefined && hostedZoneId === undefined) return undefined;
  if (domainName === undefined || hostedZoneId === undefined) {
    problems.push(
      { variable: 'DOMAIN_NAME', reason: 'must be set together with HOSTED_ZONE_ID' },
      { variable: 'HOSTED_ZONE_ID', reason: 'must be set together with DOMAIN_NAME' },
    );
    return undefined;
  }
  const validDomain = DOMAIN_PATTERN.test(domainName) && !domainName.startsWith(`${WWW_SUBDOMAIN}.`);
  const validZone = HOSTED_ZONE_PATTERN.test(hostedZoneId);
  if (!validDomain) {
    problems.push({
      variable: 'DOMAIN_NAME',
      reason: 'must be a lowercase root domain without scheme, path, trailing dot or www. prefix',
    });
  }
  if (!validZone) {
    problems.push({ variable: 'HOSTED_ZONE_ID', reason: 'must be a hosted zone id starting with Z' });
  }
  return validDomain && validZone ? { domainName, hostedZoneId } : undefined;
}

function readStagePart(env: Env, infraRoot: string, problems: Problem[]) {
  const gateway = readRequired(
    env,
    'PAYMENT_GATEWAY_BASE_URL',
    'must be an https URL with a plain host, without credentials, query or fragment',
    parseGateway,
    problems,
  );
  const gatewayPublicKey = readRequired(
    env,
    'PAYMENT_GATEWAY_PUBLIC_KEY',
    'must be 1 to 256 characters without whitespace',
    matching(PUBLIC_KEY_PATTERN),
    problems,
  );
  const assetsDir = read(env, 'LAMBDA_ASSETS_DIR') ?? DEFAULT_ASSETS_DIR;
  const customDomain = readCustomDomain(env, problems);
  if (gateway === undefined || gatewayPublicKey === undefined) return undefined;
  return {
    gatewayBaseUrl: gateway.baseUrl,
    gatewayOrigin: gateway.origin,
    gatewayPublicKey,
    lambdaAssetsDir: resolve(infraRoot, assetsDir),
    customDomain,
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
    if (problems.length === 0 && common !== undefined && part !== undefined) {
      return { target, ...common, ...part };
    }
  }
  throw errorFor(problems);
}
