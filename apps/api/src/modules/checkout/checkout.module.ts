import { Module } from '@nestjs/common';

import { CheckoutController } from './adapters/in/http/checkout.controller.js';
import { TransactionsController } from './adapters/in/http/transactions.controller.js';

@Module({ controllers: [CheckoutController, TransactionsController] })
export class CheckoutModule {}
