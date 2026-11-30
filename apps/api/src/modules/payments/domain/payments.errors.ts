import { domainError, type DomainError } from '../../../shared/domain/domain-error.js';

export type InvalidSignature = DomainError<'INVALID_SIGNATURE'>;
export function invalidSignature(): InvalidSignature {
  return domainError('INVALID_SIGNATURE', 'unauthorized', 'The event signature is not valid.');
}

export type InvalidEvent = DomainError<'INVALID_EVENT'>;
/** `field` dice qué parte del aviso no tiene la forma esperada; nunca lleva valores. */
export function invalidEvent(field: string): InvalidEvent {
  return domainError('INVALID_EVENT', 'validation', 'The event does not have the expected shape.', { field });
}

export type GatewayUnavailable = DomainError<'PAYMENT_GATEWAY_UNAVAILABLE'>;
/** El mensaje es fijo: nunca repite lo que dijo la pasarela. */
export function gatewayUnavailable(): GatewayUnavailable {
  return domainError(
    'PAYMENT_GATEWAY_UNAVAILABLE',
    'unavailable',
    'The payment gateway is unavailable. Try again later.',
  );
}
