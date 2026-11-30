import { Body, Controller, Headers, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';

import { TOKENS } from '../../../../../composition/tokens.js';
import { ApiErrors } from '../../../../../shared/adapters/in/http/api-errors.decorator.js';
import { openApiSchema } from '../../../../../shared/adapters/in/http/openapi.schema.js';
import { respond } from '../../../../../shared/adapters/in/http/result.response.js';
import { CHECKSUM_HEADER } from './gateway-webhook.constants.js';
import type { PaymentsWebhookUseCases } from './gateway-webhook.controller.types.js';
import { receivedSchema } from './gateway-webhook.schemas.js';

@ApiTags('webhooks')
@Controller('webhooks')
export class GatewayWebhookController {
  constructor(@Inject(TOKENS.payments) private readonly payments: PaymentsWebhookUseCases) {}

  @Post('payment-gateway')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Events of the payment gateway; the checksum comes in the body or in X-Event-Checksum.',
  })
  @ApiBody({ schema: { type: 'object', additionalProperties: true } })
  @ApiOkResponse({
    description: 'The event arrived, whether or not it changed anything.',
    schema: openApiSchema(receivedSchema, 'output'),
  })
  @ApiErrors(
    { status: 400, description: 'INVALID_EVENT, MALFORMED_JSON' },
    { status: 401, description: 'INVALID_SIGNATURE' },
  )
  async receive(
    @Body() body: unknown,
    @Headers() headers: Record<string, string | string[] | undefined>,
  ): Promise<z.output<typeof receivedSchema>> {
    const header = headers[CHECKSUM_HEADER];
    const headerChecksum = typeof header === 'string' ? header : undefined;
    respond(
      await this.payments.handleGatewayEvent.execute({
        body,
        ...(headerChecksum === undefined ? {} : { headerChecksum }),
      }),
    );
    return { received: true };
  }
}
