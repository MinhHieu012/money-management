// Run with `node --test .claude/hooks/guard-bash.test.mjs`.
import assert from 'node:assert/strict'
import test from 'node:test'
import { check } from './guard-bash.mjs'

const root = 'E:/repo'
const mobile = 'E:/repo/mobile'

test('eas runs only from mobile/', () => {
  assert.ok(check('eas build -p android', root, 'feat/x'))
  assert.ok(check('npx eas build', root, 'feat/x'))
  assert.ok(check('npx eas-cli@latest build --platform android --profile preview', root, 'feat/x'))
  assert.equal(check('cd mobile && npx eas-cli@latest build --platform android', root, 'feat/x'), null)
  assert.equal(check('eas build -p android', mobile, 'feat/x'), null)
  assert.equal(check('cd mobile && eas build', root, 'feat/x'), null)
  assert.equal(check('npm run lint', root, 'feat/x'), null)
  assert.equal(check('git commit -m "Catch npx eas-cli in the guard"', root, 'feat/x'), null)
  assert.equal(check('grep -r overseas .', root, 'feat/x'), null)
})

test('no commit or push on main', () => {
  assert.ok(check('git commit -m "x"', root, 'main'))
  assert.ok(check('git push origin main', root, 'main'))
  assert.equal(check('git commit -m "x"', root, 'feat/x'), null)
  assert.equal(check('git status', root, 'main'), null)
  assert.equal(check('git checkout -b feat/x', root, 'main'), null)
})
