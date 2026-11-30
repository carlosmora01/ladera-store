import type { Clock } from '../../../../../shared/application/ports/clock.port.js';
import type {
  GatewayApi,
  GatewayCall,
  GatewayCreateTransaction,
  GatewayTransaction,
} from '../../../application/ports/gateway-api.port.js';
import type { CardSummary } from '../../../domain/charge.value-object.js';
import type { FinalGatewayStatus } from '../../../domain/charge-status.mapping.js';

// La tarjeta lenta queda PENDING este tiempo y después se aprueba.
const SLOW_CARD_PENDING_MS = 45_000;

interface FakeCharge {
  readonly id: string;
  readonly reference: string;
  readonly createdAt: number;
  readonly slow: boolean;
  readonly status: FinalGatewayStatus;
  readonly card?: CardSummary;
}

function finalStatusFor(last4: string | undefined): { status: FinalGatewayStatus; slow: boolean } {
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

/** Un doble de la pasarela para desarrollo y pruebas: decide por los últimos cuatro dígitos del token. */
export class FakeGatewayApi implements GatewayApi {
  private readonly charges = new Map<string, FakeCharge>();

  constructor(private readonly clock: Clock) {}

  createTransaction(body: GatewayCreateTransaction): Promise<GatewayCall<GatewayTransaction>> {
    if (this.byReference(body.reference) !== undefined)
      return Promise.resolve({ kind: 'rejected', status: 422, reason: 'The reference was already used.' });

    const last4 = /(\d{4})$/.exec(body.payment_method.token)?.[1];
    const createdAt = this.clock.now().getTime();
    const charge: FakeCharge = {
      id: `fake-${String(this.charges.size + 1)}-${String(Math.floor(createdAt / 1_000))}`,
      reference: body.reference,
      createdAt,
      ...finalStatusFor(last4),
      ...(last4 === undefined ? {} : { card: { brand: 'VISA', last4 } }),
    };
    this.charges.set(charge.id, charge);
    return Promise.resolve({ kind: 'ok', value: this.current(charge) });
  }

  getTransaction(id: string): Promise<GatewayCall<GatewayTransaction>> {
    const charge = this.charges.get(id);
    return Promise.resolve(
      charge === undefined
        ? { kind: 'rejected', status: 404, reason: 'Not found.' }
        : { kind: 'ok', value: this.current(charge) },
    );
  }

  findByReference(reference: string): Promise<GatewayCall<GatewayTransaction | null>> {
    const charge = this.byReference(reference);
    return Promise.resolve({ kind: 'ok', value: charge === undefined ? null : this.current(charge) });
  }

  private byReference(reference: string): FakeCharge | undefined {
    return [...this.charges.values()].find((charge) => charge.reference === reference);
  }

  private current({ id, reference, createdAt, slow, status, card }: FakeCharge): GatewayTransaction {
    const pending = slow && this.clock.now().getTime() - createdAt < SLOW_CARD_PENDING_MS;
    return { id, reference, status: pending ? 'PENDING' : status, ...(card === undefined ? {} : { card }) };
  }
}
