# Frontend (React + Vite + Tailwind)

The web app for money management. There is no server: the app's API is `core/`, which runs in the browser and keeps the data in IndexedDB. The UI is in Vietnamese and English (i18next); code and comments are English.

## Commands

Run from `frontend/` (or add `-w frontend` from the repo root).

| Command | Purpose |
|---|---|
| `npm run dev` | Vite on `:5173` |
| `npm run build` | `tsc -b` then `vite build`: static files, nothing else to deploy |
| `npm run lint` | oxlint |
| `npm test` | Vitest + Testing Library (`src/**/*.test.{ts,tsx}`), and the tests of `../core` |
| `npm run test:ui` (repo root) | Playwright flows in `../e2e`, on their own Vite server, starting from the data of a first start |

Before calling a change done: `npm run lint && npm run build && npm test`, and `npm run test:ui` when a user flow or layout changed.

## Layout

- `src/api/`: `client.ts` (`api()`, `ApiError`), `local.ts` (`core/` on top of IndexedDB), `types.ts` (response shapes), `hooks.ts` (every TanStack Query hook).
- `src/components/`: `ui.tsx` (Button, Input, Select, MoneyInput, Field, Segmented, Card, states, `QueryView`), `Modal.tsx`, `confirm.ts`, `charts.tsx`, `AppLayout.tsx`.
- `src/features/<name>/`: one folder per page, plus the pieces only that page uses.
- `src/features/data/`: Excel import/export and backup/restore, shown inside Settings (`DataManagement`); the transactions page reuses `useSaveDownload` for its export button.
- `src/lib/`: `money.ts`, `date.ts`, `theme.ts` (theme registry, `useTheme`), `ThemeProvider.tsx`, `download.ts` (hands a blob to the browser to save).
- `src/themes.css`: the design tokens of every theme, light and dark. `src/index.css` maps them to Tailwind utilities.
- `src/i18n/`: `index.ts` (setup, language detection, `setLanguage`), `locales/vi.ts` and `locales/en.ts` (every text the UI shows).

## Rules

**Business logic stays behind the API**
- The API returns totals, percentages, budget status and due notifications. Do not recompute them here; format and display only.
- The API is `../core`, running in the page. `client.ts` is the only door to it and `local.ts` the only file that knows where the data is stored; everything above them is written as a client of an API and must stay that way. A new rule or endpoint goes in `core/`, not in a component or hook.
- Accounts are optional: until the user creates one, no screen shows an account field (the API then answers without `account`). Balances per account and the refusal to go below zero come from the API; a refused write is shown with `errorMessage()` like any other.
- The data is one IndexedDB record (`local.ts`). Clearing site data deletes it, which Settings says; do not keep other copies of the data in `localStorage`. The fund portfolio reports (`holdingsStore`), the index closes (`indexHistoryStore`) and each fund's NAV history (`navHistoryStore(code)`) are further records in the same store, outside the data and the backup.
- Amounts are integers. Show them with `formatMoney`, `formatSigned`, `formatCompact`, `formatPercent` from `lib/money.ts`. Collect them with `MoneyInput`, which reports an integer.
- Dates are `YYYY-MM-DD` strings end to end. Use `lib/date.ts`; do not pass them through `new Date()` for display.

**Text and languages**
- No user-facing text in components. Add the text to both `i18n/locales/vi.ts` and `en.ts` and read it with `useTranslation()` (`i18n.t` outside React). Keys are typed from `en.ts`, so a missing key fails `tsc`; `i18n/i18n.test.tsx` fails when the two files differ.
- Keys are grouped by feature (`budgets.deleteTitle`); words several features share live in `common`. Do not build sentences by joining strings: use `{{placeholders}}`, `count` for plurals (`_one` / `_other` in English, `_other` in Vietnamese) and `<Rich>` for a sentence with a bold part.
- A component that shows text must call `useTranslation()` itself, even when the text comes through `lib/` helpers; that is what re-renders it when the language changes. Text kept outside a component (option lists, zod messages) is stored as a key and translated when rendered.
- The first visit follows the browser language (`vi*` -> vi, `en*` -> en, anything else -> en). Only a choice made in the header or in Settings is saved (`localStorage.language`).
- Dates and numbers follow the language through `lib/date.ts` and `lib/money.ts`; the date patterns are in the locale files (`date.*`). The currency stays VND.
- The API is told the interface language with every request, and every query is refetched after a switch, because the API writes the notification and error text.
- A new language is a new file in `locales/` plus one line in each map at the top of `i18n/index.ts`.

**Server state**
- All server data goes through hooks in `api/hooks.ts`. Add a hook there instead of calling `api()` from a component.
- Mutations use `useApiMutation`, which refetches every active query on success. That is deliberate: a transaction changes the dashboard, budgets and notifications at once.
- Files: `api()` takes a `file` and `apiDownload()` returns a blob with the name the API chose. Checking a file and deciding what to import or restore is the API's job; the dialogs in `features/data/` pass the file in for a preview, show what comes back, and pass it in again to confirm.
- Client state is local `useState`, the URL (`useSearchParams` for transaction filters) or `localStorage` (design theme, colour mode, language, last payment method). There is no global store.

**Every data view handles three states**
- Wrap query results in `<QueryView query={...} loading={<Skeleton/>}>`: it renders the skeleton, an error with a retry button, or the data.
- Render `<EmptyState>` with a next step when the data is an empty list.
- Report mutation failures with `toast.error(errorMessage(error))`.

**Components**
- Build on the primitives in `components/ui.tsx`. Styling uses the semantic tokens (`bg-surface`, `text-muted`, `border-line`, `text-income`, `text-expense`, `bg-accent`), never raw colours, shadows or fonts, so every theme and both colour modes keep working. See **Themes** below.
- Modals use `<Modal>` (native `<dialog>`). Confirm destructive actions with `useConfirm()`. Open the transaction form with `useTransactionDialog()`.
- Forms: the transaction form uses react-hook-form + zod; small forms use `useState` with errors shown after the first submit. Either way, wrap controls in `<Field>` so labels and error messages are connected.
- A file that exports a component must export only components (fast refresh). Hooks and contexts live in a sibling `.ts` file (`confirm.ts`, `theme.ts`, `TransactionDialog.ts`).
- TypeScript runs with `erasableSyntaxOnly` and `verbatimModuleSyntax`: no enums or parameter properties, and type-only imports use `import type`.

**Accessibility**
- Income and expense are distinguished by sign and icon as well as colour (`SignedAmount`). Budget status is written out as text (`BudgetRow`).
- Icon-only buttons use `IconButton` with a `label`. Choice chips and segmented controls are real radio inputs.
- Charts are `aria-hidden` and paired with the same data as text: a list next to the donut, a visually hidden table under the bar and line charts. A wide hidden table goes inside a `sr-only` box, not on the table itself: a table cannot shrink to 1px and widens the page.
- Category icons are lucide icons stored by name in the category's `icon`. The names are `CATEGORY_ICON_NAMES` in `core/src/lib/constants.ts`; `lib/categoryIcons.ts` maps every one of them, and `tsc` fails when one is missing. An older emoji there is still shown. Where only text fits (an `<option>`, a sentence) use `categoryText()`.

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
- Prefer CSS breakpoints. Use `useIsWide()` from `lib/useMediaQuery.ts` only where the two layouts have different structure (the row actions of the transaction list).
- Anything fixed to the bottom adds `env(safe-area-inset-bottom)`; `main` has bottom padding on phones so the bar and the add button never cover the last row. Use `dvh`, not `vh`.
- Grid and flex children that hold long text need `min-w-0`. Fixed widths on `Input`/`Select` go on a wrapper because the control itself is `w-full`. A visually hidden input inside a scrolling row needs a `relative` parent, or it widens the page.

**Themes**

Two independent choices, both held by `ThemeProvider` and read with `useTheme()`; no component keeps its own copy.

| | Values | On `<html>` | `localStorage` |
|---|---|---|---|
| Design theme | `default`, `terminal`, `minimal`, `glass`, `soft` (`THEMES` in `lib/theme.ts`) | `data-theme="<id>"` | `uiTheme` |
| Colour mode | `light`, `dark`, `system` | the `dark` class | `theme` (the key predates design themes) |

- Every theme has both colour modes. `index.html` applies both before first paint. A saved theme id the app does not know shows the default and is not overwritten; blocked storage means the choice lasts for the session.
- A theme changes presentation only: tokens in `themes.css`, nothing else. It must not touch layout metrics (spacing, control heights, breakpoints), data, routes or requests. That is why the responsive rules above hold in every theme.
- Do not write theme-specific code in components (`theme === 'glass' ? ...`). If a theme needs something to look different, add a token to the default block in `themes.css`, override it in that theme, and use it through a utility in `index.css`.
- To add a theme: an entry in `THEMES`, a light and a dark block in `themes.css` (every colour, as hex), and its name and description in both locale files (`settings.themeName`, `settings.themeDescription`). `tsc` fails on a missing translation; `lib/theme.test.tsx` fails on a missing or unreadable colour.
- Libraries: Recharts takes colours as `var(--token)` strings and the bar radius from `THEMES[id].chart`; sonner's CSS variables are pointed at the tokens in `App.tsx`.

**Design tokens**
- Colours (`themes.css`, each defined per theme for light and dark): `bg` page, `surface` cards and navigation, `surface-2` hover, chips and tracks, `pop` menus, dialogs and tooltips, `field` inputs and secondary buttons, `line` dividers and the borders of menus and dialogs, `field-line` the border of form controls and secondary buttons (3:1 against the field), `card-line` borders of cards, `fg`, `muted`, `accent` / `accent-fg` (the accent fills blocks under `accent-fg` text; it is never a thin line on its own), `accent-edge` (1px edge of the primary button and the add button, 3:1 against the page), `income`, `expense` / `on-expense`, `warning`, `ring` focus outline, `scrim` behind dialogs, `shade` shadow colour.
- Surfaces: a card-like container uses the `panel` utility plus a border width (`panel rounded-2xl border`); it sets the surface, card border, card shadow and backdrop blur together. Menus and dialogs use `bg-pop shadow-pop border-line`. Controls use `bg-field border-field-line`.
- Elevation: `shadow-control` (selected segment), `shadow-card` (via `panel`), `shadow-float` (floating add button), `shadow-pop` (menus, dialogs). Not Tailwind's `shadow-sm`/`-lg`/`-xl`, which ignore the theme.
- Radius: `rounded-lg` for small inner parts, `rounded-xl` for controls and rows, `rounded-2xl` for cards, `rounded-t-3xl` for sheets, `rounded-pill` for pills, dots and progress bars. Each maps to a theme token (`--r-*`); `rounded-full` does not follow the theme.
- Type: one family per theme (`--font-body`, the `font-sans` utility). Numbers use `.tabular`.
- Decorations: `deco-title` on page titles and `deco-heading` on card titles draw a theme's prefix through `::before` (the Terminal prompt). They are CSS-only and hidden from assistive tech.
- Spacing and type scale: Tailwind's, the same in every theme. Page gutter `px-4` / `md:px-6`; card padding `p-4` / `md:p-5`; gaps between cards `gap-3` / `md:gap-4`; page title `text-xl` / `md:text-2xl`; body `text-sm` and `text-base`, nothing below `text-xs`.
- Control height: 44px (`h-11`); compact 36px (`md:h-9`) only from `md` up.

**For the future React Native app**
- `TransactionItem`, `TransactionForm`, `BudgetRow`, `SummaryCard` (in `DashboardPage`), `CategoryIcon` and `SignedAmount` take plain data props and hold no fetching, so each maps to one native component. Data access stays in `api/hooks.ts` and formatting in `lib/`, both free of DOM APIs.

## Tests

- `lib/lib.test.ts`: formatting and date range helpers.
- `features/transactions/TransactionForm.test.tsx`: validation and what gets saved, against the real API on an in-memory IndexedDB (`fake-indexeddb`); each test starts from an empty browser.
- `features/statistics/StatisticsPage.test.tsx`: the Statistics page on the real API: the savings rate, a category opening the transactions, the Habits and Assets groups.
- `i18n/i18n.test.tsx`: both languages have the same keys, language detection, English formats.
- `lib/theme.test.tsx`: every theme in `themes.css` defines every colour for both modes with readable contrast (WCAG AA for text on every surface, 3:1 for the focus ring, the accent edge and control borders); the provider restores, falls back and survives blocked storage.
- `../e2e/themes.spec.ts`: the picker in Settings, persistence, the money flows in each theme, and the layout of every page and dialog in each theme at every supported size. Runs after `i18n.spec.ts` and uses the data of `app.spec.ts`. It also writes screenshots of every theme to `test-results/themes/` to look at.
- `../e2e/i18n.spec.ts`: detection per browser locale, switching without a reload, and the layout of every page and dialog in both languages. Runs after `app.spec.ts` and uses its data, so run the whole suite.
- `../e2e/transfer.spec.ts`: backup, change, restore and check every page; refused files; Excel import with preview and export. Runs last because it replaces the data.
- The Playwright suites import `test` from `../e2e/fixtures.ts`, which carries the app's saved data (IndexedDB) from one test's browser profile to the next; a test that needs its own profile uses `openProfile`. Steps that set up or inspect data without the screens call the app's API inside the page with `api()` / `backupNow()` from `../e2e/helpers.ts`.
- `../e2e/app.spec.ts`: ordered browser flows, starting from the data of a first start. Tests share data, so read the earlier tests before adding one. Locate elements by role and visible text.
