---
name: data-shape-change
description: Change what the app stores - a new kind of record, a new or renamed field, a changed meaning - with the schema upgrade and the backup format kept in step. Use whenever `Data` in core/src/store.ts or a record inside it changes.
---

# Change the stored data shape

A mistake here loses or corrupts a person's records on their device, and a backup is their only other copy. Do every step.

## Steps

1. **`core/src/store.ts`**
   - Change `Data` and the record interface.
   - Bump `schema` (both places it is written) and add the upgrade for the previous schema in `load()`.
   - Extend the doc comment that lists what each older schema lacked.
   - Update the first-start seed if new data needs a starting value.
2. **`core/src/lib/backup-format.ts`**
   - The record interface and its entry in `FIELDS` (unknown fields are refused, so a field missing here makes every new backup unreadable).
   - Bump `BACKUP_VERSION` and add the upgrade step for older files in the versioning list at the top of the file.
3. **`core/src/backup.ts`**: `exportBackup`, the plans, and `apply`.
4. **Excel** (`core/src/excel.ts`): only if the field is something a person sees on a transaction. Excel files without accounts must stay without an account column.
5. **Response types** in `frontend/src/api/types.ts` when the field is returned.

## Tests

- A save at the previous schema loads and upgrades correctly.
- A backup at the previous `BACKUP_VERSION` restores and upgrades.
- A new backup round-trips: export, restore, same data.
- A backup with an unknown field is refused, with the reason.
- Then the `verify` skill, including `npm run test:ui` (its `transfer.spec.ts` backs up, restores and checks every page).

## Do not

- Repair or default an invalid value during a restore or import. Report it with its row or index.
- Reuse ids. `nextId` stays ahead of every id a restore brings.
- Put fund portfolio reports or bank notifications in `Data`: they live beside it, outside the backup.
