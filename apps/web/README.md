# Ladera Store web

React 19, Redux Toolkit and React Router on Vite. The app talks to the store API and to the payment gateway through ports, so each one can be a test double or the real thing.

## Running it

```sh
npm run dev -w apps/web   # http://localhost:5173, with test doubles for the store and for payments
```

With the doubles nothing leaves the browser: no backend, no keys. To run against the local API instead, start it in another terminal and tell the web to use it:

```sh
npm run dev -w apps/api   # http://localhost:3000
```

Put this in `apps/web/.env.local` and restart `npm run dev -w apps/web`; Vite proxies `/api` to the local API:

```
VITE_STORE_API=http
VITE_PAYMENT_GATEWAY=fake
```

The local API uses its own fake payment gateway, so the card form still tokenizes with the web's double (`tok_fake_..._4242` approves, `_1111` declines, `_0002` takes 45 seconds, any other ends in an error).

## Environment variables

Names only; none is needed to run with the doubles. A production build checks them and fails naming the variable that is missing or unsafe.

| Variable                          | What it chooses                                               |
| --------------------------------- | ------------------------------------------------------------- |
| `VITE_STORE_API`                  | `fake` (browser double) or `http` (the store API)             |
| `VITE_API_BASE_URL`               | Base path of the store API; a relative path in production     |
| `VITE_PAYMENT_GATEWAY`            | `fake` or `http` (the gateway sandbox); follows the store API |
| `VITE_PAYMENT_GATEWAY_BASE_URL`   | Base URL of the gateway sandbox, for `http`                   |
| `VITE_PAYMENT_GATEWAY_PUBLIC_KEY` | Public key of the gateway sandbox, for `http`                 |

## API types and the contract

`src/adapters/http/generated/api-schema.d.ts` is generated from `apps/api/openapi.json`:

```sh
npm run api:types -w apps/web   # CI regenerates it and fails if the committed file differs
```

`test/adapters/http/api-contract.typecheck.ts` compares those types with the Zod schemas of `api.schemas.ts` (what the API answers has to fit what the web accepts, and what the web sends has to fit what the API asks), so `npm run typecheck -w apps/web` fails when the API changes shape. `test/contract/openapi.contract.test.ts` also checks the departments, the field limits and the error codes against the OpenAPI document.

A live check runs the real HTTP adapter against a running API (listing, quote, payment, replay, lookup, errors); it is skipped unless `API_CONTRACT_URL` is set:

```sh
npm run dev -w apps/api
API_CONTRACT_URL=http://localhost:3000/api/v1 npm test -w apps/web -- test/contract
```

## Tests

```sh
npm test -w apps/web            # unit, component and flow tests, plus the contract checks that need no server
npm run test:cov -w apps/web    # the same with coverage; fails below 80 % in any metric
npm run verify -w apps/web      # typecheck, lint, tests with coverage, build and the dist check
```

Current coverage of the web: 98.5 % statements, 97.3 % branches, 91.5 % functions and 98.5 % lines (the minimum enforced is 80 %).
