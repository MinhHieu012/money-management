// PreToolUse hook for shell commands. Exit 2 blocks the command and shows the reason to Claude.
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export function check(raw, cwd, branch) {
  // Quoted text (commit messages, grep patterns) is not a command.
  const command = raw.replace(/"[^"]*"|'[^']*'/g, '""')
  const eas = /(^|[;&|]\s*|npx\s+(-y\s+)?)eas(-cli(@\S*)?)?(\s|$)/.test(command)
  if (eas && path.basename(cwd) !== 'mobile' && !/cd\s+["']?(\.\/)?mobile\b/.test(command)) {
    return 'Run eas from mobile/: run from the root, it writes config there that nothing reads.'
  }
  if (branch === 'main' && /\bgit\s+(commit|push)\b/.test(command)) {
    return 'You are on main. Work goes on a feat/, fix/, chore/ or docs/ branch and is merged by pull request.'
  }
  return null
}

function currentBranch(cwd) {
  try {
    return execFileSync('git', ['branch', '--show-current'], { cwd, encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let raw = ''
  for await (const chunk of process.stdin) raw += chunk
  const input = JSON.parse(raw)
  const command = input.tool_input?.command ?? ''
  const cwd = input.cwd ?? process.cwd()
  const reason = check(command, cwd, currentBranch(cwd))
  if (reason) {
    process.stderr.write(reason)
    process.exit(2)
  }
}
