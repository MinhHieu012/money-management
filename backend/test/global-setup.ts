import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';

export const TEST_DATABASE_URL = 'file:./test.db';

/** Starts every e2e run from an empty database built by the real migrations. */
export default function globalSetup() {
  const root = join(__dirname, '..');
  for (const suffix of ['', '-journal']) {
    rmSync(join(root, 'prisma', `test.db${suffix}`), { force: true });
  }
  execSync('npx prisma migrate deploy', {
    cwd: root,
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'pipe',
  });
}
