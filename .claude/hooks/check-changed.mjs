// Stop hook: lint and type-check the parts of the repo that changed. Exit 2 sends the errors back to Claude.
// Tests and Playwright are slow and stay in the verify skill.
import { execSync } from 'node:child_process'

let raw = ''
for await (const chunk of process.stdin) raw += chunk
const input = JSON.parse(raw || '{}')
if (input.stop_hook_active) process.exit(0)

const root = input.cwd ?? process.cwd()
const run = (cmd, cwd = root) => execSync(cmd, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

let changed
try {
  changed = (run('git diff --name-only HEAD') + run('git ls-files --others --exclude-standard')).split('\n')
} catch {
  process.exit(0)
}
const touched = (dir) => changed.some((f) => f.startsWith(dir) && /\.(ts|tsx|js|mjs|json)$/.test(f))
const core = touched('core/')

const checks = []
if (core || touched('frontend/')) checks.push(['frontend', 'npm run lint && npx tsc -b'])
if (core || touched('mobile/')) checks.push(['mobile', 'npm run typecheck && npm run lint'])

for (const [dir, cmd] of checks) {
  try {
    run(cmd, `${root}/${dir}`)
  } catch (error) {
    const out = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim().split('\n').slice(-40).join('\n')
    process.stderr.write(`${dir}: \`${cmd}\` failed. Fix it before finishing.\n${out}`)
    process.exit(2)
  }
}
