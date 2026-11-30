import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from '@jest/globals';

const read = (relative: string): string =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');

// Quita los comentarios (YAML y shell): no cuentan para el orden ni para las búsquedas.
function stripComments(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/(^|\s)#.*$/, ''))
    .join('\n');
}

const workflow = stripComments(read('../../../.github/workflows/deploy.yml').replaceAll('\r\n', '\n'));

function indexOfCommand(text: string): number {
  const found = workflow.indexOf(text);
  expect(found).toBeGreaterThanOrEqual(0);
  return found;
}

function expectInOrder(...texts: string[]): void {
  const positions = texts.map(indexOfCommand);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  expect(new Set(positions).size).toBe(positions.length);
}

// Pasos del job: cada uno empieza en un `- ` con seis espacios de sangría.
const stepsText = workflow.slice(workflow.indexOf('\n    steps:\n'));
const steps = stepsText.split(/\n(?= {6}- )/).slice(1);

function stepRunning(command: string): string {
  const found = steps.find((step) => step.includes(command));
  if (found === undefined) throw new Error(`no step runs ${command}`);
  return found;
}

// El texto de `run:` de un paso: el resto de su línea y lo que sigue con más sangría que la clave.
function runBlock(step: string): string {
  const lines = step.split('\n');
  const start = lines.findIndex((line) => /^\s*(- )?run:/.test(line));
  if (start < 0) return '';
  const keyIndent = lines[start]?.search(/\S/) ?? 0;
  const inline = (lines[start] ?? '').replace(/^\s*(- )?run:\s*[|>]?-?/, '');
  const block: string[] = [inline];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() !== '' && line.search(/\S/) <= keyIndent) break;
    block.push(line);
  }
  return block.join('\n');
}

function ifExpression(): string {
  const match = /\n {4}if: >-\n((?: {6}.*\n)+)/.exec(workflow);
  if (match?.[1] === undefined) throw new Error('the deploy job has no folded if');
  return match[1].replace(/\s+/g, ' ').trim();
}

describe('deploy.yml', () => {
  it('deploys with OIDC and never with access keys', () => {
    expect(workflow).toContain('id-token: write');
    expect(workflow).toContain('role-to-assume: ${{ secrets.AWS_DEPLOY_ROLE_ARN }}');
    expect(workflow).not.toMatch(/aws-access-key-id/i);
    expect(workflow).not.toMatch(/AWS_ACCESS_KEY_ID/);
    expect(workflow).not.toMatch(/AWS_SECRET_ACCESS_KEY/);
    expect(workflow).not.toMatch(/secrets\.AWS_(ACCESS|SECRET|SESSION)/);
  });

  it('deploy workflow reads the account and role from secrets and passes the domain variables', () => {
    for (const name of ['AWS_ACCOUNT_ID', 'AWS_DEPLOY_ROLE_ARN']) {
      expect(workflow).toContain(`${name}: \${{ secrets.${name} }}`);
      expect(workflow).not.toContain(`vars.${name}`);
    }
    const deploy = stepRunning('npm run cdk -w infra');
    expect(deploy).toContain('AWS_ACCOUNT_ID: ${{ secrets.AWS_ACCOUNT_ID }}');
    expect(deploy).toContain('DOMAIN_NAME: ${{ vars.DOMAIN_NAME }}');
    expect(deploy).toContain('HOSTED_ZONE_ID: ${{ vars.HOSTED_ZONE_ID }}');
    for (const name of ['DOMAIN_NAME', 'HOSTED_ZONE_ID']) {
      expect(workflow).not.toContain(`secrets.${name}`);
    }

    const smoke = stepRunning('npm run smoke -w infra');
    expect(smoke).toContain('PUBLIC_API_URL: ${{ steps.stack.outputs.public_api_url }}');
    expect(smoke).toContain('DOMAIN_NAME: ${{ vars.DOMAIN_NAME }}');
    expect(smoke).toContain('args+=(--public-api "$PUBLIC_API_URL")');
    expect(smoke).toContain('args+=(--domain "$DOMAIN_NAME")');
    expect(stepRunning('jq -er')).toContain('.PublicApiUrl // empty');
  });

  it('reads the domain variables in the first step, before anything else', () => {
    const [first] = steps;
    const check = first ?? '';

    expect(check).toContain('DOMAIN_NAME: ${{ vars.DOMAIN_NAME }}');
    expect(check).toContain('HOSTED_ZONE_ID: ${{ vars.HOSTED_ZONE_ID }}');
    expect(check).toContain('::notice::');
    expect(check).toContain('::error::');
  });

  describe('the domain variables check', () => {
    const hasBash = spawnSync('bash', ['-c', 'true']).status === 0;
    const itWithBash = hasBash ? it : it.skip;
    const [first] = steps;
    const script = runBlock(first ?? '');
    const required = {
      AWS_ACCOUNT_ID: 'a',
      AWS_DEPLOY_ROLE_ARN: 'a',
      PAYMENT_GATEWAY_BASE_URL: 'a',
      PAYMENT_GATEWAY_PUBLIC_KEY: 'a',
      ALERT_EMAIL: 'a',
    };

    // Ejecuta el paso tal cual, con solo estas variables.
    function runCheck(domain: string, zone: string): { code: number | null; output: string } {
      const run = spawnSync('bash', ['-c', script], {
        env: { PATH: process.env.PATH ?? '', ...required, DOMAIN_NAME: domain, HOSTED_ZONE_ID: zone },
        encoding: 'utf8',
      });
      return { code: run.status, output: run.stdout };
    }

    itWithBash('passes silently with both variables set', () => {
      const run = runCheck('example.com', 'Z0000000000EXAMPLE');

      expect(run.code).toBe(0);
      expect(run.output).not.toContain('::');
    });

    itWithBash('only warns when both are empty', () => {
      const run = runCheck('', '');

      expect(run.code).toBe(0);
      expect(run.output).toContain('::notice::');
      expect(run.output).not.toContain('::error::');
    });

    itWithBash('fails when exactly one is set', () => {
      for (const [domain, zone] of [
        ['example.com', ''],
        ['', 'Z0000000000EXAMPLE'],
      ] as const) {
        const run = runCheck(domain, zone);

        expect(run.code).toBe(1);
        expect(run.output).toContain('::error::');
        expect(run.output).toContain('DOMAIN_NAME');
        expect(run.output).toContain('HOSTED_ZONE_ID');
        expect(run.output).not.toContain('::notice::');
      }
    });

    itWithBash('still reports a missing secret next to the domain check', () => {
      const run = spawnSync('bash', ['-c', script], {
        env: {
          PATH: process.env.PATH ?? '',
          ...required,
          ALERT_EMAIL: '',
          DOMAIN_NAME: '',
          HOSTED_ZONE_ID: '',
        },
        encoding: 'utf8',
      });

      expect(run.status).toBe(1);
      expect(run.stdout).toContain('Missing variable or secret: ALERT_EMAIL');
    });
  });

  it('never runs on pull_request_target', () => {
    expect(workflow).not.toContain('pull_request_target');
  });

  it('grants id-token: write only to the deploy job, not to the whole workflow', () => {
    const jobsStart = workflow.indexOf('\njobs:\n');
    const topLevel = workflow.slice(0, jobsStart);

    expect(topLevel).toContain('contents: read');
    expect(topLevel).not.toContain('id-token');
    expect(workflow.match(/id-token:/g)).toHaveLength(1);
    expect(workflow.slice(jobsStart)).toMatch(
      /\n {4}permissions:\n {6}contents: read\n {6}id-token: write\n/,
    );
  });

  it('installs with npm ci --ignore-scripts so no install script runs in the OIDC job', () => {
    expect(workflow.match(/\bnpm ci\b/g)).toHaveLength(1);
    expect(workflow).toContain('- run: npm ci --ignore-scripts');
    expect(workflow).not.toMatch(/\bnpm (install|i|add)\b/);
  });

  it('fails early when apps/api/openapi.json is missing, before any AWS change', () => {
    expect(stepRunning('apps/api/openapi.json ]')).toContain('Missing apps/api/openapi.json');
    expectInOrder(
      'npm run build -w apps/web',
      'if [ ! -f apps/api/openapi.json ]',
      'uses: aws-actions/configure-aws-credentials@v6',
      'npm run cdk -w infra',
    );
  });

  it('runs after a green CI on main only with AUTO_DEPLOY, or by hand', () => {
    expect(workflow).toMatch(
      /workflow_run:\n {4}workflows: \[CI\]\n {4}types: \[completed\]\n {4}branches: \[main\]/,
    );
    expect(workflow).toContain('workflow_dispatch:');
    expect(ifExpression()).toBe(
      "github.event_name == 'workflow_dispatch' || " +
        "(github.event.workflow_run.conclusion == 'success' && " +
        "github.event.workflow_run.event == 'push' && " +
        "vars.AUTO_DEPLOY == 'true')",
    );
  });

  it('uses the stage environment and one deploy at a time', () => {
    expect(workflow).toContain("environment: ${{ inputs.stage || 'dev' }}");
    expect(workflow).toContain("DEPLOY_TARGET: ${{ inputs.stage || 'dev' }}");
    expect(workflow).toContain("group: deploy-${{ inputs.stage || 'dev' }}");
    expect(workflow).toContain('cancel-in-progress: false');
    expect(workflow).toContain('timeout-minutes: 45');
    expect(workflow).toMatch(/options: \[dev, prod\]\n {8}default: dev/);
  });

  it('checks out the commit that CI approved', () => {
    expect(workflow).toContain('uses: actions/checkout@v7');
    expect(workflow).toContain('ref: ${{ github.event.workflow_run.head_sha || github.sha }}');
    expect(workflow).toContain('uses: actions/setup-node@v7');
    expect(workflow).toContain('uses: aws-actions/configure-aws-credentials@v6');
  });

  it('takes the gateway URL, the public key and the alert email from secrets', () => {
    for (const name of ['PAYMENT_GATEWAY_BASE_URL', 'PAYMENT_GATEWAY_PUBLIC_KEY', 'ALERT_EMAIL']) {
      expect(workflow).toContain(`${name}: \${{ secrets.${name} }}`);
      expect(workflow).not.toContain(`vars.${name}`);
    }
    expect(workflow).toContain('VITE_PAYMENT_GATEWAY_BASE_URL: ${{ secrets.PAYMENT_GATEWAY_BASE_URL }}');
    expect(workflow).toContain('VITE_PAYMENT_GATEWAY_PUBLIC_KEY: ${{ secrets.PAYMENT_GATEWAY_PUBLIC_KEY }}');
  });

  it('keeps the secrets out of the job env so npm ci never sees them', () => {
    const jobEnv = workflow.slice(workflow.indexOf('\n    env:\n'), workflow.indexOf('\n    steps:\n'));

    expect(jobEnv).toContain('DEPLOY_TARGET:');
    expect(jobEnv).not.toContain('secrets.');
    expect(stepRunning('npm ci')).not.toContain('secrets.');
    expect(stepRunning('npm run cdk -w infra')).toContain('PAYMENT_GATEWAY_BASE_URL: ${{ secrets.');
    expect(stepRunning('npm run cdk -w infra')).toContain('ALERT_EMAIL: ${{ secrets.');
    expect(stepRunning('npm run build -w apps/web')).toContain('VITE_PAYMENT_GATEWAY_BASE_URL: ${{ secrets.');
  });

  it('hands step values to the scripts through env, never interpolated in run', () => {
    for (const step of steps) {
      expect(runBlock(step)).not.toContain('${{');
    }
    expect(stepRunning('npm run smoke -w infra')).toContain('SITE_URL: ${{ steps.stack.outputs.site_url }}');
    expect(stepRunning('aws s3 sync')).toContain('BUCKET: ${{ steps.stack.outputs.bucket }}');
  });

  it('never echoes the gateway values or the alert email', () => {
    expect(workflow).not.toMatch(/echo[^\n]*\$\{?(PAYMENT_GATEWAY|VITE_|ALERT_EMAIL)/);
    expect(stepRunning('GITHUB_STEP_SUMMARY')).not.toMatch(/PAYMENT_GATEWAY|VITE_|ALERT_EMAIL/);
  });

  it('checks every variable and secret before doing anything else', () => {
    const [first] = steps;
    const check = first ?? '';

    expect(check).toContain('for name in AWS_ACCOUNT_ID AWS_DEPLOY_ROLE_ARN PAYMENT_GATEWAY_BASE_URL');
    expect(check).toContain('${!name}');
    expect(check).toContain('Missing variable or secret: $name');
    expectInOrder('Missing variable or secret', 'uses: actions/checkout@v7');
  });

  it('bundles and builds before cdk deploy, then publishes and smoke-tests', () => {
    expectInOrder(
      'npm run bundle -w apps/api',
      'npm run build -w apps/web',
      'npm run cdk -w infra -- deploy --all --require-approval never --outputs-file cdk-outputs.json',
      'jq -er',
      'aws s3 sync apps/web/dist/assets',
      'args=(--site "$SITE_URL" --api "$API_ENDPOINT")',
      'npm run smoke -w infra -- "${args[@]}"',
      'GITHUB_STEP_SUMMARY',
    );
    expect(workflow).toContain('ladera-store-${DEPLOY_TARGET}-web');
    expect(workflow).toContain('ladera-store-${DEPLOY_TARGET}-api');
    for (const key of ['SiteBucketName', 'DistributionId', 'SiteUrl', 'ApiEndpoint']) {
      expect(workflow).toContain(`.${key}`);
    }
  });

  it('configures AWS credentials only after npm ci and the builds', () => {
    expectInOrder(
      'npm ci',
      'npm run bundle -w apps/api',
      'npm run build -w apps/web',
      'uses: aws-actions/configure-aws-credentials@v6',
      'npm run cdk -w infra',
    );
  });

  it('uploads hashed assets before index.html and invalidates /*', () => {
    expectInOrder(
      'aws s3 sync apps/web/dist/assets "s3://$BUCKET/assets" --cache-control \'public,max-age=31536000,immutable\'',
      "aws s3 sync apps/web/dist \"s3://$BUCKET\" --exclude 'assets/*' --cache-control 'no-cache'",
      "aws s3 cp apps/api/openapi.json \"s3://$BUCKET/openapi.json\" --cache-control 'no-cache' --content-type 'application/json'",
      'aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" --paths \'/*\'',
    );
    expect(workflow).not.toContain('--delete');
  });

  it('ignores comment lines when looking at the order', () => {
    expect(stripComments('npm ci # note\n# aws s3 sync\necho "### title"')).toBe(
      'npm ci\n\necho "### title"',
    );
  });

  it('keeps cdk-outputs.json out of git', () => {
    const ignored = read('../../../.gitignore').split(/\r?\n/);

    expect(ignored).toContain('cdk-outputs.json');
  });
});
