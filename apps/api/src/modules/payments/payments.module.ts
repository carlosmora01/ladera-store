import { Module } from '@nestjs/common';

import { GatewayWebhookController } from './adapters/in/http/gateway-webhook.controller.js';

@Module({ controllers: [GatewayWebhookController] })
export class PaymentsModule {}
