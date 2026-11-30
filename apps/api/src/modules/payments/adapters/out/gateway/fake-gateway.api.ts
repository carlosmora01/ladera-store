import type { Clock } from '../../../../../shared/application/ports/clock.port.js';
import type {
  AcceptanceTerms,
  GatewayApi,
  GatewayCall,
  GatewayCreateTransaction,
  GatewayTransaction,
} from '../../../application/ports/gateway-api.port.js';
import { FAKE_TERMS_PERMALINKS, SLOW_CARD_PENDING_MS } from './fake-gateway.constants.js';
import { finalStatusFor } from './fake-gateway.rules.js';
import type { FakeCharge } from './fake-gateway.types.js';

/** Un doble de la pasarela para desarrollo y pruebas: decide por los últimos cuatro dígitos del token. */
export class FakeGatewayApi implements GatewayApi {
  private readonly charges = new Map<string, FakeCharge>();
  private termsIssued = 0;

  constructor(private readonly clock: Clock) {}

  getMerchantTerms(): Promise<GatewayCall<AcceptanceTerms>> {
    this.termsIssued += 1;
    const n = String(this.termsIssued);
    return Promise.resolve({
      kind: 'ok',
      value: {
        endUserPolicy: { token: `fake-end-user-policy-${n}`, permalink: FAKE_TERMS_PERMALINKS.endUserPolicy },
        personalDataAuth: {
          token: `fake-personal-data-auth-${n}`,
          permalink: FAKE_TERMS_PERMALINKS.personalDataAuth,
        },
      },
    });
  }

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
