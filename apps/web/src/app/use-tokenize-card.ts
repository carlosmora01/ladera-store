import type { CardSummary } from '../domain/checkout';
import type { CardForm } from '../domain/validation';
import { usePorts } from './ports-context';

/** Tokeniza en la pasarela: la tarjeta pasa de la pantalla a la pasarela sin tocar el store. */
export function useTokenizeCard(): (card: CardForm) => Promise<CardSummary> {
  const { paymentGateway } = usePorts();
  return (card) => paymentGateway.tokenizeCard(card);
}
