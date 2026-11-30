import { Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from '@jest/globals';

import { OUTPUTS, REGION, stackName, tableName } from '../../src/config/names.js';
import { STAGE_SETTINGS } from '../../src/config/stage-settings.js';
import { DataStack } from '../../src/stacks/data.stack.js';
import { resourcesOfType } from '../support/template-queries.js';
import { newTestApp, TEST_ACCOUNT } from '../support/test-app.js';

function synthesize(stage: 'dev' | 'prod'): Template {
  const stack = new DataStack(newTestApp(), 'Data', {
    stackName: stackName(stage, 'data'),
    env: { account: TEST_ACCOUNT, region: REGION },
    stage,
    settings: STAGE_SETTINGS[stage],
  });
  return Template.fromStack(stack);
}

describe('data stack', () => {
  it('creates the single table ladera-store-dev keyed by PK and SK', () => {
    const template = synthesize('dev');

    template.hasResourceProperties('AWS::DynamoDB::Table', {
      TableName: tableName('dev'),
      KeySchema: [
        { AttributeName: 'PK', KeyType: 'HASH' },
        { AttributeName: 'SK', KeyType: 'RANGE' },
      ],
      AttributeDefinitions: [
        { AttributeName: 'PK', AttributeType: 'S' },
        { AttributeName: 'SK', AttributeType: 'S' },
        { AttributeName: 'GSI1PK', AttributeType: 'S' },
        { AttributeName: 'GSI1SK', AttributeType: 'S' },
      ],
    });
    expect(tableName('dev')).toBe('ladera-store-dev');
  });

  it('is on demand with point-in-time recovery and TTL on expiresAt', () => {
    synthesize('dev').hasResourceProperties('AWS::DynamoDB::Table', {
      BillingMode: 'PAY_PER_REQUEST',
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
      TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true },
    });
  });

  it('has the sparse GSI1 on GSI1PK and GSI1SK projecting ALL', () => {
    synthesize('dev').hasResourceProperties('AWS::DynamoDB::Table', {
      GlobalSecondaryIndexes: [
        {
          IndexName: 'GSI1',
          KeySchema: [
            { AttributeName: 'GSI1PK', KeyType: 'HASH' },
            { AttributeName: 'GSI1SK', KeyType: 'RANGE' },
          ],
          Projection: { ProjectionType: 'ALL' },
        },
      ],
    });
  });

  it('retains the table on delete and on replace', () => {
    const [table] = resourcesOfType(synthesize('dev'), 'AWS::DynamoDB::Table');

    expect(table).toMatchObject({ deletionPolicy: 'Retain', updateReplacePolicy: 'Retain' });
  });

  it('protects the table from deletion only in prod', () => {
    const [dev] = resourcesOfType(synthesize('dev'), 'AWS::DynamoDB::Table');
    const [prod] = resourcesOfType(synthesize('prod'), 'AWS::DynamoDB::Table');

    expect(dev?.properties.DeletionProtectionEnabled).not.toBe(true);
    expect(prod?.properties.DeletionProtectionEnabled).toBe(true);
    expect(prod?.properties.TableName).toBe('ladera-store-prod');
  });

  it('outputs TableName', () => {
    const template = synthesize('dev');
    const [table] = resourcesOfType(template, 'AWS::DynamoDB::Table');

    template.hasOutput(OUTPUTS.tableName, { Value: { Ref: table?.logicalId } });
  });

  it('creates exactly one table', () => {
    synthesize('prod').resourceCountIs('AWS::DynamoDB::Table', 1);
  });
});
