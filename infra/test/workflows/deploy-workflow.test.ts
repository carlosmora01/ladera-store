import { spawnSync } from 'node:child_process';

import { describe, expect, it } from '@jest/globals';

import { expectInOrder, read, runBlock, stepRunning, steps, workflow } from './deploy-workflow.parse.js';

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

  it('takes the gateway URL, the public key and the alert email from secrets', () => {
    for (const name of ['PAYMENT_GATEWAY_BASE_URL', 'PAYMENT_GATEWAY_PUBLIC_KEY', 'ALERT_EMAIL']) {
      expect(workflow).toContain(`${name}: \${{ secrets.${name} }}`);
      expect(workflow).not.toContain(`vars.${name}`);
    }
    expect(workflow).toContain('VITE_PAYMENT_GATEWAY_BASE_URL: ${{ secrets.PAYMENT_GATEWAY_BASE_URL }}');
    expect(workflow).toContain('VITE_PAYMENT_GATEWAY_PUBLIC_KEY: ${{ secrets.PAYMENT_GATEWAY_PUBLIC_KEY }}');
  });

  it('passes the gateway public key to the deploy step, and an example key to the CI synthesis', () => {
    const deploy = stepRunning('npm run cdk -w infra');

    expect(deploy).toContain('PAYMENT_GATEWAY_PUBLIC_KEY: ${{ secrets.PAYMENT_GATEWAY_PUBLIC_KEY }}');
    expect(steps[0]).toContain('PAYMENT_GATEWAY_PUBLIC_KEY');
    expect(read('../../../.github/workflows/ci.yml')).toContain(
      'PAYMENT_GATEWAY_PUBLIC_KEY: example-public-key',
    );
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
});
