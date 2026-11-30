import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import awsLambdaFastify from '@fastify/aws-lambda';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2, Context } from 'aws-lambda';

import { AppModule } from '../../app.module.js';
import { buildContainer, type Container } from '../../composition/container.js';
import type { AppConfig } from '../../shared/infrastructure/config/app-config.schema.js';
import { loadAppConfig } from '../../shared/infrastructure/config/load-app-config.js';
import { createNestApp } from '../../shared/infrastructure/nest/create-nest-app.js';

export type ApiHandler = (
  event: APIGatewayProxyEventV2,
  context: Context,
) => Promise<APIGatewayProxyStructuredResultV2>;

export interface ApiHandlerOptions {
  /** Arma el núcleo; por omisión, a partir de las variables de entorno de la función. */
  readonly container?: () => Promise<Container>;
  readonly ssm?: (region: string) => SSMClient;
}

async function originVerifySecretOf(
  config: AppConfig,
  ssm: (region: string) => SSMClient,
): Promise<string | undefined> {
  const { secret, secretParam } = config.originVerify ?? {};
  if (secret !== undefined || secretParam === undefined) return secret;
  const client = ssm(config.aws.region);
  try {
    const { Parameter } = await client.send(
      new GetParameterCommand({ Name: secretParam, WithDecryption: true }),
    );
    if (!Parameter?.Value) throw new Error(`Missing SSM parameter: ${secretParam}.`);
    return Parameter.Value;
  } finally {
    client.destroy();
  }
}

/** La función del API: Nest sobre Fastify detrás de API Gateway, armado una vez por instancia. */
export function createApiHandler(options: ApiHandlerOptions = {}): ApiHandler {
  const container = options.container ?? (() => buildContainer(loadAppConfig(process.env)));
  const ssm = options.ssm ?? ((region: string) => new SSMClient({ region }));
  let booting: Promise<ApiHandler> | undefined;

  const boot = async (): Promise<ApiHandler> => {
    const built = await container();
    const originVerifySecret = await originVerifySecretOf(built.config, ssm);
    if (originVerifySecret === undefined && built.config.stage !== 'local')
      throw new Error(`The ${built.config.stage} API needs an origin-verify secret to boot.`);
    const app = await createNestApp({
      modules: [AppModule.register(built)],
      swagger: false,
      logger: built.logger,
      ...(originVerifySecret === undefined ? {} : { originVerifySecret }),
    });
    await app.init();
    return awsLambdaFastify<APIGatewayProxyEventV2>(app.getHttpAdapter().getInstance(), {
      decorateRequest: false,
    });
  };

  return async (event, context) => {
    // Si el arranque falla, la próxima invocación vuelve a intentarlo.
    booting ??= boot().catch((error: unknown) => {
      booting = undefined;
      throw error;
    });
    return (await booting)(event, context);
  };
}

export const handler: ApiHandler = createApiHandler();
