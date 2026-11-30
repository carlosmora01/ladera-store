import type { CancellationReason } from '@aws-sdk/client-dynamodb';

export function codesOf(reasons: readonly CancellationReason[]): string {
  return reasons.map((reason) => reason.Code ?? 'None').join(', ');
}
