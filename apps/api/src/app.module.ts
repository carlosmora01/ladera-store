import { Module } from '@nestjs/common';

import { HealthController } from './shared/adapters/in/http/health.controller.js';

@Module({ controllers: [HealthController] })
export class AppModule {}
