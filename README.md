# Ladera Store

Single-origin coffee store from Medellín: a React + Redux SPA, a NestJS API on AWS Lambda with DynamoDB, and card payments through a payment gateway sandbox.

Work in progress.

## Development

Requires Node 24 (see `.nvmrc`). This is an npm workspaces monorepo: the packages live under `apps/`.

```sh
npm install
npm run verify
```

| Script                | What it does                                                         |
| --------------------- | -------------------------------------------------------------------- |
| `npm run check:names` | Fails if a forbidden name appears in files, paths, commits or branch |
| `npm run lint`        | ESLint over the whole repo                                           |
| `npm run format`      | Prettier, rewriting files (`format:check` only verifies)             |
| `npm run typecheck`   | Type-checks every workspace                                          |
| `npm test`            | Guard tests plus the tests of every workspace                        |
| `npm run verify`      | Names, format, lint, guard tests and each workspace's `verify`       |

CI runs the same checks on every pull request and on pushes to `main`.
