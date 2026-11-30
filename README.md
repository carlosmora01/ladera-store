# Ladera Store

Single-origin coffee store from Medellín: a React + Redux SPA, a NestJS API on AWS Lambda with DynamoDB, and card payments through a payment gateway sandbox.

Work in progress.

## Development

Requires Node 24 (see `.nvmrc`). This is an npm workspaces monorepo: the packages live under `apps/`.

```sh
npm install
npm run verify
```

| Script                | What it does                                                                       |
| --------------------- | ---------------------------------------------------------------------------------- |
| `npm run check:names` | Fails if a forbidden name is in the tree, anywhere in the history or in a ref name |
| `npm run lint`        | ESLint over the whole repo                                                         |
| `npm run format`      | Prettier, rewriting files (`format:check` only verifies)                           |
| `npm run typecheck`   | Type-checks every workspace                                                        |
| `npm test`            | Guard tests plus the tests of every workspace                                      |
| `npm run prepare`     | Runs on `npm install`: enables the `.githooks/pre-push` hook (`check:names`)       |
| `npm run verify`      | Names, format, lint, guard tests and each workspace's `verify`                     |

The versioned `pre-push` hook in `.githooks/` blocks a push when `check:names` fails. It is enabled by `npm install` (the `prepare` script, only inside a git work tree).

CI runs the same checks on every pull request and on pushes to `main`.

## API

`apps/api` is a NestJS 12 app on Fastify. Its modules (`catalog`, `checkout`, `payments`) are hexagonal and wired by hand in `src/composition`. Locally it runs with in-memory adapters, the six coffees already seeded and a fake payment gateway, so it needs no AWS account and no keys.

```sh
npm run dev -w apps/api   # http://localhost:3000/api/v1, interactive docs at http://localhost:3000/api/docs
```

The fake gateway decides by the last four digits of the card token (`tok_fake_..._4242`): `4242` approves, `1111` declines, `0002` stays pending for 45 seconds and then approves, any other ends in an error.

Settings come from environment variables, validated at start. Put them in `apps/api/.env` if you want to change them; none is needed locally.

| Variable               | Default  | What it does                                                          |
| ---------------------- | -------- | --------------------------------------------------------------------- |
| `PORT`                 | `3000`   | Port of the local server                                              |
| `STAGE`                | `local`  | `local`, `dev` or `prod` (`prod` needs DynamoDB and the real gateway) |
| `ADAPTERS`             | `memory` | `memory`, or `aws` with `AWS_REGION` and `TABLE_NAME`                 |
| `DYNAMODB_ENDPOINT`    |          | Points `aws` mode at DynamoDB Local                                   |
| `PAYMENT_GATEWAY_MODE` | `fake`   | `fake`, or `live` with `PAYMENT_GATEWAY_BASE_URL` and its keys        |
| `ORIGIN_VERIFY_SECRET` |          | If set, every request must carry it in `x-origin-verify`              |

### Tests

```sh
npm test -w apps/api            # unit, contract, HTTP and end-to-end tests
npm run test:cov -w apps/api    # the same with coverage; fails below 80 % in any metric
npm run verify -w apps/api      # typecheck, lint, layer rules and tests with coverage
```

The suites that talk to DynamoDB run against DynamoDB Local in a container, so Docker has to be running. Without Docker they are skipped on your machine and fail in CI.

Current coverage of the API: 99.9 % statements, 97.1 % branches, 100 % functions and 99.9 % lines (the minimum enforced is 80 %).

### OpenAPI

`apps/api/openapi.json` is the contract the web app and the deployment read. Regenerate it with `npm run openapi -w apps/api` after changing an endpoint; CI regenerates it and fails if the committed file differs.

## Web

The React app lives in `apps/web`; see [apps/web/README.md](apps/web/README.md) to run it with test doubles or against the local API.
