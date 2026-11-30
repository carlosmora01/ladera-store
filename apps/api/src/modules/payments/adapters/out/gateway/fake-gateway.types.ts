import type { FinalGatewayStatus } from '../../../domain/charge-status.types.js';
import type { CardSummary } from '../../../domain/charge.types.js';

export interface FakeCharge {
  readonly id: string;
  readonly reference: string;
  readonly createdAt: number;
  readonly slow: boolean;
  readonly status: FinalGatewayStatus;
  readonly card?: CardSummary;
}
