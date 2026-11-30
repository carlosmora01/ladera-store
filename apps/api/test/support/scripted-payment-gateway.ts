import type {
  ChargeLookup,
  ChargeOutcome,
  ChargeRequest,
  PaymentGateway,
} from '../../src/modules/checkout/application/ports/payment-gateway.port.js';

type Reply<T> = T | Promise<T>;

/** Pasarela de pruebas: responde lo que la prueba programe y recuerda cada llamada. */
export class ScriptedPaymentGateway implements PaymentGateway {
  readonly charges: ChargeRequest[] = [];
  readonly fetches: string[] = [];
  readonly lookups: string[] = [];
  private accepted = 0;

  /** Por omisión acepta el cobro y lo deja pendiente. */
  onCharge: (request: ChargeRequest) => Reply<ChargeOutcome> = () => {
    const chargeId = `ch-${String(this.accepted)}`;
    this.accepted += 1;
    return { kind: 'accepted', chargeId, status: 'PENDING' };
  };
  onFetch: (chargeId: string) => Reply<ChargeLookup> = () => ({ kind: 'unknown' });
  onFindByReference: (reference: string) => Reply<ChargeLookup> = () => ({ kind: 'unknown' });

  async charge(request: ChargeRequest): Promise<ChargeOutcome> {
    this.charges.push(request);
    return this.onCharge(request);
  }

  async fetch(chargeId: string): Promise<ChargeLookup> {
    this.fetches.push(chargeId);
    return this.onFetch(chargeId);
  }

  async findByReference(reference: string): Promise<ChargeLookup> {
    this.lookups.push(reference);
    return this.onFindByReference(reference);
  }
}
