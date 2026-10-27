import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import css from '../themes.css?raw'
import type { ThemeId } from './theme'
import { THEME_IDS, useTheme } from './theme'
import { ThemeProvider } from './ThemeProvider'

// ---- The tokens in themes.css ------------------------------------------------

const COLORS = [
  'bg', 'surface', 'surface-2', 'pop', 'field', 'line', 'field-line', 'card-line', 'fg', 'muted', 'accent', 'accent-fg', 'accent-edge',
  'income', 'expense', 'on-expense', 'warning', 'ring', 'scrim', 'shade',
].map((name) => `--${name}`)

type Tokens = Record<string, string>

/** The declarations of every top-level rule, by selector. The fallbacks inside @supports and @media are left out. */
function topLevelRules(source: string) {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = new Map<string, Tokens>()
  let start = 0
  for (let open = text.indexOf('{'); open >= 0; open = text.indexOf('{', start)) {
    let end = open + 1
    for (let depth = 1; depth > 0; end++) depth += text[end] === '{' ? 1 : text[end] === '}' ? -1 : 0
    const selector = text.slice(start, open).trim().replace(/\s+/g, ' ')
    const declarations = [...text.slice(open + 1, end - 1).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)]
    if (!selector.startsWith('@')) rules.set(selector, Object.fromEntries(declarations.map((match) => [match[1], match[2].trim()])))
    start = end
  }
  return rules
}

const rules = topLevelRules(css)
const light = (id: ThemeId) => rules.get(id === 'default' ? ':root, [data-theme]' : `[data-theme='${id}']`)
const dark = (id: ThemeId) =>
  rules.get(id === 'default' ? '.dark, .dark [data-theme]' : `.dark[data-theme='${id}'], .dark [data-theme='${id}']`)

type Rgba = [number, number, number, number]

function parseHex(hex: string): Rgba {
  const digits = hex.slice(1)
  const channel = (index: number) => parseInt(digits.slice(index * 2, index * 2 + 2), 16)
  return [channel(0), channel(1), channel(2), digits.length === 8 ? channel(3) / 255 : 1]
}

/** `top` painted over an opaque `bottom`. */
const over = (top: Rgba, bottom: Rgba): Rgba => [
  top[0] * top[3] + bottom[0] * (1 - top[3]),
  top[1] * top[3] + bottom[1] * (1 - top[3]),
  top[2] * top[3] + bottom[2] * (1 - top[3]),
  1,
]

function luminance([r, g, b]: Rgba) {
  const linear = (value: number) => (value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

/** WCAG contrast ratio between two opaque colours. */
function contrast(a: Rgba, b: Rgba) {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (lighter + 0.05) / (darker + 0.05)
}

describe('theme tokens', () => {
  it('has rules for exactly the themes in the registry', () => {
    const inCss = new Set(['default', ...[...css.matchAll(/\[data-theme='([\w-]+)'\]/g)].map((match) => match[1])])
    expect([...inCss].sort()).toEqual([...THEME_IDS].sort())
  })

  it.each(THEME_IDS)('%s defines every colour, as hex, for light and dark', (id) => {
    for (const tokens of [light(id), dark(id)]) {
      expect(tokens).toBeDefined()
      for (const name of COLORS) expect(tokens![name], name).toMatch(/^#([0-9a-f]{6}|[0-9a-f]{8})$/)
    }
  })

  it.each(THEME_IDS)('%s only sets tokens the default theme knows', (id) => {
    const known = Object.keys(light('default')!)
    expect(Object.keys({ ...light(id), ...dark(id) }).filter((name) => !known.includes(name))).toEqual([])
  })

  // Text is checked on the surfaces it is shown on. Translucent surfaces are flattened onto the page colour first.
  it.each(THEME_IDS.flatMap((id) => [[id, 'light'] as const, [id, 'dark'] as const]))('%s %s keeps text readable', (id, mode) => {
    const tokens = (mode === 'light' ? light(id) : dark(id))!
    const color = (name: string) => parseHex(tokens[`--${name}`])
    const page = color('bg')
    const card = over(color('surface'), page)
    const surfaces = { bg: page, surface: card, pop: over(color('pop'), page), field: over(color('field'), card) }

    const low: string[] = []
    const check = (text: string, on: string, background: Rgba, minimum: number) => {
      const ratio = contrast(over(color(text), background), background)
      if (ratio < minimum) low.push(`${text} on ${on}: ${ratio.toFixed(2)} < ${minimum}`)
    }
    for (const [on, background] of Object.entries(surfaces)) {
      for (const text of ['fg', 'muted', 'income', 'expense', 'warning']) check(text, on, background, 4.5)
    }
    // Hovered rows, chips and tracks.
    for (const text of ['fg', 'muted', 'income', 'expense', 'warning']) check(text, 'surface-2', over(color('surface-2'), card), 4.5)
    check('accent-fg', 'accent', color('accent'), 4.5)
    check('on-expense', 'expense', color('expense'), 4.5)
    // The focus ring is not text; 3:1 is the bar for interface parts.
    check('ring', 'bg', page, 3)
    check('ring', 'surface', card, 3)
    // The edge of primary buttons and the add button: a light accent alone would vanish into the page.
    check('accent-edge', 'bg', page, 3)
    check('accent-edge', 'surface', card, 3)
    // The border that identifies a form control.
    check('field-line', 'field', surfaces.field, 3)
    check('field-line', 'surface', card, 3)
    expect(low).toEqual([])
  })
})

// ---- The provider ------------------------------------------------------------

function Probe() {
  const { theme, setTheme, mode, setMode } = useTheme()
  return (
    <>
      <output>{`${theme}/${mode}`}</output>
      <input aria-label="note" />
      {THEME_IDS.map((id) => (
        <button key={id} onClick={() => setTheme(id)}>
          {id}
        </button>
      ))}
      <button onClick={() => setMode('dark')}>dark</button>
    </>
  )
}

const html = document.documentElement

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  html.removeAttribute('data-theme')
  html.classList.remove('dark')
})

describe('ThemeProvider', () => {
  it('starts on the default theme and stores nothing until a choice is made', () => {
    render(<ThemeProvider><Probe /></ThemeProvider>)
    expect(screen.getByRole('status')).toHaveTextContent('default/system')
    expect(html).toHaveAttribute('data-theme', 'default')
    expect(localStorage.getItem('uiTheme')).toBeNull()
  })

  it('applies a chosen theme at once, remembers it and restores it', async () => {
    const first = render(<ThemeProvider><Probe /></ThemeProvider>)
    for (const id of [...THEME_IDS].reverse()) {
      await userEvent.click(screen.getByRole('button', { name: id }))
      expect(html).toHaveAttribute('data-theme', id)
      expect(localStorage.getItem('uiTheme')).toBe(id)
    }
    await userEvent.click(screen.getByRole('button', { name: 'terminal' }))
    first.unmount()

    // A later visit.
    html.removeAttribute('data-theme')
    render(<ThemeProvider><Probe /></ThemeProvider>)
    expect(screen.getByRole('status')).toHaveTextContent('terminal/system')
    expect(html).toHaveAttribute('data-theme', 'terminal')
  })

  it('falls back to the default for a saved value it does not know, without overwriting it', () => {
    localStorage.setItem('uiTheme', 'neon')
    render(<ThemeProvider><Probe /></ThemeProvider>)
    expect(html).toHaveAttribute('data-theme', 'default')
    expect(localStorage.getItem('uiTheme')).toBe('neon')
  })

  it('works when storage is unavailable', async () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
    render(<ThemeProvider><Probe /></ThemeProvider>)
    expect(html).toHaveAttribute('data-theme', 'default')
    await userEvent.click(screen.getByRole('button', { name: 'glass' }))
    expect(html).toHaveAttribute('data-theme', 'glass')
  })

  it('keeps the theme and the colour mode apart', async () => {
    localStorage.setItem('theme', 'light')
    render(<ThemeProvider><Probe /></ThemeProvider>)
    await userEvent.click(screen.getByRole('button', { name: 'soft' }))
    expect(html).not.toHaveClass('dark')
    expect(localStorage.getItem('theme')).toBe('light')

    await userEvent.click(screen.getByRole('button', { name: 'dark' }))
    expect(html).toHaveClass('dark')
    expect(html).toHaveAttribute('data-theme', 'soft')
    expect(localStorage.getItem('uiTheme')).toBe('soft')
  })

  it('does not remount the page, so text being typed survives a switch', async () => {
    render(<ThemeProvider><Probe /></ThemeProvider>)
    const input = screen.getByRole('textbox', { name: 'note' })
    await userEvent.type(input, 'Ăn trưa 50k')
    await userEvent.click(screen.getByRole('button', { name: 'minimal' }))
    expect(screen.getByRole('textbox', { name: 'note' })).toBe(input)
    expect(input).toHaveValue('Ăn trưa 50k')
  })
})
