import type { SettlementEffects } from './transaction-settlement.types.js';

export const NO_EFFECTS: SettlementEffects = {
  createDelivery: false,
  reReserveStock: false,
  releaseStock: false,
  cancelDelivery: false,
};
