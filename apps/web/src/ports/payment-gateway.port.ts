import type { CardSummary, LegalTerms } from '../domain/checkout';
import type { CardForm } from '../domain/validation';

export interface PaymentGateway {
  getLegalTerms(signal?: AbortSignal): Promise<LegalTerms>;
  tokenizeCard(card: CardForm, signal?: AbortSignal): Promise<CardSummary>;
}
