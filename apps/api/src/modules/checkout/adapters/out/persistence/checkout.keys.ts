import { TABLE } from '../../../../../shared/infrastructure/dynamodb/table.constants.js';
import type { Key } from '../../../../../shared/infrastructure/dynamodb/table.types.js';

const key = (pk: string, sk: string): Key => ({ [TABLE.pk]: pk, [TABLE.sk]: sk });

/** La transacción y su entrega comparten partición: una consulta trae las dos. */
export const transactionKey = (id: string): Key => key(`TRANSACTION#${id}`, 'TRANSACTION');
export const deliveryKey = (transactionId: string): Key => key(`TRANSACTION#${transactionId}`, 'DELIVERY');
export const referenceKey = (reference: string): Key => key(`REFERENCE#${reference}`, 'REFERENCE');
export const chargeKey = (chargeId: string): Key => key(`CHARGE#${chargeId}`, 'CHARGE');
export const customerKey = (email: string): Key => key(`CUSTOMER#${email}`, 'CUSTOMER');
export const idempotencyKey = (idempotency: string): Key => key(`IDEMPOTENCY#${idempotency}`, 'IDEMPOTENCY');

/** El ISO de UTC ordena como el tiempo; el id desempata. */
export const pendingIndexSortKey = (createdAt: Date, id: string): string =>
  `${createdAt.toISOString()}#${id}`;

/** La llave como texto, para los almacenes en memoria. */
export const flatKey = (itemKey: Key): string => `${itemKey[TABLE.pk]}|${itemKey[TABLE.sk]}`;
