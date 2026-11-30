import type { CardSummary } from '../domain/checkout';
import type { CardForm } from '../domain/validation';

export interface PaymentGateway {
  tokenizeCard(card: CardForm, signal?: AbortSignal): Promise<CardSummary>;
}
