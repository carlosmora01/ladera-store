import { Module } from '@nestjs/common';

import { AcceptanceTermsController } from './adapters/in/http/acceptance-terms.controller.js';
import { GatewayWebhookController } from './adapters/in/http/gateway-webhook.controller.js';

@Module({ controllers: [AcceptanceTermsController, GatewayWebhookController] })
export class PaymentsModule {}
