export interface GatewaySecrets {
  privateKey(): Promise<string>;
  integritySecret(): Promise<string>;
  eventsSecret(): Promise<string>;
}
