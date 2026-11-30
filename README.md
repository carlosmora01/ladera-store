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
