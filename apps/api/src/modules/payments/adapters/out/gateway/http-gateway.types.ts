import type { GatewaySecrets } from '../../../application/ports/gateway-secrets.port.js';

export interface HttpGatewayApiOptions {
  /** La URL base de la API de la pasarela; siempre llega por configuración. */
  readonly baseUrl: string;
  /** La llave pública de la pasarela: va en la cabecera de la consulta de términos. */
  readonly publicKey: string;
  readonly secrets: Pick<GatewaySecrets, 'privateKey'>;
  readonly timeoutMs?: number;
}

export type Answer =
  | { readonly kind: 'answered'; readonly status: number; readonly body: unknown }
  | { readonly kind: 'unavailable' };
