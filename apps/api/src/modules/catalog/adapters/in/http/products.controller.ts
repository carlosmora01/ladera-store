import { Controller, Get, Inject, Param } from '@nestjs/common';
import { ApiOkResponse, ApiParam, ApiTags } from '@nestjs/swagger';

import { TOKENS } from '../../../../../composition/tokens.js';
import { ApiErrors } from '../../../../../shared/adapters/in/http/api-errors.decorator.js';
import { openApiSchema } from '../../../../../shared/adapters/in/http/openapi.schema.js';
import { respond } from '../../../../../shared/adapters/in/http/result.response.js';
import { ZodValidationPipe } from '../../../../../shared/adapters/in/http/zod-validation.pipe.js';
import type { ProductView } from '../../../application/views/product.view.types.js';
import { productIdSchema, productViewSchema } from './product.dto.js';
import type { ProductsUseCases } from './products.controller.types.js';

@ApiTags('products')
@Controller('products')
export class ProductsController {
  constructor(@Inject(TOKENS.catalog) private readonly catalog: ProductsUseCases) {}

  @Get()
  @ApiOkResponse({
    description: 'The catalog, ordered by id.',
    schema: openApiSchema(productViewSchema.array(), 'output'),
  })
  async list(): Promise<ProductView[]> {
    return respond(await this.catalog.listProducts.execute());
  }

  @Get(':productId')
  @ApiParam({ name: 'productId', schema: openApiSchema(productIdSchema) })
  @ApiOkResponse({ description: 'The coffee.', schema: openApiSchema(productViewSchema, 'output') })
  @ApiErrors(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 404, description: 'PRODUCT_NOT_FOUND' },
  )
  async get(
    @Param('productId', new ZodValidationPipe(productIdSchema)) productId: string,
  ): Promise<ProductView> {
    return respond(await this.catalog.getProduct.execute({ productId }));
  }
}
