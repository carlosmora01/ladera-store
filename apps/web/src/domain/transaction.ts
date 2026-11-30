import type { CardBrand } from './card';

export type TransactionStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'ERROR' | 'VOIDED';

export type FinalStatus = Exclude<TransactionStatus, 'PENDING'>;

export type DeliveryStatus = 'PREPARING' | 'ON_HOLD' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

export interface TransactionLine {
  productId: string;
  name: string;
  quantity: number;
  unitPriceInCents: number;
  lineTotalInCents: number;
}

export interface TransactionDelivery {
  status: DeliveryStatus;
  city: string;
  estimatedFrom: string;
  estimatedTo: string;
  address: string | null;
  addressDetail: string | null;
  region: string | null;
}

export interface Transaction {
  id: string;
  reference: string;
  status: TransactionStatus;
  createdAt: string;
  lines: readonly TransactionLine[];
  bags: number;
  totalInCents: number;
  installments: number;
  card: { brand: CardBrand; last4: string } | null;
  customer: { email: string; fullName: string | null };
  delivery: TransactionDelivery | null;
}

export const isFinalStatus = (status: TransactionStatus): status is FinalStatus => status !== 'PENDING';
