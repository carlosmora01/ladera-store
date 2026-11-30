import type { CardSummary, LegalTerms } from '../domain/checkout';
import type { CardForm } from '../domain/validation';

export interface PaymentGateway {
  getLegalTerms(): Promise<LegalTerms>;
  tokenizeCard(card: CardForm): Promise<CardSummary>;
}
