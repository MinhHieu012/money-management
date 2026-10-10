# Frontend (React + Vite + Tailwind)

Web client for the money management API. The UI is in Vietnamese and English (i18next); code and comments are English.

## Commands

Run from `frontend/` (or add `-w frontend` from the repo root).

| Command | Purpose |
|---|---|
| `npm run dev` | Vite on `:5173`; `/api` is proxied to the backend |
| `npm run build` | `tsc -b` then `vite build` |
| `npm run lint` | oxlint |
| `npm test` | Vitest + Testing Library (`src/**/*.test.{ts,tsx}`) |
| `npm run test:ui` (repo root) | Playwright flows in `../e2e`, on their own API and database |

Before calling a change done: `npm run lint && npm run build && npm test`, and `npm run test:ui` when a user flow or layout changed.

## Layout

- `src/api/`: `client.ts` (fetch wrapper, `ApiError`), `types.ts` (response shapes), `hooks.ts` (every TanStack Query hook).
- `src/components/`: `ui.tsx` (Button, Input, Select, MoneyInput, Field, Segmented, Card, states, `QueryView`), `Modal.tsx`, `confirm.ts`, `charts.tsx`, `AppLayout.tsx`.
- `src/features/<name>/`: one folder per page, plus the pieces only that page uses.
- `src/lib/`: `money.ts`, `date.ts`, `theme.ts`, `ThemeProvider.tsx`.
- `src/i18n/`: `index.ts` (setup, language detection, `setLanguage`), `locales/vi.ts` and `locales/en.ts` (every text the UI shows).

## Rules

**Business logic stays on the server**
- The API returns totals, percentages, budget status and due notifications. Do not recompute them here; format and display only.
- Amounts are integers. Show them with `formatMoney`, `formatSigned`, `formatCompact`, `formatPercent` from `lib/money.ts`. Collect them with `MoneyInput`, which reports an integer.
- Dates are `YYYY-MM-DD` strings end to end. Use `lib/date.ts`; do not pass them through `new Date()` for display.

**Text and languages**
- No user-facing text in components. Add the text to both `i18n/locales/vi.ts` and `en.ts` and read it with `useTranslation()` (`i18n.t` outside React). Keys are typed from `en.ts`, so a missing key fails `tsc`; `i18n/i18n.test.tsx` fails when the two files differ.
- Keys are grouped by feature (`budgets.deleteTitle`); words several features share live in `common`. Do not build sentences by joining strings: use `{{placeholders}}`, `count` for plurals (`_one` / `_other` in English, `_other` in Vietnamese) and `<Rich>` for a sentence with a bold part.
- A component that shows text must call `useTranslation()` itself, even when the text comes through `lib/` helpers; that is what re-renders it when the language changes. Text kept outside a component (option lists, zod messages) is stored as a key and translated when rendered.
- The first visit follows the browser language (`vi*` -> vi, `en*` -> en, anything else -> en). Only a choice made in the header or in Settings is saved (`localStorage.language`).
- Dates and numbers follow the language through `lib/date.ts` and `lib/money.ts`; the date patterns are in the locale files (`date.*`). The currency stays VND.
- The API is sent `Accept-Language`, and every query is refetched after a switch, because the server writes the notification and error text.
- A new language is a new file in `locales/` plus one line in each map at the top of `i18n/index.ts`.

**Server state**
- All server data goes through hooks in `api/hooks.ts`. Add a hook there instead of calling `api()` from a component.
- Mutations use `useApiMutation`, which refetches every active query on success. That is deliberate: a transaction changes the dashboard, budgets and notifications at once.
- Client state is local `useState`, the URL (`useSearchParams` for transaction filters) or `localStorage` (theme, last payment method). There is no global store.

**Every data view handles three states**
- Wrap query results in `<QueryView query={...} loading={<Skeleton/>}>`: it renders the skeleton, an error with a retry button, or the data.
- Render `<EmptyState>` with a next step when the data is an empty list.
- Report mutation failures with `toast.error(errorMessage(error))`.

**Components**
- Build on the primitives in `components/ui.tsx`. Styling uses the semantic tokens from `index.css` (`bg-surface`, `text-muted`, `border-line`, `text-income`, `text-expense`, `bg-accent`), never raw colours, so both themes keep working.
- Modals use `<Modal>` (native `<dialog>`). Confirm destructive actions with `useConfirm()`. Open the transaction form with `useTransactionDialog()`.
- Forms: the transaction form uses react-hook-form + zod; small forms use `useState` with errors shown after the first submit. Either way, wrap controls in `<Field>` so labels and error messages are connected.
- A file that exports a component must export only components (fast refresh). Hooks and contexts live in a sibling `.ts` file (`confirm.ts`, `theme.ts`, `TransactionDialog.ts`).
- TypeScript runs with `erasableSyntaxOnly` and `verbatimModuleSyntax`: no enums or parameter properties, and type-only imports use `import type`.

**Accessibility**
- Income and expense are distinguished by sign and icon as well as colour (`SignedAmount`). Budget status is written out as text (`BudgetRow`).
- Icon-only buttons use `IconButton` with a `label`. Choice chips and segmented controls are real radio inputs.
- Charts are `aria-hidden` and paired with the same data as text: a list next to the donut, a visually hidden table under the bar charts.

**Layout**
Three layouts, switched by Tailwind's default breakpoints. Write the phone layout first and add `md:` / `lg:` / `xl:` on top.

| Size | Range | Navigation | Dialogs | Notes |
|---|---|---|---|---|
| Phone | below `md` (768px) | Bottom bar (4 pages + a "more" sheet) and a floating add button | Bottom sheets with pinned actions | Filters behind a sheet; rows open a detail sheet instead of showing inline icons |
| Tablet | `md` to below `xl` | 96px icon rail | Centred panel | Two-column summary; cards go two-up from `lg` (1024px) |
| Desktop | `xl` (1280px) and up | 240px sidebar with groups and month balance | Centred panel | |

- No page may scroll sideways. `e2e/app.spec.ts` checks every page at 390, 430, 768, 1024, 1280, 1440 and 1920px wide; run it after any layout change, because a phone fix can break tablet.
- Touch targets on phones are at least 44px: `Button`, `IconButton`, `Input`, `Select`, chips and segmented options already are. Do not pass a smaller `size-*` to `IconButton`. The same Playwright file measures this.
- Form controls use `text-base` below `md`; iOS Safari zooms the page when a focused field has text under 16px.
- `Card` is a container (`@container`). When a card's inside should change with the card's own width rather than the screen's, use container variants (`@md:`), as the category donut does.
- Prefer CSS breakpoints. Use `useIsWide()` from `lib/useMediaQuery.ts` only where the two layouts have different structure (the transaction filters and row actions).
- Anything fixed to the bottom adds `env(safe-area-inset-bottom)`; `main` has bottom padding on phones so the bar and the add button never cover the last row. Use `dvh`, not `vh`.
- Grid and flex children that hold long text need `min-w-0`. Fixed widths on `Input`/`Select` go on a wrapper because the control itself is `w-full`. A visually hidden input inside a scrolling row needs a `relative` parent, or it widens the page.

**Design tokens**
- Colours: the semantic variables in `index.css` (`bg`, `surface`, `surface-2`, `line`, `fg`, `muted`, `accent`, `income`, `expense`, `warning`), each defined for light and dark.
- Spacing and type: Tailwind's scale. Page gutter `px-4` / `md:px-6`; card padding `p-4` / `md:p-5`; gaps between cards `gap-3` / `md:gap-4`; page title `text-xl` / `md:text-2xl`; body `text-sm` and `text-base`, nothing below `text-xs`.
- Radius: `rounded-xl` for controls and rows, `rounded-2xl` for cards, `rounded-t-3xl` for sheets, `rounded-full` for pills.
- Control height: 44px (`h-11`); compact 36px (`md:h-9`) only from `md` up.

**For the future React Native app**
- `TransactionItem`, `TransactionForm`, `BudgetRow`, `SummaryCard` (in `DashboardPage`), `CategoryIcon` and `SignedAmount` take plain data props and hold no fetching, so each maps to one native component. Data access stays in `api/hooks.ts` and formatting in `lib/`, both free of DOM APIs.

## Tests

- `lib/lib.test.ts`: formatting and date range helpers.
- `features/transactions/TransactionForm.test.tsx`: validation and the submitted payload, with `fetch` stubbed.
- `i18n/i18n.test.tsx`: both languages have the same keys, language detection, English formats.
- `../e2e/i18n.spec.ts`: detection per browser locale, switching without a reload, and the layout of every page and dialog in both languages. Runs after `app.spec.ts` and uses its data, so run the whole suite.
- `../e2e/app.spec.ts`: ordered browser flows on a freshly seeded database. Tests share data, so read the earlier tests before adding one. Locate elements by role and visible text.
