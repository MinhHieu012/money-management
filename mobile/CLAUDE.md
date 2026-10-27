# Mobile (React Native + Expo)

The Android and iOS app for money management. There is no server: its API is `core/`, which runs on the phone and keeps the data in SQLite on the device. The only network requests are for funds, over HTTPS with the global `fetch`: their NAVs and NAV history from Fmarket, sending only the fund codes (`core/src/lib/fmarket.ts`), their public portfolio reports from `congcu.digiwealth.vn`, sending nothing (`core/src/lib/digiwealth.ts`), and VN-Index and VN30 closes from KBS, sending only the index codes and dates (`core/src/lib/kbs.ts`). Same rules and wording as the web app; the UI is in Vietnamese and English, code and comments are English.

This is a standalone npm project, not one of the root workspaces: it has its own `package-lock.json` because Expo pins its own React version. Run every command from `mobile/`.

## Expo changes between SDKs

APIs move, get renamed or are removed in every SDK release (in SDK 57: `Tabs` comes from `expo-router/js-tabs`, `expo-file-system` is the `File`/`Paths` API, the date picker takes `onValueChange`). Before using an Expo, EAS or React Native API, check the typings in `node_modules` or the versioned docs at `https://docs.expo.dev/versions/v57.0.0/`; do not write them from memory. Add packages with `npx expo install <package>`, which picks the version that matches the SDK.

## Commands

| Command | Purpose |
|---|---|
| `npm start` | Metro and the QR code; `a` Android, `i` iOS, `w` browser |
| `npm run typecheck` | `tsc --noEmit`, including translation keys |
| `npm run lint` | ESLint (`eslint-config-expo`) |
| `npm test` | jest-expo + Testing Library (`src/**/*.test.{ts,tsx}`) |
| `npx expo export --platform android --platform ios` | Metro bundle for both platforms |
| `npx expo-doctor` | Dependency and config check |

Before calling a change done: `npm run typecheck && npm run lint && npm test`, and the export when dependencies, `app.json` or `metro.config.js` changed.

## Layout

- `src/app/`: screens (Expo Router). `(tabs)/` holds the tabs: Dashboard, Transactions, the round add button in the middle (`add`, a tab bar button that opens `/transaction`), Statistics and Assets (accounts, goals, funds). The other files are screens pushed on the stack; `more` (tools and settings) opens from the ⋯ in every tab's header, `budgets` from the dashboard. Only screens live here.
- `src/api/`: `client.ts` (`api()`, `ApiError`), `local.ts` (`core/` on top of the phone's storage), `hooks.ts` (every TanStack Query hook), `types.ts` (re-exports the web app's types).
- `src/components/`: `ui.tsx` (primitives), `overlay.tsx` (`Sheet`, `useConfirm`, `useToast`), `DateField.tsx` / `.web.tsx`, `charts.tsx`, `finance.tsx` (rows several screens share), `TransactionForm.tsx`, `Goals.tsx` (savings goals: the list, one goal and their forms; `app/goals.tsx` and `app/goal.tsx` only place them), `Accounts.tsx` (accounts, transfers and their forms; `app/accounts.tsx` only places it), `FundAllocation.tsx` (what the money in funds is invested in, and one fund's portfolio), `FundInsights.tsx` (the fund insights: price against the indexes, the month's activity, sectors, holdings and metrics; `app/fund-insights.tsx` only places it), `Insights.tsx` (the Habits and Assets groups of the Statistics screen), `PayQr.tsx` (the QR payment scanner and its form; `app/pay-qr.tsx` only places it), `icons.ts` (every icon the app uses; add a new one there and import it from there, because importing `lucide-react-native` directly bundles all its icons).
- `src/lib/`: `money.ts`, `date.ts`, `theme.ts` + `ThemeProvider.tsx`, `storage.ts` (device preferences), `persistence.ts` / `.web.ts` (where the on-device API keeps the data, and the fund portfolio reports, NAV histories and index closes next to it, outside the data and the backup), `files.ts` (pick, save and share), `notifications.ts` (local notifications), `text.ts`, `bankApps.ts` (the bank apps a QR payment opens and their VietQR links).
- `src/i18n/`: setup and `mobile.en.ts` / `mobile.vi.ts`.
- `modules/bank-notifications/`: a local Expo module (Kotlin, Android only), picked up by autolinking. A `NotificationListenerService` keeps the notifications of the bank apps the user chose in its own SQLite file; `lib/bankNotifications.ts` is the only JavaScript that talks to it.

## Rules

**Business logic stays behind the API**
- The API returns totals, percentages, budget status and due notifications. Never recompute them here; format and display only.
- The API is `../core`, running in the app. `client.ts` is the only door to it; everything above is written as a client of an API and must stay that way. A new rule or endpoint goes in `core/`, not in a screen or hook.
- Amounts are integers. Show them with `lib/money.ts`; collect them with `MoneyInput`, which reports an integer.
- Dates are `YYYY-MM-DD` strings and times `HH:mm`, end to end. Use `lib/date.ts`; `toLocalDate` / `today(d)` / `nowTime(d)` are the only bridge to the `Date` a native picker needs.

**Shared with the web app**
- `api/types.ts` is `export type *` from `frontend/src/api/types.ts`. Add response shapes there. Type-only: a runtime import from `frontend/` would pull browser code into the bundle.
- The translations are the web's `frontend/src/i18n/locales/{vi,en}.ts`, loaded as plain data (`metro.config.js` lets Metro read that one folder). Text only this app shows goes in `i18n/mobile.{en,vi}.ts` under the `m.` prefix, in both files. Shared sentences mark emphasis with `<b>`; pass them through `plain()`.
- `core/src` is bundled into the app; `metro.config.js` lets Metro read it. That code may not import a package or a Node module.
- `lib/money.ts` and `lib/date.ts` are copies of the web's (the originals import the browser's i18n setup). Change both together.

**Server state**
- All server data goes through hooks in `api/hooks.ts`; no `api()` calls in components.
- Mutations use `useApiMutation`, which refetches every mounted query on success. Nothing is updated optimistically: the UI changes only after the write has been saved.
- Nothing is retried automatically (a repeated write could save a transaction twice) and buttons take `loading`, which also blocks a second press.
- Every failure is an `ApiError` with a `kind`: `http` for a request the API refused (it carries the status and the reason), `storage` when the data on the phone could not be read or saved. Show it with `errorMessage()`.
- Files: `api()` takes a `file` (a `PickedFile` from `pickFile()`), `apiDownload()` returns bytes for `saveFile()`. An import or restore is always preview first, then the same file again to confirm; the API decides what is valid.

**Every data view handles three states**
- Wrap query results in `<QueryView query={...} loading={<ListSkeleton/>}>`: skeleton, error with retry, or data.
- Render `<EmptyState>` with a next step for an empty list.
- Report a failed mutation with `toast.error(errorMessage(error))`, or with `<ErrorText>` inside a sheet so the form stays visible.

**Client state** is local `useState` or `lib/storage.ts` (language, design theme, colour mode, last payment method, device notifications). Preferences are loaded once before the first render and read synchronously afterwards. Nothing sensitive is stored; a token would go in secure storage, not here.

**The data on the phone** is owned by `core/` and stored through `lib/persistence.ts` (one value in SQLite, replaced on every write). Nothing else reads or writes it. A load that fails is an error, never "no data": treating it as empty would write the defaults over what is there. Uninstalling the app deletes the data, which Settings says; a backup file is the only copy that leaves the phone.

**Components**
- Build on `components/ui.tsx`. Colours and radii come from `useTheme()` (`c`, `r`), never literals, so all five themes and both colour modes keep working. Spacing and control sizes do not change with the theme.
- Dialogs are `<Sheet>` (bottom sheet); destructive actions go through `useConfirm()`. These and toasts are drawn in one layer above the navigator (`OverlayHost`), not in native modals, so they can stack. Sheet content is rendered outside the screen that declares it: navigate from inside it with the `router` object, not with hooks that need the navigation context.
- The transaction form is a screen (`/transaction`), opened with `router.push`; `id` edits, other params prefill.
- Dates and times use `<DateField>`, which opens the system picker.
- Touch targets are at least 44px; text inputs use 16px text.

**Accessibility**
- Icon-only buttons are `IconButton` with a `label`. Choices use `Segmented`, `Chip` / `Chips`, which set the radio or checkbox role and state.
- Income and expense differ by sign as well as colour (`SignedAmount`); budget status is written out (`BudgetRow`).
- Charts: bars are buttons labelled with their amounts and the selected bar is written out above the chart; the donut is decorative next to `CategoryStatList`.
- Animations check the system's reduce-motion setting (`Appear` in `overlay.tsx`).

**Platform**
- The app needs no network permission beyond what Expo adds. Its only requests read fund NAVs from Fmarket (HTTPS, fund codes only), fund portfolio reports from `congcu.digiwealth.vn` (HTTPS, nothing sent) and VN-Index/VN30 closes from KBS (HTTPS, index codes and dates only); do not add others: there is no server to call. `app.json` therefore allows no cleartext traffic.
- No `ios/` or `android/` folders are checked in; native settings go in `app.json` and config plugins.
- Web (`npm start`, then `w`) is a development convenience for checking flows in a browser, not a product: the web app is `frontend/`. Keep platform differences in `.web.tsx` files or behind `Platform.OS` in `lib/`.
- Bank notifications (`/bank-notifications`, Android only): the native service writes to its inbox with the app closed, so it never calls into JavaScript. The inbox is not part of the money data: it lives in Android's no-backup directory, outside `core/` and outside the backup file, and a notification becomes data only when the user saves it through `POST /transactions/bulk`. Reading a notification into a draft is `core/`'s job (`POST /bank-notifications/preview`). A change to the Kotlin code needs a new native build (`npx expo run:android`); Jest and the browser run without the module, where `BANK_NOTIFICATIONS_SUPPORTED` is false.
- QR payments (`/pay-qr`): `expo-camera` reads the code (a new native build is needed after changing its config), `core/` reads it (`POST /payment-qr/preview`), and the transaction form records it. No bank app opens a filled-in transfer from a link (VietQR's `dl.vietqr.io` drops every parameter on Android), but every one scans a QR image from the photos. So Transfer asks `core/` to rebuild the code for the form's amount (`POST /payment-qr/transfer`), draws it off screen with `react-native-qrcode-svg`, saves it with `lib/files.ts` `savePhoto` (`expo-media-library`, add-only permission), then opens the bank app by its own scheme (`lib/bankApps.ts`). Nothing about the payment leaves the phone. The bank app never reports back, so the expense is saved only after the person comes back and confirms (when the app has not left the screen within a few seconds, the link opened nothing and the form says so instead of waiting); a save refused after that is retried without opening the bank app again, and until it is saved the screen asks before letting the person leave. The default bank app and account are preferences in `lib/storage.ts` (`qrBankApp`, `qrAccountId`), not money data.
- Local notifications are scheduled by the phone from the reminders, each time they change and each time the app opens (`lib/notifications.ts`). There is no push.

## Tests

- `lib/lib.test.ts`: money and date formatting in both languages, plural forms, API address rules, file checks, notification triggers.
- `api/client.test.ts`: `api()` on the real `core/` with the store replaced by memory: first-start data, writes, totals, refused requests, the backup file, a failed save.
- `components/TransactionForm.test.tsx`: the validation schema, and the form on the real `core/`: what gets saved, the refetch after a save and a refused save.
- `components/Accounts.test.tsx`: accounts on the real `core/`: the first account, a transfer and a refused one, deleting, and the transaction and contribution forms choosing an account.
- `components/Goals.test.tsx`: savings goals on the real `core/`: creating a goal, a refused name, contributions moving the progress, deleting.
- `components/BankDrafts.test.tsx`: the bank notification drafts on the real `core/`, with the phone's inbox replaced: what is selected by default, assigning a category, a refused save, the rows leaving the inbox after a save, discarding.
- `components/PayQr.test.tsx`: the QR payment flow on the real `core/`, with the camera, `Linking` and `AppState` replaced: what a code fills in, saving only after the confirmation, a refused or unreadable code, entering by hand, the content sent to the bank, a refused save retried without paying again.
- `components/Insights.test.tsx`: the Habits and Assets groups of Statistics on the real `core/`: the daily average and busiest day, no expenses, the assets without accounts.
- `jest.setup.ts` replaces the native modules Jest cannot load.
- Jest runs with `forceExit`: something in the Expo test environment keeps the process alive after the last test.
- There is no on-device E2E suite yet. Flows were checked by hand in the browser build (`npm start`, then `w`).
