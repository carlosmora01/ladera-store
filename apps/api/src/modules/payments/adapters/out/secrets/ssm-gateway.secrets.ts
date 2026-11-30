import { GetParametersCommand, type SSMClient } from '@aws-sdk/client-ssm';

import type { GatewaySecrets } from '../../../application/ports/gateway-secrets.port.js';

export interface SsmParameterNames {
  readonly privateKeyParam: string;
  readonly integritySecretParam: string;
  readonly eventsSecretParam: string;
}

interface Values {
  readonly privateKey: string;
  readonly integritySecret: string;
  readonly eventsSecret: string;
}

/** Lee los tres secretos de SSM con un solo `GetParameters` al primer uso y los guarda en memoria. */
export class SsmGatewaySecrets implements GatewaySecrets {
  private loading: Promise<Values> | undefined;

  constructor(
    private readonly client: SSMClient,
    private readonly names: SsmParameterNames,
  ) {}

  async privateKey(): Promise<string> {
    return (await this.load()).privateKey;
  }

  async integritySecret(): Promise<string> {
    return (await this.load()).integritySecret;
  }

  async eventsSecret(): Promise<string> {
    return (await this.load()).eventsSecret;
  }

  private load(): Promise<Values> {
    // Si la lectura falla, la próxima llamada vuelve a intentar.
    this.loading ??= this.fetch().catch((error: unknown) => {
      this.loading = undefined;
      throw error;
    });
    return this.loading;
  }

  private async fetch(): Promise<Values> {
    const { privateKeyParam, integritySecretParam, eventsSecretParam } = this.names;
    const names = [privateKeyParam, integritySecretParam, eventsSecretParam];
    const { Parameters = [] } = await this.client.send(
      new GetParametersCommand({ Names: names, WithDecryption: true }),
    );
    const values = new Map(Parameters.map((parameter) => [parameter.Name, parameter.Value]));
    // El error nombra los parámetros, nunca sus valores.
    const missing = names.filter((name) => !values.get(name));
    if (missing.length > 0) throw new Error(`Missing SSM parameters: ${missing.join(', ')}.`);
    const valueOf = (name: string): string => values.get(name) ?? '';
    return {
      privateKey: valueOf(privateKeyParam),
      integritySecret: valueOf(integritySecretParam),
      eventsSecret: valueOf(eventsSecretParam),
    };
  }
}
