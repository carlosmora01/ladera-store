import { describe, expect, it } from '@jest/globals';

import {
  expectInOrder,
  ifExpression,
  read,
  stepRunning,
  stripComments,
  workflow,
} from './deploy-workflow.parse.js';

describe('deploy.yml', () => {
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

  it('bundles and builds before cdk deploy, then publishes and smoke-tests', () => {
    expectInOrder(
      'npm run bundle -w apps/api',
      'npm run build -w apps/web',
      'npm run check:dist -w apps/web',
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
      'npm run check:dist -w apps/web',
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
