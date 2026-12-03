import { onlyDigits, type CardBrand } from './card';
import type { CartLine } from './cart';
import type { DeliveryForm } from './validation';

export interface CardSummary {
  token: string;
  brand: CardBrand;
  last4: string;
  holder: string;
  installments: number;
  /** Instante (ms) desde el que el token ya no sirve. */
  expiresAt: number;
}

export interface LegalDoc {
  token: string;
  permalink: string;
}

export interface LegalTerms {
  endUserPolicy: LegalDoc;
  personalDataAuth: LegalDoc;
}

export interface Acceptance {
  acceptanceToken: string;
  personalAuthToken: string;
}

export type CheckoutSource = { type: 'cart' } | { type: 'direct'; productId: string; quantity: number };

export interface OrderQuery {
  reference: string;
  email: string;
}

export interface QuoteLine {
  productId: string;
  name: string;
  quantity: number;
  unitPriceInCents: number;
  lineTotalInCents: number;
}

export interface Quote {
  lines: readonly QuoteLine[];
  bags: number;
  productsInCents: number;
  vatInCents: number;
  baseFeeInCents: number;
  deliveryFeeInCents: number;
  totalInCents: number;
}

export interface PlaceOrderRequest {
  items: readonly CartLine[];
  expectedTotalInCents: number;
  customer: { fullName: string; email: string; phone: string };
  shipping: { address: string; addressDetail?: string; city: string; region: string };
  payment: { cardToken: string; installments: number; acceptanceToken: string; personalAuthToken: string };
}

export const CARD_TOKEN_MAX_AGE_MS = 1_800_000;

export function buildPlaceOrderRequest(input: {
  lines: readonly CartLine[];
  quote: Quote;
  delivery: DeliveryForm;
  card: CardSummary;
  acceptance: Acceptance;
}): PlaceOrderRequest {
  const { lines, quote, delivery, card, acceptance } = input;
  const addressDetail = delivery.addressDetail.trim();
  return {
    items: lines.map(({ productId, quantity }) => ({ productId, quantity })),
    expectedTotalInCents: quote.totalInCents,
    customer: {
      fullName: delivery.fullName.trim(),
      email: delivery.email.trim(),
      phone: onlyDigits(delivery.phone),
    },
    shipping: {
      address: delivery.address.trim(),
      ...(addressDetail === '' ? {} : { addressDetail }),
      city: delivery.city.trim(),
      region: delivery.region,
    },
    payment: {
      cardToken: card.token,
      installments: card.installments,
      acceptanceToken: acceptance.acceptanceToken,
      personalAuthToken: acceptance.personalAuthToken,
    },
  };
}

export const isCardUsable = (card: CardSummary | null, now: number): card is CardSummary =>
  card !== null && now < card.expiresAt;
