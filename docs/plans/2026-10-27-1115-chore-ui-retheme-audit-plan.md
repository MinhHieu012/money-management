# UI retheme: audit and plan

Source: `docs/prompts/ui-retheme-agent.md`. Branch `feat/ui-retheme`.

## Starting point

- Baseline `npm test` (root): green.
- The web app already styles everything through tokens (`themes.css` → `index.css`). Raw colours left in components are data, not styling: category colours chosen by the user (`CategoriesPage` palette, `CategoryIcon`, the dots and bars of the statistics and the dashboard), the `#64748B` fallback for a budget without a category, and inline `width`/`left` percentages of progress bars. They stay.
- The phone app reads colours from `useTheme()`; the only literals are the same category palette and the black-on-white QR code in `PayQr.tsx`, which has to stay black on white so bank apps can scan it.
- `python3` is the Windows Store alias here; `python` (3.14) runs the skill's script. The `ui-ux-pro-max` skill is installed as a Claude Code plugin, not under `.claude/skills/`.

## Findings

Contrast was measured on every theme and mode, with translucent colours flattened the same way `lib/theme.test.tsx` does.

### P0: hard to use

1. **Form controls have no visible edge.** `line` is the border of inputs, selects and secondary buttons and is 1.24:1 (default light) to 2.07:1 (terminal light) against the field. WCAG 1.4.11 asks 3:1 for the boundary that identifies a control. Dividers use the same token and should stay quiet, so controls need their own token.
2. **Keyboard focus can hide under the sticky header and the phone bottom bar.** Nothing sets `scroll-padding`, so a field scrolled into view by Tab can land under the header (top) or the bottom bar (below `md`). WCAG 2.4.11.

### P1: should fix

3. **Default light theme, text on `surface-2`** (hovered rows, chips, tracks): `muted` 4.44, `income` 4.47, `warning` 4.48, all under 4.5. The theme test accepts 4.4 for `muted` there and does not check `income`/`warning` on that surface.
4. **Clickable things show the arrow cursor.** Tailwind v4 resets `button` to `cursor: default`; only 13 elements add `cursor-pointer`.
5. **Notification badge uses `text-[10px]`**, under the `text-xs` floor in `frontend/CLAUDE.md`.

### P2: polish (not planned)

- The generator's palette (blue primary, emerald CTA on navy) and fonts (Caveat / Quicksand) would replace the identity of the five themes the user picks between; see the design system decisions. Not adopted.

## Plan

| Batch | Change | Check |
|---|---|---|
| Design system | `design-system/moninote/MASTER.md` with the decisions | review |
| Tokens (web) | `field-line` token in every theme and mode (3:1 against field and card), mapped in `index.css`; default light `muted`/`income`/`warning` darkened to ≥4.5 on `surface-2`; theme test raised to AA on `surface-2` and extended to `field-line` | test red first, then green |
| Primitives (web) | `CONTROL` and the secondary button use `border-field-line`; `scroll-padding` for the sticky header and bottom bar; pointer cursor for enabled buttons, links, labels of choices and selects | lint, build, test, Playwright |
| Pages (web) | Badge `text-xs` | lint, build, test |
| Mobile | Same `fieldLine` colour per theme in `mobile/src/lib/theme.ts`; inputs and secondary buttons use it; same default light values | typecheck, lint, test |

No change to `core/`, API types, component structure or dependencies.
