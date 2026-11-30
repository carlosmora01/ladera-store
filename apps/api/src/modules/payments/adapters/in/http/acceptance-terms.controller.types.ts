import type { GetAcceptanceTerms } from '../../../application/use-cases/get-acceptance-terms.use-case.js';

export interface AcceptanceTermsUseCases {
  readonly getAcceptanceTerms: GetAcceptanceTerms;
}
