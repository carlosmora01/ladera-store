import type { GatewaySecrets } from '../../../application/ports/gateway-secrets.port.js';

/** Los secretos tal como llegaron en la configuración (en local, del `.env`). */
export class EnvGatewaySecrets implements GatewaySecrets {
  constructor(
    private readonly values: {
      readonly privateKey: string;
      readonly integritySecret: string;
      readonly eventsSecret: string;
    },
  ) {}

  privateKey(): Promise<string> {
    return Promise.resolve(this.values.privateKey);
  }

  integritySecret(): Promise<string> {
    return Promise.resolve(this.values.integritySecret);
  }

  eventsSecret(): Promise<string> {
    return Promise.resolve(this.values.eventsSecret);
  }
}
