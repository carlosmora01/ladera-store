import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';

import { TOKENS } from '../../../../../composition/tokens.js';
import { ApiErrors } from '../../../../../shared/adapters/in/http/api-errors.decorator.js';
import { openApiSchema } from '../../../../../shared/adapters/in/http/openapi.schema.js';
import { respond } from '../../../../../shared/adapters/in/http/result.response.js';
import type { AcceptanceTermsUseCases } from './acceptance-terms.controller.types.js';
import { acceptanceTermsSchema } from './acceptance-terms.schemas.js';

@ApiTags('checkout')
@Controller('checkout')
export class AcceptanceTermsController {
  constructor(@Inject(TOKENS.payments) private readonly payments: AcceptanceTermsUseCases) {}

  @Get('terms')
  @ApiOperation({
    summary:
      'The terms to accept before paying, with single-use tokens: every call asks the gateway for new ones.',
  })
  @ApiOkResponse({ description: 'The terms.', schema: openApiSchema(acceptanceTermsSchema, 'output') })
  @ApiErrors({ status: 503, description: 'PAYMENT_GATEWAY_UNAVAILABLE' })
  async terms(): Promise<z.output<typeof acceptanceTermsSchema>> {
    return respond(await this.payments.getAcceptanceTerms.execute());
  }
}
