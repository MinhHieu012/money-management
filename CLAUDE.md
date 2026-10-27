# Money management

A personal money management app for one person per device, with no login and no server. `core/` is the app's API: plain TypeScript shaped like a REST service. The web app and the phone app both run it in their own process and call it through one `api()` function. Data stays on the device: IndexedDB on the web, SQLite on the phone. The only network calls go to fund NAVs (`api.fmarket.vn`), fund reports (`congcu.digiwealth.vn`) and VN-Index/VN30 closes (`kbbuddywts.kbsec.com.vn`, index codes and dates only). There are no env vars, `.env` files, Docker or CI.

Each part has its own CLAUDE.md with its rules. This file covers only what spans the repo.

## Layout

- `core/`: the API. No `package.json`; both apps import `core/src` directly. See `core/CLAUDE.md`.
- `frontend/`: the web app (React, Vite, Tailwind), an npm workspace of the root. See `frontend/CLAUDE.md`.
- `mobile/`: the phone app (Expo, React Native). A standalone npm project, not a workspace. It reaches `core/src` and the web app's locales through Metro `watchFolders`, and re-exports the web app's response types from `frontend/src/api/types.ts`. See `mobile/CLAUDE.md`.
- `e2e/`: Playwright specs for the web app.
- `docs/plans/`: plans, named `YYYY-MM-DD-HHMM-<type>-<slug>-plan.md`. Mockups and prompts are in `docs/prompts/` and `docs/screenshots/`.
- `legacy/` (personal data from the old backend) and `test-results/` are gitignored.

## Commands

Requires Node.js 22 or later. Run these from the root unless noted.

- `npm install`, then `npm run dev`: web app on http://localhost:5173.
- `npm test`: Vitest for `frontend/` and `core/`. `npm run lint`: oxlint for the web app.
- `npm run test:ui`: Playwright. It starts its own Vite on port 5174 (`--strictPort`) and uses installed Chrome (`channel: 'chrome'`). Tests run on one worker and depend on each other.
- `npm run mobile`, or `cd mobile && npm start`. To check: in `mobile/`, run `npm run typecheck && npm run lint && npm test`.

A change to `core/` affects both apps. Run the root `npm test` and also the mobile checks.

## Rules across the apps

- API response types are defined once, in `frontend/src/api/types.ts`. Don't redeclare them in `mobile/`.

## Gotchas

- Expo and EAS read only `mobile/app.json` and `mobile/eas.json`. Run `eas` commands from `mobile/`; run from the root, they write config there that nothing reads.
- The Android package is `com.hieucoconut02.moneymanagement`. Changing it makes Android treat the app as a new one: installed copies can't update and their data has to move through a backup.
- The Android release keystore (`mobile/*.jks`) is gitignored and must never be committed. Losing it means users can't update the app in place.
- `mobile/android/` is generated and gitignored.

## Claude tooling

`.claude/` holds the project's skills (`verify`, `core-endpoint`, `data-shape-change`, `mobile-parity`, `android-release`), the `rules-reviewer` agent and two hooks:
- `hooks/guard-bash.mjs` refuses `eas` outside `mobile/` and `git commit`/`push` on `main` (tests: `node --test .claude/hooks/guard-bash.test.mjs`).
- `hooks/check-changed.mjs` runs lint and type-check for the changed parts when Claude stops.

Before calling a code change done, run the `verify` skill. Before committing a change to `core/`, `frontend/` or `mobile/`, or opening a PR, run the `rules-reviewer` agent on the branch and fix what it finds; this standing instruction counts as the user asking for it.

`settings.json` keeps Claude out of `legacy/`, the keystore and `mobile/android/`, and asks before `backend-answers.json` is edited.

## Git

- Commit subjects are plain, sentence-case imperative sentences with no type prefix, e.g. "Keep JetBrains IDE settings out of git".
- Work goes on a branch (`feat/`, `fix/`, `chore/`, `docs/`) and is merged into `main` by pull request.
