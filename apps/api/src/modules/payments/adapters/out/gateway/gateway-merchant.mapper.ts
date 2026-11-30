import type { AcceptanceTerms } from '../../../application/ports/gateway-api.port.js';
import { parseResponse } from './gateway-response.parser.js';
import { merchantSchema } from './gateway-merchant.schemas.js';

/** El cuerpo de `GET /merchants/info`: los dos términos que la persona acepta antes de pagar. */
export function fromMerchantResponse(body: unknown): AcceptanceTerms {
  const { presigned_acceptance: policy, presigned_personal_data_auth: personalData } = parseResponse(
    merchantSchema,
    body,
  ).data;
  return {
    endUserPolicy: { token: policy.acceptance_token, permalink: policy.permalink },
    personalDataAuth: { token: personalData.acceptance_token, permalink: personalData.permalink },
  };
}
