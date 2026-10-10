# Backend (NestJS + Prisma + SQLite)

REST API for the money management app. Serves the React web app today and a React Native app later, so no endpoint may be shaped around one screen.

## Commands

Run from `backend/` (or add `-w backend` from the repo root).

| Command | Purpose |
|---|---|
| `npm run start:dev` | API on `:3000` with reload; Swagger at `/api/docs` |
| `npm run build` | Compile to `dist/` |
| `npm run lint` | ESLint with `--fix` (type-checked rules, Prettier) |
| `npm test` | Unit tests (`src/**/*.spec.ts`) |
| `npm run test:e2e` | API tests against a fresh `prisma/test.db` built by the migrations |
| `npm run db:migrate` | Create and apply a migration after editing `schema.prisma` |
| `npm run db:deploy` | Apply existing migrations |

Before calling a change done: `npm run lint && npm run build && npm test && npm run test:e2e`.

## Layout

- `src/<feature>/`: one folder per resource. Larger features split into `*.dto.ts`, `*.service.ts`, `*.controller.ts`, `*.module.ts`; small ones (settings, reminders, notifications, payment-methods) keep everything in `*.module.ts`.
- `src/common/`: `i18n.ts`, `date.util.ts`, `money.util.ts`, `text.util.ts`, `validators.ts`, `prisma-exception.filter.ts`, `current-user.decorator.ts`, `constants.ts`.
- `src/app.setup.ts`: global prefix, `ValidationPipe`, exception filter. Used by both `main.ts` and the e2e tests, so put global behaviour there, not in `main.ts`.
- `src/prisma/seed.service.ts`: seeds the local user and defaults when the database has no user.

## Rules

**Money**
- Amounts are integers in VND. `BigInt` in Prisma, plain JSON integers over the API.
- Sum in the database (`groupBy` / `_sum`), then convert once with `toNumber()` from `common/money.util.ts`. Never return a `bigint` from a service: it cannot be serialised.
- DTOs cap amounts with `MAX_AMOUNT`, which keeps every total inside the safe integer range.
- Percentages come from `percentOf()`. Compare thresholds on the integer amounts, not on a rounded percent (see `budgets/budget-progress.ts`).

**Dates**
- Transaction dates are local calendar strings: `date` is `YYYY-MM-DD`, `time` is `HH:mm`, months are `YYYY-MM`. They are compared as strings.
- Do date arithmetic with `common/date.util.ts`. Do not build `Date` objects from these strings elsewhere.
- Endpoints that depend on "now" (`/notifications`) accept the client's `date` and `time` and only fall back to the server clock.

**Ownership**
- Every query filters by `userId` from `@CurrentUserId()`. There is no auth yet and the decorator returns the seeded user; adding auth means changing that decorator only.
- Check ownership before update/delete (`findFirst({ where: { id, userId } })`) and throw `NotFoundException`.

**Validation and errors**
- Every body and query has a DTO class with class-validator decorators. The pipe runs with `whitelist`, `forbidNonWhitelisted` and implicit conversion.
- Implicit conversion turns the string `"false"` into `true`. For boolean query params read the raw value in `@Transform` (see `ListCategoriesQueryDto`).
- Use `IsLocalDate()`, `IsMonth()`, `IsTime()` from `common/validators.ts` for date fields.
- Throw Nest HTTP exceptions with a message the UI can show, taken from `t('key')` in `common/i18n.ts`. Add the text there in Vietnamese and English; the request's `Accept-Language` picks one, and Vietnamese is the default when the header is missing. Prisma `P2002/P2003/P2025` are mapped to 409/409/404 by the filter.

**Data rules worth knowing**
- Transactions are soft-deleted (`deletedAt`). Every read and every aggregate must include `deletedAt: null`.
- A category's type never changes. A transaction's category must have the same type.
- Deleting a category with live transactions returns 409 with `transactionCount`; callers archive it or pass `reassignTo`.
- `Budget.scope` is `"overall"` or `"category:<id>"` so the unique key `(userId, month, scope)` has no NULLs.
- Notifications are computed on request in `notifications/due.ts` (pure functions, unit-tested). Dismissals are stored by key.

## Database

- SQLite has no enums: `type` columns are strings validated in DTOs.
- Prisma does not emit `CHECK` constraints. They were added by hand to the init migration SQL. If a new migration rebuilds `Transaction`, `Budget`, `Category` or `Reminder` (SQLite does this for many alterations), copy the `CHECK` clauses into the new `CREATE TABLE` before applying it.
- Keep queries portable (Prisma API, no SQLite-specific raw SQL) so a move to PostgreSQL stays a provider change.

## Tests

- Pure logic gets a unit test next to it (`*.spec.ts`).
- Behaviour that touches the database goes in `test/app.e2e-spec.ts`. It is one ordered scenario on a real database; later blocks rely on data from earlier ones, so read the surrounding blocks before inserting a test.
- The e2e helpers (`get/post/patch/del`) assert the status code and return a typed body. Type the response instead of reaching into `any`; the ESLint config must not be loosened.

## Swagger

The `@nestjs/swagger` CLI plugin reads DTO types and JSDoc comments (files ending in `.dto.ts` or `.module.ts`). Document a field with a `/** ... */` comment rather than `@ApiProperty`.
