// Sin `throwOnRequestTimeout`, el SDK solo avisa cuando una petición pasa de `requestTimeout`.
export const TIMEOUTS = {
  connectionTimeout: 1_000,
  requestTimeout: 3_000,
  throwOnRequestTimeout: true,
} as const;

// DynamoDB Local acepta cualquier credencial.
export const LOCAL_CREDENTIALS = { accessKeyId: 'local', secretAccessKey: 'local' } as const;
