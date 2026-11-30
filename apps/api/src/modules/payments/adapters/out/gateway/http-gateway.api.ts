import type {
  GatewayApi,
  GatewayCall,
  GatewayCreateTransaction,
  GatewayTransaction,
} from '../../../application/ports/gateway-api.port.js';
import type { GatewaySecrets } from '../../../application/ports/gateway-secrets.port.js';
import {
  fromTransactionListResponse,
  fromTransactionResponse,
  rejectionReason,
} from './gateway-transaction.mapper.js';

export interface HttpGatewayApiOptions {
  /** La URL base de la API de la pasarela; siempre llega por configuración. */
  readonly baseUrl: string;
  readonly secrets: Pick<GatewaySecrets, 'privateKey'>;
  readonly timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 8_000;

type Answer =
  | { readonly kind: 'answered'; readonly status: number; readonly body: unknown }
  | { readonly kind: 'unavailable' };

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** La API real de la pasarela sobre `fetch`, con tiempo límite y respuestas validadas. */
export class HttpGatewayApi implements GatewayApi {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(private readonly options: HttpGatewayApiOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async createTransaction(body: GatewayCreateTransaction): Promise<GatewayCall<GatewayTransaction>> {
    return this.toCall(await this.request('POST', '/transactions', body), fromTransactionResponse);
  }

  async getTransaction(id: string): Promise<GatewayCall<GatewayTransaction>> {
    return this.toCall(
      await this.request('GET', `/transactions/${encodeURIComponent(id)}`),
      fromTransactionResponse,
    );
  }

  async findByReference(
    reference: string,
  ): Promise<GatewayCall<GatewayTransaction | null> | { readonly kind: 'unsupported' }> {
    const answer = await this.request('GET', `/transactions?reference=${encodeURIComponent(reference)}`);
    if (answer.kind === 'answered' && (answer.status === 404 || answer.status === 405))
      return { kind: 'unsupported' };
    const call = this.toCall(answer, fromTransactionListResponse);
    if (call.kind !== 'ok') return call;
    // Una lista con otra referencia significa que la pasarela no filtró: no se sabe si la buscada existe.
    if (call.value.some((transaction) => transaction.reference !== reference)) return { kind: 'unsupported' };
    return { kind: 'ok', value: call.value[0] ?? null };
  }

  private toCall<T>(answer: Answer, read: (body: unknown) => T): GatewayCall<T> {
    if (answer.kind === 'unavailable') return answer;
    const { status, body } = answer;
    if (status >= 200 && status < 300) return { kind: 'ok', value: read(body) };
    if (status >= 400 && status < 500)
      return { kind: 'rejected', status, reason: rejectionReason(status, body) };
    return { kind: 'unavailable' };
  }

  private async request(
    method: 'GET' | 'POST',
    path: string,
    body?: GatewayCreateTransaction,
  ): Promise<Answer> {
    // Fuera del try: si no hay llave, es una falla de configuración, no una pasarela caída.
    const privateKey = await this.options.secrets.privateKey();
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${privateKey}`,
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      return { kind: 'answered', status: response.status, body: parseJson(await response.text()) };
    } catch {
      // Error de red o tiempo límite: la pasarela pudo haber recibido la petición.
      return { kind: 'unavailable' };
    }
  }
}
