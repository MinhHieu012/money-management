---
name: mobile-parity
description: Bring a feature that exists in one app (web frontend/ or phone mobile/) to the other, keeping the same API, wording and behaviour. Use when asked to port, bring, mirror or match a screen or feature between the web app and the phone app.
---

# Bring a feature to the other app

Both apps are clients of the same `core/`. Porting a feature means a new screen on the same endpoints, not new logic. If the feature needs a number the API does not return, add it in `core/` (`core-endpoint` skill) rather than computing it in either app.

## Map the pieces

| | Web (`frontend/src/`) | Phone (`mobile/src/`) |
|---|---|---|
| Data | `api/hooks.ts` | `api/hooks.ts` (add the same hook) |
| Types | `api/types.ts` | re-exported, nothing to add |
| Text | `i18n/locales/{vi,en}.ts` | the same keys; phone-only text in `i18n/mobile.{en,vi}.ts` under `m.` |
| Rich text | `<Rich>` | `plain()` on sentences with `<b>` |
| Styling | semantic Tailwind tokens | `useTheme()` `c` and `r`, never literals |
| Dialog | `<Modal>` | `<Sheet>` |
| Confirm | `useConfirm()` | `useConfirm()` from `overlay.tsx` |
| Icons | lucide-react | add to `components/icons.ts`, import from there |
| Page | `features/<name>/` | screen in `app/` that only places a component from `components/` |
| Formatting | `lib/money.ts`, `lib/date.ts` | the copies with the same names: change both together |

## Each screen

- Three states: `QueryView` with a skeleton, `EmptyState` with a next step, `toast.error(errorMessage(error))` (or `<ErrorText>` inside a sheet).
- Icon-only buttons have a `label`; choices are `Segmented` / `Chip`; amounts show sign as well as colour (`SignedAmount`).
- Touch targets at least 44px, inputs 16px text.
- Accounts are optional: no account field until one exists.
- Phone: no optimistic updates and no retries; buttons take `loading`.

## Tests

Write the test against the real `core/`, like `mobile/src/components/*.test.tsx` or `frontend/src/features/*/*.test.tsx`: what shows, what a save sends, a refused save. Then the `verify` skill for both apps.
