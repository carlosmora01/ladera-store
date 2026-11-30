import { parseArgs } from 'node:util';

import { DEFAULT_AWS_REGION } from '../../shared/infrastructure/config/app-config.constants.js';
import { STAGES } from './reset-demo.constants.js';
import type { ResetDemoDeps, ResetTarget } from './reset-demo.types.js';

export function parseResetTarget(args: readonly string[], env: ResetDemoDeps['env']): ResetTarget | null {
  const { values } = parseArgs({
    args: [...args],
    options: {
      stage: { type: 'string' },
      table: { type: 'string' },
      endpoint: { type: 'string' },
      region: { type: 'string' },
      purge: { type: 'boolean' },
      force: { type: 'boolean' },
    },
    strict: true,
  });
  const stage = STAGES.find((candidate) => candidate === values.stage);
  if (stage === undefined) return null;
  return {
    stage,
    tableName: values.table ?? `ladera-store-${stage}`,
    region: values.region ?? env.AWS_REGION ?? DEFAULT_AWS_REGION,
    ...(values.endpoint === undefined ? {} : { endpoint: values.endpoint }),
  };
}

export const flag = (args: readonly string[], name: string): boolean => args.includes(`--${name}`);
