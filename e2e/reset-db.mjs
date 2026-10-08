// Removes the database used by the browser tests so every run starts from a fresh seed.
import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

for (const suffix of ['', '-journal']) {
  rmSync(fileURLToPath(new URL(`../backend/prisma/e2e.db${suffix}`, import.meta.url)), { force: true })
}
