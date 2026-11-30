export const DEFAULT_PORT = 3000;
export const DEFAULT_AWS_REGION = 'us-east-1';
export const DEFAULT_TABLE_NAME = 'ladera-store-local';

// Secretos de la pasarela falsa; `loadAppConfig` no los admite en `prod`.
export const FAKE_GATEWAY_SECRETS = {
  privateKey: 'fake-gateway-private-key',
  integritySecret: 'fake-gateway-integrity-secret',
  eventsSecret: 'fake-gateway-events-secret',
} as const;
