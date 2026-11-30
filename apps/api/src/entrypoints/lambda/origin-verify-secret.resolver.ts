import { GetParameterCommand, type SSMClient } from '@aws-sdk/client-ssm';

import type { AppConfig } from '../../shared/infrastructure/config/app-config.types.js';

export async function originVerifySecretOf(
  config: AppConfig,
  ssm: (region: string) => SSMClient,
): Promise<string | undefined> {
  const { secret, secretParam } = config.originVerify ?? {};
  if (secret !== undefined || secretParam === undefined) return secret;
  const client = ssm(config.aws.region);
  try {
    const { Parameter } = await client.send(
      new GetParameterCommand({ Name: secretParam, WithDecryption: true }),
    );
    if (!Parameter?.Value) throw new Error(`Missing SSM parameter: ${secretParam}.`);
    return Parameter.Value;
  } finally {
    client.destroy();
  }
}
