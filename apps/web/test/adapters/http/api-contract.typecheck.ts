// Comprobaciones de tipos contra el OpenAPI del API; las compila `npm run typecheck`, no las corre Jest.
// Lo que el API responde tiene que caber en lo que aceptan los esquemas de la web, y lo que la web envía
// tiene que caber en lo que el API pide. Una diferencia con `apps/api/openapi.json` rompe el CI.
import type { z } from 'zod';

import {
  errorEnvelopeSchema,
  ownerTransactionSchema,
  productListSchema,
  productSchema,
  publicTransactionSchema,
  quoteSchema,
} from '../../../src/adapters/http/api.schemas';
import type { operations } from '../../../src/adapters/http/generated/api-schema';
import type { PlaceOrderRequest } from '../../../src/domain/checkout';

type Expect<T extends true> = T;
type Assignable<From, To> = [From] extends [To] ? true : false;

type JsonBody<Response> = Response extends { content: { 'application/json': infer Json } } ? Json : never;
type Responded<
  Operation extends keyof operations,
  Status extends keyof operations[Operation]['responses'],
> = JsonBody<operations[Operation]['responses'][Status]>;
type Requested<Operation extends keyof operations> = operations[Operation] extends {
  requestBody: { content: { 'application/json': infer Json } };
}
  ? Json
  : never;

// Lo que envía la web no cambia lo que lee: las listas de solo lectura son listas para el API.
type Writable<T> = T extends readonly (infer Item)[]
  ? Writable<Item>[]
  : T extends object
    ? { -readonly [Key in keyof T]: Writable<T[Key]> }
    : T;

// Lo que el API responde, para la web
export type _Products = Expect<
  Assignable<Responded<'ProductsController_list', 200>, z.input<typeof productListSchema>>
>;
export type _Product = Expect<
  Assignable<Responded<'ProductsController_get', 200>, z.input<typeof productSchema>>
>;
export type _Quote = Expect<
  Assignable<Responded<'CheckoutController_quote', 200>, z.input<typeof quoteSchema>>
>;
export type _OwnerPlaced = Expect<
  Assignable<Responded<'TransactionsController_place', 201>, z.input<typeof ownerTransactionSchema>>
>;
export type _OwnerReplayed = Expect<
  Assignable<Responded<'TransactionsController_place', 200>, z.input<typeof ownerTransactionSchema>>
>;
export type _OwnerLookedUp = Expect<
  Assignable<Responded<'TransactionsController_lookUp', 200>, z.input<typeof ownerTransactionSchema>>
>;
export type _Public = Expect<
  Assignable<Responded<'TransactionsController_get', 200>, z.input<typeof publicTransactionSchema>>
>;
export type _ErrorEnvelope = Expect<
  Assignable<Responded<'TransactionsController_place', 409>, z.input<typeof errorEnvelopeSchema>>
>;

// Lo que la web envía, para el API
export type _PlaceRequest = Expect<
  Assignable<Writable<PlaceOrderRequest>, Requested<'TransactionsController_place'>>
>;
export type _QuoteRequest = Expect<
  Assignable<{ items: { productId: string; quantity: number }[] }, Requested<'CheckoutController_quote'>>
>;
export type _LookUpRequest = Expect<
  Assignable<{ reference: string; email: string }, Requested<'TransactionsController_lookUp'>>
>;
