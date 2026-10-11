import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import { useColorScheme } from 'react-native'
import { getPref, setPref } from './storage'
import type { ColorMode, ThemeContextValue, ThemeId } from './theme'
import { DEFAULT_THEME, isColorMode, isThemeId, ThemeContext, THEMES } from './theme'

/** Holds the design theme and the colour mode, both saved on the device. Render after `loadPrefs()`. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme()
  // A saved id this version does not know shows the default and is left as it is.
  const [theme, setThemeState] = useState<ThemeId>(() => {
    const saved = getPref('uiTheme')
    return isThemeId(saved) ? saved : DEFAULT_THEME
  })
  const [mode, setModeState] = useState<ColorMode>(() => {
    const saved = getPref('colorMode')
    return isColorMode(saved) ? saved : 'system'
  })

  const value = useMemo<ThemeContextValue>(() => {
    const resolved = mode === 'system' ? (system === 'dark' ? 'dark' : 'light') : mode
    const definition = THEMES[theme]
    return {
      theme,
      mode,
      resolved,
      c: definition[resolved],
      r: definition.radius,
      fontFamily: 'fontFamily' in definition ? definition.fontFamily : undefined,
      setTheme: (next) => {
        setPref('uiTheme', next)
        setThemeState(next)
      },
      setMode: (next) => {
        setPref('colorMode', next)
        setModeState(next)
      },
    }
  }, [theme, mode, system])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
