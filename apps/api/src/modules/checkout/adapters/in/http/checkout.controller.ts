import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';

import { TOKENS } from '../../../../../composition/tokens.js';
import { ApiErrors } from '../../../../../shared/adapters/in/http/api-errors.decorator.js';
import { openApiSchema } from '../../../../../shared/adapters/in/http/openapi.schema.js';
import { respond } from '../../../../../shared/adapters/in/http/result.response.js';
import { ZodValidationPipe } from '../../../../../shared/adapters/in/http/zod-validation.pipe.js';
import type { QuoteView } from '../../../application/views/quote.view.types.js';
import type { CheckoutQuoteUseCases } from './checkout.controller.types.js';
import { quoteRequestSchema } from './order.dto.js';
import { QUOTE_EXAMPLES } from './order.examples.constants.js';
import { quoteViewSchema } from './transaction.dto.js';

@ApiTags('checkout')
@Controller('checkout')
export class CheckoutController {
  constructor(@Inject(TOKENS.checkout) private readonly checkout: CheckoutQuoteUseCases) {}

  @Post('quotes')
  @HttpCode(200)
  @ApiOperation({ summary: 'Quote an order: lines, products, base fee, delivery and total.' })
  @ApiBody({ schema: openApiSchema(quoteRequestSchema), examples: QUOTE_EXAMPLES })
  @ApiOkResponse({ description: 'The quote.', schema: openApiSchema(quoteViewSchema, 'output') })
  @ApiErrors(
    { status: 400, description: 'VALIDATION_FAILED, MALFORMED_JSON' },
    { status: 404, description: 'PRODUCT_NOT_FOUND' },
    { status: 409, description: 'OUT_OF_STOCK, with what is available of each coffee' },
  )
  async quote(
    @Body(new ZodValidationPipe(quoteRequestSchema)) body: z.output<typeof quoteRequestSchema>,
  ): Promise<QuoteView> {
    return respond(await this.checkout.quoteOrder.execute(body));
  }
}
