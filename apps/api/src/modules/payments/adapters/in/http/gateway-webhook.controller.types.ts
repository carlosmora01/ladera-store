import type { HandleGatewayEvent } from '../../../application/use-cases/handle-gateway-event.use-case.js';

export interface PaymentsWebhookUseCases {
  readonly handleGatewayEvent: HandleGatewayEvent;
}
