---
name: core-endpoint
description: Add or change an endpoint of the app's API in core/ and wire it into both apps. Use when a feature needs new data, a new calculation, a new rule or a new write, or when an existing endpoint's request or response changes.
---

# Add or change a core endpoint

Read `core/CLAUDE.md` first; its rules win over this list.

## Steps

1. **Handler** in the file of its domain (`handlers.ts`, `goals.ts`, `funds.ts`, `accounts.ts`, `assets.ts`, ...). Pure logic worth testing on its own goes in `src/lib/` (that folder keeps semicolons and 80 columns).
   - Check the body and query with `parse()` from `http.ts`. Unknown fields are a 400 on their own.
   - Refuse with `fail(status, t('key'))`. Mutate the `data` argument freely; never save.
2. **Messages** in `core/src/lib/i18n.ts`, Vietnamese and English.
3. **Route**: one line in `ROUTES` (`core/src/index.ts`):
   - `read('/path', ...)` for a GET; `route('POST', '/path', ...)` for a POST that only reads (like `/funds/allocation`);
   - `write(...)` when it changes data; `unchecked(...)` only when it moves no money in or out (the overdraft check is skipped).
4. **Types**: the response shape in `frontend/src/api/types.ts`. Mobile gets it through `export type *`; never redeclare it there.
5. **Hooks**: one in `frontend/src/api/hooks.ts` and one in `mobile/src/api/hooks.ts`. Writes use `useApiMutation`.
6. **Tests**: a new `core/src/<topic>.test.ts` (or extend the topic's file). Never insert requests into `api.test.ts`: every later recorded answer would shift.
7. Changed the stored shape? Stop and follow the `data-shape-change` skill.
8. Run the `verify` skill.

## Before calling it done

- Amounts are whole VND, capped by `MAX_AMOUNT`; percentages come from `percentOf()`.
- Dates are strings; arithmetic goes through `lib/date.util.ts`. "Now" comes from the request's `date`/`time`.
- Every read and total skips soft-deleted transactions (`deletedAt`).
- Transfers are never income or expense. A missing account resolves with `accountFor()`, never `null`.
- Anything derived (fund units, goal progress, balances) is computed on read, not stored.
- Uniqueness and what happens to records pointing at a deleted one are written in the handler.
- `core` makes no network request; the apps fetch and send the result in.
- Type-only imports use `import type`; no enums, no parameter properties, no package or Node imports.
