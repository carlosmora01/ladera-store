import { SSMClient, type GetParametersCommandInput } from '@aws-sdk/client-ssm';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { EnvGatewaySecrets } from '../../../../../../src/modules/payments/adapters/out/secrets/env-gateway.secrets.js';
import { SsmGatewaySecrets } from '../../../../../../src/modules/payments/adapters/out/secrets/ssm-gateway.secrets.js';
import { TEST_SECRETS } from '../../../payments.fixtures.js';

const NAMES = {
  privateKeyParam: '/ladera/test/gateway/private-key',
  integritySecretParam: '/ladera/test/gateway/integrity-secret',
  eventsSecretParam: '/ladera/test/gateway/events-secret',
};

describe('EnvGatewaySecrets', () => {
  it('answers the three secrets it was given', async () => {
    const secrets = new EnvGatewaySecrets(TEST_SECRETS);

    expect([
      await secrets.privateKey(),
      await secrets.integritySecret(),
      await secrets.eventsSecret(),
    ]).toEqual(['private-key-for-tests', 'integrity-secret-for-tests', 'events-secret-for-tests']);
  });
});

describe('SsmGatewaySecrets', () => {
  let client: SSMClient;
  let calls: GetParametersCommandInput[];
  let answer: (input: GetParametersCommandInput) => object;

  beforeEach(() => {
    calls = [];
    answer = (input) => ({
      Parameters: (input.Names ?? []).map((name) => ({ Name: name, Value: `value-of-${name}` })),
      InvalidParameters: [],
    });
    // Nada sale a la red: un middleware del SDK responde por SSM.
    client = new SSMClient({
      region: 'us-east-1',
      credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
    });
    client.middlewareStack.add(
      () => (args) => {
        const input = args.input as GetParametersCommandInput;
        calls.push(input);
        return Promise.resolve({ output: { ...answer(input), $metadata: {} } as never, response: {} });
      },
      { step: 'initialize', name: 'ssm-answer', priority: 'high' },
    );
  });

  afterEach(() => {
    client.destroy();
  });

  it('reads the three parameters with one decrypted GetParameters, on first use, and keeps them', async () => {
    const secrets = new SsmGatewaySecrets(client, NAMES);
    expect(calls).toHaveLength(0);

    const [privateKey, integritySecret, eventsSecret] = await Promise.all([
      secrets.privateKey(),
      secrets.integritySecret(),
      secrets.eventsSecret(),
    ]);
    await secrets.privateKey();

    expect([privateKey, integritySecret, eventsSecret]).toEqual([
      'value-of-/ladera/test/gateway/private-key',
      'value-of-/ladera/test/gateway/integrity-secret',
      'value-of-/ladera/test/gateway/events-secret',
    ]);
    expect(calls).toEqual([{ Names: Object.values(NAMES), WithDecryption: true }]);
  });

  it('fails naming the missing parameters, never a value, and asks again next time', async () => {
    answer = () => ({
      Parameters: [{ Name: NAMES.privateKeyParam, Value: 'secret-value' }],
      InvalidParameters: [NAMES.integritySecretParam, NAMES.eventsSecretParam],
    });
    const secrets = new SsmGatewaySecrets(client, NAMES);

    const failure = secrets.integritySecret();
    await expect(failure).rejects.toThrow(
      'Missing SSM parameters: /ladera/test/gateway/integrity-secret, /ladera/test/gateway/events-secret',
    );
    await expect(failure).rejects.not.toThrow('secret-value');

    answer = (input) => ({
      Parameters: (input.Names ?? []).map((name) => ({ Name: name, Value: 'now-there' })),
      InvalidParameters: [],
    });
    expect(await secrets.integritySecret()).toBe('now-there');
    expect(calls).toHaveLength(2);
  });
});
