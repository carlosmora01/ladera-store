import { addBusinessDays } from '../../domain/dates';
import type { Transaction } from '../../domain/transaction';
import type { StoredTransaction } from './fake-store-db.schemas';

const maskEmail = (email: string): string => {
  const [name = '', domain = ''] = email.split('@');
  return `${name.charAt(0)}***@${domain}`;
};

/** La vista pública enmascara el correo y no trae nombre ni dirección; la de la dueña trae todo. */
export function toTransaction(stored: StoredTransaction, view: 'owner' | 'public'): Transaction {
  const owner = view === 'owner';
  const approvedAt = new Date(stored.settleAt);
  return {
    id: stored.id,
    reference: stored.reference,
    status: stored.status,
    createdAt: stored.createdAt,
    lines: stored.lines.map((line) => ({ ...line })),
    bags: stored.bags,
    totalInCents: stored.totalInCents,
    installments: stored.installments,
    card: null,
    customer: {
      email: owner ? stored.customer.email : maskEmail(stored.customer.email),
      fullName: owner ? stored.customer.fullName : null,
    },
    delivery:
      stored.status === 'APPROVED'
        ? {
            status: 'PREPARING',
            city: stored.shipping.city,
            estimatedFrom: addBusinessDays(approvedAt, 2).toISOString(),
            estimatedTo: addBusinessDays(approvedAt, 4).toISOString(),
            address: owner ? stored.shipping.address : null,
            addressDetail: owner ? stored.shipping.addressDetail : null,
            region: owner ? stored.shipping.region : null,
          }
        : null,
  };
}
