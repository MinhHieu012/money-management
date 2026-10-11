import { createContext, useContext } from 'react'

interface ThemeDefinition {
  /** Values for libraries that take numbers instead of CSS variables */
  chart: { barRadius: number }
}

/**
 * Every design theme, in the order Settings lists them. The id is what gets saved and what
 * `data-theme` on <html> carries; its tokens are in themes.css and its name and description
 * in the locale files (`settings.themeName.<id>`, `settings.themeDescription.<id>`). Adding a theme means adding all three.
 */
export const THEMES = {
  default: { chart: { barRadius: 4 } },
  terminal: { chart: { barRadius: 0 } },
  minimal: { chart: { barRadius: 2 } },
  glass: { chart: { barRadius: 6 } },
  soft: { chart: { barRadius: 8 } },
} as const satisfies Record<string, ThemeDefinition>

export type ThemeId = keyof typeof THEMES
export const THEME_IDS = Object.keys(THEMES) as ThemeId[]
export const DEFAULT_THEME: ThemeId = 'default'

export const isThemeId = (value: unknown): value is ThemeId => typeof value === 'string' && Object.hasOwn(THEMES, value)

/** Light or dark, chosen separately from the design theme: every theme has both. */
export type ColorMode = 'light' | 'dark' | 'system'

export interface ThemeContextValue {
  theme: ThemeId
  setTheme: (theme: ThemeId) => void
  mode: ColorMode
  /** What is actually showing once "system" is resolved */
  resolved: 'light' | 'dark'
  setMode: (mode: ColorMode) => void
}

export const ThemeContext = createContext<ThemeContextValue | null>(null)

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used inside ThemeProvider')
  return context
}
