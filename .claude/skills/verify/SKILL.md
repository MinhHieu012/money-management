---
name: verify
description: Check a change in this repo before calling it done, or launch the web or phone app to see it working. Use after editing core/, frontend/, mobile/ or e2e/, when asked to run, test, verify or screenshot the app, and before opening a PR.
---

# Verify a change

The Stop hook (`.claude/hooks/check-changed.mjs`) already lints and type-checks what changed. This skill adds the tests and the running app.

## What to run

Look at `git diff --name-only main...` plus uncommitted files, then run every row that matches.

| Changed | Run (from) |
|---|---|
| `core/` | `npm test` (root), then `npm run typecheck && npm run lint && npm test` (`mobile/`). Core feeds both apps. |
| `frontend/` | `npm run lint && npm run build && npm test` (`frontend/`) |
| A web user flow, layout, theme or text length | `npm run test:ui` (root) |
| `mobile/` | `npm run typecheck && npm run lint && npm test` (`mobile/`) |
| Mobile packages, `app.json`, `metro.config.js` | also `npx expo export --platform android --platform ios` (`mobile/`) |
| Kotlin in `mobile/modules/`, `expo-camera` config, native plugins | a native build: `npx expo run:android` (`mobile/`) on the emulator `pixel` |

## Notes

- Playwright starts its own Vite on 5174 with installed Chrome, one worker. The specs depend on each other (`app` -> `i18n` -> `themes` -> `transfer`): run the whole suite, not one file. Theme screenshots land in `test-results/themes/`.
- `core/src/api.test.ts` compares against recorded answers. A failure there means behaviour changed: find out why before touching `__fixtures__/backend-answers.json` (editing it asks the user).
- Jest in `mobile/` runs with `forceExit`; a hang warning after the last test is expected.
- Report failures with the failing output, not a summary of it.

## Seeing it run

- Web: `npm run dev` (root), http://localhost:5173. Check at a phone width (390px) and a desktop width.
- Phone: Expo Go crashes on this app. Start the emulator (Android SDK at `C:\Android\Sdk`, AVD `pixel`) and run `npx expo run:android` in `mobile/`. There is no iOS simulator on this machine.
- The phone app in a browser (`npm start`, then `w`) is only a convenience: bank notifications and the camera are missing there.
