import type { SSMClient } from '@aws-sdk/client-ssm';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2, Context } from 'aws-lambda';

import type { Container } from '../../composition/container.types.js';

export type ApiHandler = (
  event: APIGatewayProxyEventV2,
  context: Context,
) => Promise<APIGatewayProxyStructuredResultV2>;

export interface ApiHandlerOptions {
  /** Arma el núcleo; por omisión, a partir de las variables de entorno de la función. */
  readonly container?: () => Promise<Container>;
  readonly ssm?: (region: string) => SSMClient;
}
