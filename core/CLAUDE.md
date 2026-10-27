# Core (the app's API)

Everything the money management app knows and decides: the data, the rules and the calculations, behind an API shaped like a REST service (paths, JSON, status codes). There is no server: the web and mobile apps run this code themselves and call it through one function. Plain TypeScript with no dependency on Node, the DOM or React Native, and no `package.json`: the two apps import `core/src` directly.

## Commands

Core has no tooling of its own. Its tests run with the web app's Vitest: `npm test` at the repository root (or `npx vitest run ../core` from `frontend/`). Type-checking happens when either app is checked (`npm run build`, `npm run typecheck` in `mobile/`).

## Layout

- `src/index.ts`: `createLocalApi({ persistence, loadExcel })`, the route table, and the queue that runs one request at a time.
- `src/store.ts`: the shape of the data (`Data`), the first-start seed, the `Persistence` interface each app implements (IndexedDB in `frontend/src/api/local.ts`, SQLite in `mobile/src/lib/persistence.ts`).
- `src/handlers.ts`: categories, payment methods, transactions, statistics, budgets, reminders, notifications, settings.
- `src/goals.ts`: savings goals and the contributions made to them.
- `src/funds.ts`: open-ended funds, their buys and sells, their NAVs, and moving a fund between investment accounts.
- `src/assets.ts`: `GET /statistics/assets`, where the money is: the total assets by account type, the funds' gains, the goals' savings.
- `src/accounts.ts`: accounts, the default account, transfers between accounts, and the overdraft rule.
- `src/payment-qr.ts`: `POST /payment-qr/preview` reads a scanned VietQR code with `lib/vietqr.ts` (TLV, CRC, NAPAS transfer, the BIN table); `POST /payment-qr/transfer` rebuilds it for an amount (and the note, when the code has no content) so a bank app's scanner fills in the transfer. Neither writes anything.
- `src/excel.ts`, `src/backup.ts`: the `/data/*` endpoints.
- `src/http.ts`: `HttpError`, and the rules that check a request's body and query.
- `src/lib/`: pure logic with its unit tests. `i18n.ts` (every message the API writes, in Vietnamese and English), `date.util.ts`, `money.util.ts`, `text.util.ts`, `constants.ts`, `budget-progress.ts`, `goal-progress.ts`, `account-balance.ts`, `fund-ledger.ts` (units, capital and realized gain replayed from a fund's trades), `fmarket.ts` (reads NAVs and a fund's whole NAV history from Fmarket with a `fetch` the app hands in), `kbs.ts` (reads VN-Index and VN30 closes from KBS, the same way), `digiwealth.ts` (reads every monthly portfolio report of every fund from the public files digiinvest uses, the same way), `fund-allocation.ts` (what the money in funds is invested in, merged across funds), `fund-insights.ts` (the price chart against the indexes, the month's net buys and sells, sectors and the holdings table), `fund-metrics.ts` (return and risk over 1, 3 and 5 years), `due.ts` (which notifications are due), `backup-format.ts` (the backup file and its checks), `excel-cells.ts` (reading cells, building sheets), `transaction-key.ts`, `vietqr.ts` (payment codes).
- `src/api.test.ts` and `src/__fixtures__/backend-answers.json`: the reference suite, see Tests.

The files in `src/lib/` came from the NestJS backend this project used to have and keep its formatting (semicolons, 80 columns). The rest of core follows the web app's style.

## Rules

**Money**
- Amounts are integers in VND. `MAX_AMOUNT` caps each one, which keeps every total inside the safe integer range.
- Percentages come from `percentOf()`, one decimal by default; fund figures (the gain percent, the allocation) use two. Compare thresholds on the integer amounts, not on a rounded percent (see `lib/budget-progress.ts`).

**Dates**
- Transaction dates are local calendar strings: `date` is `YYYY-MM-DD`, `time` is `HH:mm`, months are `YYYY-MM`. They are compared as strings.
- Do date arithmetic with `lib/date.util.ts`. Do not build `Date` objects from these strings elsewhere.
- Endpoints that depend on "now" (`/notifications`) take the `date` and `time` from the request and only fall back to the clock.

**Accounts**
- There may be no account at all. Then the app answers as it did before accounts: a transaction has no `account`, Excel files have no account column. Keep it that way; it is also why the recorded answers in `api.test.ts` did not change.
- Once an account exists, every transaction has an `accountId` and exactly one account `isDefault`. Whatever arrives without an account (a request, an Excel row, a bank draft, an older backup) goes to the default: resolve it with `accountFor()`, never write `null`.
- The first account takes over the transactions and `settings.openingBalance` there were. Deleting an account gives what it held to the default; deleting the last one goes back to no account.
- A transfer is never income or an expense: no total or statistic reads `transfers`. `lib/account-balance.ts` does, and so does the overall budget (and its spending pace) for one kind only: money moved from an everyday account into a `SAVINGS` or `INVESTMENT` account counts as spent, and money moved back out takes it off, never below zero (`setAsideInRange` in `handlers.ts`). It counts in the overall budget and, when that account has a `categoryId` (an expense category), in that category's budget.
- No write may push an account below zero. That is checked in one place, in `index.ts` after the handler ran (`assertNoOverdraft`), so a new handler needs nothing. A route that moves no money in or out of the app (creating or deleting an account, a restore) is declared `unchecked`.
- A goal contribution with a `transferId` owns that transfer: change both in `goals.ts`; `accounts.ts` refuses to change such a transfer on its own. A fund trade with `via: 'ACCOUNT'` owns one the same way (`funds.ts`).

**Funds**
- A fund sits in an `INVESTMENT` account; such an account cannot be deleted or change type while it holds one.
- A trade's `via` says where its money went: `ACCOUNT` (another account, through the transfer it owns), `SELF` (money already in the fund's account; nothing moves) or `OUTSIDE` (a buy from before the app). Never infer `OUTSIDE` from a missing transfer.
- Units, capital and realized gain are replayed from the trades on every read (`lib/fund-ledger.ts`, average cost), never stored. `OUTSIDE` buys and realized gains add to the fund's account through `fundBalanceEffects` in `lib/account-balance.ts`, which both `accountBalances` and `balance()` read; they are never income and no budget counts them.
- Units have up to four decimals and NAVs two (`decimal()` in `http.ts`, `isDecimal()` in the backup checks); amounts stay whole VND.
- `core` makes no request itself: the apps fetch NAVs with `lib/fmarket.ts` and their own `fetch`, then send them to `POST /funds/navs`.
- Fund portfolio reports are not part of `Data` or the backup: each app keeps the copy `lib/digiwealth.ts` returns (every month of every fund) next to its data and sends the newest report of each fund held (`latestReports()`) to `POST /funds/allocation`, which reads only.
- The fund insights (`POST /funds/:id/performance`, `/metrics`, `/portfolio`) read only, like allocation: the app sends the NAV history (`refreshNavHistory`), the index closes (`refreshIndexHistory`) and the fund's reports it keeps next to its data, outside `Data` and the backup. With fewer than two NAVs sent, they use `Data.fundNavs`. Fmarket dates a NAV the day it is published, after the session it values, so an index is read at the last session before each NAV day (`alignCloses`).

**Requests**
- Every body and query is checked with `parse()` from `http.ts`: a value that breaks its rule, or a field the endpoint does not know, is a 400. Path ids go through the route table.
- Refuse with `fail(status, t('key'))`. The text comes from `lib/i18n.ts`; add it there in Vietnamese and English. The language of each request is set by `index.ts` from `request.language`.
- A new endpoint is a handler plus one line in `ROUTES`. Mark it `write` when it changes data.

**Data**
- `Data` is plain JSON and the records have the shape of the backup file, so a backup is the data written out. Timestamps are ISO strings.
- A route marked as a write runs on a copy (`draftOf`). The copy is saved, then becomes the data; if the handler throws or the save fails, nothing changed. Handlers therefore mutate their `data` argument freely and never save.
- Ids come from `nextId` and are never reused, including after a restore that brings its own ids.
- Transactions are soft-deleted (`deletedAt`). Every read and every total must skip deleted ones.
- A category's `icon` is one of `CATEGORY_ICON_NAMES` (`lib/constants.ts`, lucide names such as `utensils`), or an emoji from before icons; the API stores either as text. Both apps map that list with `Record<CategoryIconName, …>` and the seed is typed with it, so a name added, renamed or dropped on one side fails the type check.
- A category's type never changes. A transaction's category must have the same type. Deleting a category that still has live transactions is a 409 with `transactionCount`; the caller archives it or passes `reassignTo`.
- A goal contribution is not a transaction: it never enters the balance, the statistics or a budget. A goal's progress (`lib/goal-progress.ts`) is worked out on each read from its contributions and the `date` of the request, never stored. Deleting a goal deletes its contributions.
- There is no database enforcing constraints: uniqueness (category type + name, one budget per month and scope, goal name, account name) and what happens to the records that point at a deleted one are written out in the handlers. Keep them there when adding a relation.
- `ponytail:` the whole data set is in memory and saved as one value per write (see `store.ts`). That is the ceiling to lift first if the data ever outgrows one person's records.
- Changing the stored shape means bumping `Data.schema` and upgrading older saves in `load()`.

**Imports and restores**
- A write is always two requests with the same file: `preview` (reads only) and then `import` / `restore`, which validates again from scratch.
- Validate the whole file before the first write, so a failure leaves the data as it was.
- Never repair a value: a row or record that is not valid is reported with its row number or index and the reason, not defaulted, rounded or moved to another category.
- "The same transaction" is `transactionKey()` (every user-visible field, the account included).
- Both apps only replace: a restore is `mode=replace`, and an Excel import passes `replace` and then deletes every transaction before writing the rows (its preview tries that on a copy and reports `replaces` and `overdraft`). A backup merge and an Excel import that adds stay in the API only because the recorded answers in `api.test.ts` go through them; no screen calls them. Remove them only together with those recorded requests.
- A new kind of record or field must be added to the backup: the interface and `FIELDS` in `lib/backup-format.ts`, then `exportBackup`, the plans and `apply` in `backup.ts`. Unknown fields are refused, so changing the shape means bumping `BACKUP_VERSION` and adding an upgrade step for older files.

**Dependencies**
- None of its own. ExcelJS is handed in by the app through `loadExcel`, so each app resolves and lazy-loads its own copy; only the type is imported here.
- Files here are compiled by the web app's settings (`verbatimModuleSyntax`, `erasableSyntaxOnly`: use `import type` for types, no enums or parameter properties) and bundled by Metro for the phone.

## Tests

- `src/lib/*.test.ts`: unit tests of the pure logic.
- `src/api.test.ts`: one ordered scenario of several hundred requests through `createLocalApi`, each compared with the answer the old NestJS backend gave to the same request on a real database (`__fixtures__/backend-answers.json`, recorded just before the backend was removed). It is what holds the behaviour steady.
  - The tests build on each other's data and every request must match the next recorded answer, so read the surrounding requests before changing one.
  - A deliberate change of behaviour means editing the fixture entry for that request, which makes the change visible in review. Do not regenerate the file wholesale: nothing can produce those answers any more.
  - A request added in the middle shifts everything after it. Put new scenarios in a new test file with their own expectations.
