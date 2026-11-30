import { CfnOutput, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import { AttributeType, BillingMode, ProjectionType, Table } from 'aws-cdk-lib/aws-dynamodb';
import type { Construct } from 'constructs';

import { GSI1, OUTPUTS, tableName, type Stage } from '../config/names.js';
import type { StageSettings } from '../config/stage-settings.js';

export interface DataStackProps extends StackProps {
  readonly stage: Stage;
  readonly settings: StageSettings;
}

/** Tabla única de la tienda. */
export class DataStack extends Stack {
  readonly table: Table;

  constructor(scope: Construct, id: string, props: DataStackProps) {
    const { stage, settings, ...stackProps } = props;
    super(scope, id, stackProps);

    this.table = new Table(this, 'Table', {
      tableName: tableName(stage),
      partitionKey: { name: 'PK', type: AttributeType.STRING },
      sortKey: { name: 'SK', type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      timeToLiveAttribute: 'expiresAt',
      removalPolicy: RemovalPolicy.RETAIN,
      deletionProtection: settings.tableDeletionProtection,
    });

    // Índice disperso: solo entran los ítems con GSI1PK.
    this.table.addGlobalSecondaryIndex({
      indexName: GSI1,
      partitionKey: { name: 'GSI1PK', type: AttributeType.STRING },
      sortKey: { name: 'GSI1SK', type: AttributeType.STRING },
      projectionType: ProjectionType.ALL,
    });

    new CfnOutput(this, OUTPUTS.tableName, { value: this.table.tableName });
  }
}
