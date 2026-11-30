import type { FinalGatewayStatus } from '../../../domain/charge-status.types.js';

export function finalStatusFor(last4: string | undefined): { status: FinalGatewayStatus; slow: boolean } {
  switch (last4) {
    case '4242':
      return { status: 'APPROVED', slow: false };
    case '1111':
      return { status: 'DECLINED', slow: false };
    case '0002':
      return { status: 'APPROVED', slow: true };
    default:
      return { status: 'ERROR', slow: false };
  }
}
