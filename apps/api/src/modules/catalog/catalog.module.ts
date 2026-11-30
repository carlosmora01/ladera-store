import { Module } from '@nestjs/common';

import { ProductsController } from './adapters/in/http/products.controller.js';

@Module({ controllers: [ProductsController] })
export class CatalogModule {}
