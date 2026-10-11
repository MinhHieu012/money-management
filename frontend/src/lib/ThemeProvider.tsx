import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import type { ColorMode, ThemeId } from './theme'
import { DEFAULT_THEME, isThemeId, ThemeContext } from './theme'

// index.html applies both keys before first paint to avoid a flash.
// The colour mode keeps the key it had before design themes existed, so saved choices still apply.
const MODE_KEY = 'theme'
const THEME_KEY = 'uiTheme'
const systemDark = () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false

function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    // Storage can be blocked; the defaults apply.
    return null
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // The choice still applies for this session.
  }
}

function readMode(): ColorMode {
  const stored = read(MODE_KEY)
  return stored === 'light' || stored === 'dark' ? stored : 'system'
}

// A saved id this version does not know falls back to the default without being overwritten.
function readTheme(): ThemeId {
  const stored = read(THEME_KEY)
  return isThemeId(stored) ? stored : DEFAULT_THEME
}

/** The one place that knows the design theme and the colour mode, and puts both on <html>. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState(readTheme)
  const [mode, setModeState] = useState(readMode)
  const [isSystemDark, setSystemDark] = useState(systemDark)

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!media) return
    const onChange = () => setSystemDark(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const resolved = mode === 'system' ? (isSystemDark ? 'dark' : 'light') : mode

  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolved === 'dark')
  }, [resolved])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  const setTheme = (next: ThemeId) => {
    setThemeState(next)
    write(THEME_KEY, next)
  }

  const setMode = (next: ColorMode) => {
    setModeState(next)
    write(MODE_KEY, next)
  }

  return <ThemeContext.Provider value={{ theme, setTheme, mode, resolved, setMode }}>{children}</ThemeContext.Provider>
}
