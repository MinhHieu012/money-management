---
name: android-release
description: Build or ship a release of the Android app with EAS.
disable-model-invocation: true
---

# Android release

Every command runs from `mobile/`. Run from the root, `eas` writes config that nothing reads (the Bash guard blocks it).

## Before building

1. On a branch with a clean tree; `main` is updated through a PR.
2. The `verify` skill's mobile row, plus `npx expo export --platform android --platform ios` and `npx expo-doctor`.
3. Bump `version` in `mobile/app.json` (and `mobile/package.json`) when the person sees new behaviour.
4. Do not touch:
   - `android.package` (`com.hieucoconut02.moneymanagement`). A new package is a new app: installed copies cannot update and their data has to move through a backup.
   - `versionCode`. `eas.json` sets `appVersionSource: "remote"` and production `autoIncrement`; EAS owns it.

## Build

An EAS build uploads the project and uses the account's build quota: show the person the exact command and wait for a yes before running it.

- Test build on the device: `npx eas-cli@latest build --platform android --profile preview`.
- Store build: `npx eas-cli@latest build --platform android --profile production`, then `npx eas-cli@latest submit --platform android --profile production` only when the person asks.
- A dev client for the emulator: `npx expo run:android` (no EAS needed).

## Keystore

The release keystore is `mobile/*.jks`. It is gitignored, Claude may not read it, and `git add -f` is blocked. Losing it means no update can ever be installed over the current app. Before the first store release, remind the person to keep a copy (and its passwords) somewhere off this machine, and check with `npx eas-cli@latest credentials` that EAS holds the same one.
