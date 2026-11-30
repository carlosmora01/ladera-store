import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import {
  ApiBody,
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import type { z } from 'zod';

import { TOKENS } from '../../../../../composition/tokens.js';
import { ApiErrors } from '../../../../../shared/adapters/in/http/api-errors.decorator.js';
import { openApiSchema } from '../../../../../shared/adapters/in/http/openapi.schema.js';
import { respond } from '../../../../../shared/adapters/in/http/result.response.js';
import { ZodValidationPipe } from '../../../../../shared/adapters/in/http/zod-validation.pipe.js';
import type { GetTransaction } from '../../../application/use-cases/get-transaction.use-case.js';
import type { LookUpTransaction } from '../../../application/use-cases/look-up-transaction.use-case.js';
import type { PlaceOrder } from '../../../application/use-cases/place-order.use-case.js';
import type {
  OwnerTransactionView,
  PublicTransactionView,
} from '../../../application/views/transaction.view.js';
import { IdempotencyKeyPipe } from './idempotency-key.pipe.js';
import { lookUpRequestSchema, placeOrderBodySchema, transactionIdSchema } from './order.dto.js';
import { ownerTransactionViewSchema, publicTransactionViewSchema } from './transaction.dto.js';

interface TransactionsUseCases {
  readonly placeOrder: PlaceOrder;
  readonly getTransaction: GetTransaction;
  readonly lookUpTransaction: LookUpTransaction;
}

const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
const REPLAYED_HEADER = 'Idempotent-Replayed';

@ApiTags('transactions')
@Controller('transactions')
export class TransactionsController {
  constructor(@Inject(TOKENS.checkout) private readonly checkout: TransactionsUseCases) {}

  @Post()
  @ApiOperation({ summary: 'Place an order: reserve the stock and charge the card.' })
  @ApiHeader({
    name: IDEMPOTENCY_KEY_HEADER,
    required: true,
    description: 'A UUID that stays the same while one payment attempt lasts.',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiBody({ schema: openApiSchema(placeOrderBodySchema) })
  @ApiCreatedResponse({
    description: 'The transaction.',
    schema: openApiSchema(ownerTransactionViewSchema, 'output'),
  })
  @ApiOkResponse({
    description: 'The same request seen before: the same transaction.',
    headers: {
      [REPLAYED_HEADER]: { description: 'Always true.', schema: { type: 'string', enum: ['true'] } },
    },
    schema: openApiSchema(ownerTransactionViewSchema, 'output'),
  })
  @ApiErrors(
    {
      status: 400,
      description: 'VALIDATION_FAILED, IDEMPOTENCY_KEY_REQUIRED, INVALID_ORDER, MALFORMED_JSON',
    },
    { status: 404, description: 'PRODUCT_NOT_FOUND' },
    { status: 409, description: 'OUT_OF_STOCK, AMOUNT_MISMATCH (with the new quote)' },
    { status: 422, description: 'IDEMPOTENCY_KEY_REUSED: the same key with another body' },
  )
  async place(
    @Headers() headers: Record<string, string | undefined>,
    @Body(new ZodValidationPipe(placeOrderBodySchema)) body: z.output<typeof placeOrderBodySchema>,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<OwnerTransactionView> {
    const idempotencyKey = new IdempotencyKeyPipe().transform(headers[IDEMPOTENCY_KEY_HEADER.toLowerCase()]);
    const { transaction, replayed } = respond(
      await this.checkout.placeOrder.execute({ ...body, idempotencyKey }),
    );
    void reply.status(replayed ? 200 : 201);
    if (replayed) void reply.header(REPLAYED_HEADER, 'true');
    return transaction;
  }

  @Post('lookup')
  @HttpCode(200)
  @ApiOperation({ summary: 'My order: by reference and email.' })
  @ApiBody({ schema: openApiSchema(lookUpRequestSchema) })
  @ApiOkResponse({ description: 'The order.', schema: openApiSchema(ownerTransactionViewSchema, 'output') })
  @ApiErrors(
    { status: 400, description: 'VALIDATION_FAILED, MALFORMED_JSON' },
    { status: 404, description: 'TRANSACTION_NOT_FOUND, the same if the email does not match' },
  )
  async lookUp(
    @Body(new ZodValidationPipe(lookUpRequestSchema)) body: z.output<typeof lookUpRequestSchema>,
  ): Promise<OwnerTransactionView> {
    return respond(await this.checkout.lookUpTransaction.execute(body));
  }

  @Get(':transactionId')
  @ApiOperation({ summary: 'The state of a transaction; if it is still pending, asks the gateway first.' })
  @ApiParam({ name: 'transactionId', schema: openApiSchema(transactionIdSchema) })
  @ApiOkResponse({
    description: 'The transaction.',
    schema: openApiSchema(publicTransactionViewSchema, 'output'),
  })
  @ApiErrors(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 404, description: 'TRANSACTION_NOT_FOUND' },
  )
  async get(
    @Param('transactionId', new ZodValidationPipe(transactionIdSchema)) transactionId: string,
  ): Promise<PublicTransactionView> {
    return respond(await this.checkout.getTransaction.execute({ transactionId }));
  }
}
