import type { CardBrand } from '../../domain/card';
import type { Product } from '../../domain/catalog';
import type { Quote } from '../../domain/checkout';
import type { Transaction } from '../../domain/transaction';
import {
  ConnectionError,
  StoreApiError,
  toStoreApiErrorCode,
  type StoreApiErrorDetails,
} from '../../ports/port.errors';
import {
  errorEnvelopeSchema,
  fieldDetailsSchema,
  issuesDetailsSchema,
  quoteDetailsSchema,
  shortagesDetailsSchema,
  type ProductDto,
  type OwnerTransactionDto,
  type PublicTransactionDto,
  type QuoteDto,
} from './api.schemas';

export function toProduct(dto: ProductDto): Product {
  return {
    id: dto.id,
    name: dto.name,
    region: dto.region,
    origin: dto.origin,
    description: dto.description,
    notes: dto.notes,
    altitudeMeters: dto.altitudeMeters,
    process: dto.process,
    presentationGrams: dto.presentationGrams,
    lot: dto.lot,
    lotSize: dto.lotSize,
    stock: dto.stock,
    priceInCents: dto.price.amountInCents,
    image: dto.image,
    isNewLot: dto.isNewLot,
  };
}

const toLine = (line: QuoteDto['lines'][number]) => ({
  productId: line.productId,
  name: line.name,
  quantity: line.quantity,
  unitPriceInCents: line.unitPrice.amountInCents,
  lineTotalInCents: line.lineTotal.amountInCents,
});

export function toQuote(dto: QuoteDto): Quote {
  return {
    lines: dto.lines.map(toLine),
    bags: dto.bags,
    productsInCents: dto.productAmount.amountInCents,
    vatInCents: dto.vat.amountInCents,
    baseFeeInCents: dto.baseFee.amountInCents,
    deliveryFeeInCents: dto.deliveryFee.amountInCents,
    totalInCents: dto.total.amountInCents,
  };
}

const toBrand = (brand: string): CardBrand => {
  const upper = brand.toUpperCase();
  return upper === 'VISA' || upper === 'MASTERCARD' ? upper : 'UNKNOWN';
};

const toTransactionBase = (dto: OwnerTransactionDto | PublicTransactionDto) => ({
  id: dto.id,
  reference: dto.reference,
  status: dto.status,
  createdAt: dto.createdAt,
  lines: dto.lines.map(toLine),
  bags: dto.bags,
  totalInCents: dto.total.amountInCents,
  installments: dto.installments,
  card: dto.card ? { brand: toBrand(dto.card.brand), last4: dto.card.last4 } : null,
});

/** La vista de quien pagó: la dirección viene en `shipping` y la entrega solo trae estado y ventana. */
export function toOwnerTransaction(dto: OwnerTransactionDto): Transaction {
  return {
    ...toTransactionBase(dto),
    customer: { email: dto.customer.email, fullName: dto.customer.fullName },
    delivery: dto.delivery
      ? {
          status: dto.delivery.status,
          city: dto.shipping.city,
          estimatedFrom: dto.delivery.estimatedFrom,
          estimatedTo: dto.delivery.estimatedTo,
          address: dto.shipping.address,
          addressDetail: dto.shipping.addressDetail ?? null,
          region: dto.shipping.region,
        }
      : null,
  };
}

/** La vista pública: correo enmascarado, sin nombre y de la entrega solo la ciudad. */
export function toPublicTransaction(dto: PublicTransactionDto): Transaction {
  return {
    ...toTransactionBase(dto),
    customer: { email: dto.email, fullName: null },
    delivery: dto.delivery ? { ...dto.delivery, address: null, addressDetail: null, region: null } : null,
  };
}

function toDetails(code: string, details: unknown): StoreApiErrorDetails {
  if (code === 'OUT_OF_STOCK') {
    const parsed = shortagesDetailsSchema.safeParse(details);
    return parsed.success ? { shortages: parsed.data.shortages } : {};
  }
  if (code === 'AMOUNT_MISMATCH') {
    const parsed = quoteDetailsSchema.safeParse(details);
    return parsed.success ? { quote: toQuote(parsed.data.quote) } : {};
  }
  if (code === 'INVALID_ORDER') {
    const parsed = fieldDetailsSchema.safeParse(details);
    return parsed.success ? { field: parsed.data.field } : {};
  }
  if (code === 'VALIDATION_FAILED') {
    const parsed = issuesDetailsSchema.safeParse(details);
    const first = parsed.success ? parsed.data.issues[0] : undefined;
    return first ? { field: first.path } : {};
  }
  return {};
}

/** Con el sobre de error es un `StoreApiError`; sin él, la respuesta no es del API. */
export function toStoreApiError(status: number, body: unknown): StoreApiError | ConnectionError {
  const envelope = errorEnvelopeSchema.safeParse(body);
  if (!envelope.success) return new ConnectionError('invalid-response');
  const { code, details, requestId } = envelope.data.error;
  const known = toStoreApiErrorCode(code);
  return new StoreApiError(known, status, toDetails(known, details), requestId ?? null);
}
