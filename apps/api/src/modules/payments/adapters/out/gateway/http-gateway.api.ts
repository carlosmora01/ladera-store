import type {
  AcceptanceTerms,
  GatewayApi,
  GatewayCall,
  GatewayCreateTransaction,
  GatewayTransaction,
} from '../../../application/ports/gateway-api.port.js';
import { fromMerchantResponse } from './gateway-merchant.mapper.js';
import { rejectionReason } from './gateway-rejection.format.js';
import { fromTransactionListResponse, fromTransactionResponse } from './gateway-transaction.mapper.js';
import { DEFAULT_TIMEOUT_MS } from './http-gateway.constants.js';
import type { Answer, HttpGatewayApiOptions } from './http-gateway.types.js';
import { parseJson } from './json-body.parser.js';

/** La API real de la pasarela sobre `fetch`, con tiempo límite y respuestas validadas. */
export class HttpGatewayApi implements GatewayApi {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(private readonly options: HttpGatewayApiOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async getMerchantTerms(): Promise<GatewayCall<AcceptanceTerms>> {
    const answer = await this.send('GET', '/merchants/info', {
      'x-merchant-public-key': this.options.publicKey,
    });
    return this.toCall(answer, fromMerchantResponse);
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
    // La llave se lee fuera del try: si falla, la llamada lanza.
    const privateKey = await this.options.secrets.privateKey();
    return this.send(
      method,
      path,
      {
        authorization: `Bearer ${privateKey}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body,
    );
  }

  private async send(
    method: 'GET' | 'POST',
    path: string,
    headers: Readonly<Record<string, string>>,
    body?: GatewayCreateTransaction,
  ): Promise<Answer> {
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: { accept: 'application/json', ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      return { kind: 'answered', status: response.status, body: parseJson(await response.text()) };
    } catch {
      // Error de red o tiempo límite.
      return { kind: 'unavailable' };
    }
  }
}
