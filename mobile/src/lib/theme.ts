import { createContext, useContext } from 'react'
import { Platform } from 'react-native'

// The design tokens of the web app (frontend/src/themes.css) as plain values: the same five
// themes, each with a light and a dark palette. What a phone cannot do well is left out on
// purpose: web fonts, backdrop blur and the Terminal text decorations. Glass therefore uses
// the solid panel colours the web falls back to when blur is unavailable.

export interface Colors {
  bg: string
  surface: string
  surface2: string
  pop: string
  field: string
  line: string
  /** Border of inputs, chips, switches and secondary buttons: 3:1 against the field, where `line` is a quiet divider */
  fieldLine: string
  cardLine: string
  fg: string
  muted: string
  accent: string
  accentFg: string
  /** Edge of the primary button and the add button: 3:1 against the page where the accent is too light */
  accentEdge: string
  income: string
  expense: string
  onExpense: string
  warning: string
  scrim: string
}

export interface Radius {
  inner: number
  control: number
  card: number
  sheet: number
  pill: number
}

interface ThemeDefinition {
  light: Colors
  dark: Colors
  radius: Radius
  /** Undefined means the system font */
  fontFamily?: string
}

const DEFAULT_RADIUS: Radius = { inner: 8, control: 12, card: 16, sheet: 24, pill: 9999 }

export const THEMES = {
  default: {
    light: {
      bg: '#f5f6f8',
      surface: '#ffffff',
      surface2: '#f0f2f5',
      pop: '#ffffff',
      field: '#ffffff',
      line: '#e4e7ec',
      fieldLine: '#8e929a',
      cardLine: '#e4e7ec',
      fg: '#1b212d',
      muted: '#636d82',
      accent: '#c8ee44',
      accentFg: '#1b212d',
      accentEdge: '#6f8c0e',
      income: '#157d3c',
      expense: '#c2372d',
      onExpense: '#ffffff',
      warning: '#b05109',
      scrim: '#00000080',
    },
    dark: {
      bg: '#11141a',
      surface: '#1a1f29',
      surface2: '#242a36',
      pop: '#1a1f29',
      field: '#1a1f29',
      line: '#2e3542',
      fieldLine: '#676c76',
      cardLine: '#2e3542',
      fg: '#f2f4f7',
      muted: '#98a2b3',
      accent: '#c8ee44',
      accentFg: '#1b212d',
      accentEdge: '#c8ee44',
      income: '#4ade80',
      expense: '#f87171',
      onExpense: '#11141a',
      warning: '#fbbf24',
      scrim: '#00000080',
    },
    radius: DEFAULT_RADIUS,
  },
  terminal: {
    light: {
      bg: '#f3f0e6',
      surface: '#faf8f1',
      surface2: '#e9e5d6',
      pop: '#faf8f1',
      field: '#fffdf7',
      line: '#b9b39c',
      fieldLine: '#908e7b',
      cardLine: '#b9b39c',
      fg: '#1c261d',
      muted: '#56604f',
      accent: '#1f7a3a',
      accentFg: '#ffffff',
      accentEdge: '#1f7a3a',
      income: '#1a7334',
      expense: '#b3261e',
      onExpense: '#ffffff',
      warning: '#8a5a00',
      scrim: '#1c261d80',
    },
    dark: {
      bg: '#0a0e0b',
      surface: '#0f1511',
      surface2: '#18221b',
      pop: '#0f1511',
      field: '#0a0e0b',
      line: '#2a4732',
      fieldLine: '#506b57',
      cardLine: '#2a4732',
      fg: '#d6ead8',
      muted: '#84a08b',
      accent: '#3ddc63',
      accentFg: '#04140a',
      accentEdge: '#3ddc63',
      income: '#4ade80',
      expense: '#ff7b72',
      onExpense: '#0a0e0b',
      warning: '#f2cc60',
      scrim: '#000000b3',
    },
    radius: { inner: 0, control: 2, card: 2, sheet: 4, pill: 0 },
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
  },
  minimal: {
    light: {
      bg: '#ffffff',
      surface: '#f6f6f7',
      surface2: '#ececee',
      pop: '#ffffff',
      field: '#ffffff',
      line: '#dcdce0',
      fieldLine: '#8b8b8e',
      cardLine: '#00000000',
      fg: '#111113',
      muted: '#62626b',
      accent: '#111113',
      accentFg: '#ffffff',
      accentEdge: '#111113',
      income: '#14753a',
      expense: '#c0322b',
      onExpense: '#ffffff',
      warning: '#a35200',
      scrim: '#11111366',
    },
    dark: {
      bg: '#0c0c0d',
      surface: '#161618',
      surface2: '#222225',
      pop: '#161618',
      field: '#0c0c0d',
      line: '#2e2e33',
      fieldLine: '#656569',
      cardLine: '#00000000',
      fg: '#f4f4f5',
      muted: '#a0a0ab',
      accent: '#f4f4f5',
      accentFg: '#0c0c0d',
      accentEdge: '#f4f4f5',
      income: '#4ade80',
      expense: '#f87171',
      onExpense: '#0c0c0d',
      warning: '#fbbf24',
      scrim: '#000000a6',
    },
    radius: { inner: 4, control: 6, card: 8, sheet: 12, pill: 9999 },
  },
  glass: {
    light: {
      bg: '#e3e8f6',
      surface: '#f4f6fd',
      surface2: '#1f2a5c14',
      pop: '#f8faff',
      field: '#ffffff',
      line: '#1f2a5c2e',
      fieldLine: '#878b9b',
      cardLine: '#ffffffb3',
      fg: '#141a33',
      muted: '#474f6e',
      accent: '#4f46e5',
      accentFg: '#ffffff',
      accentEdge: '#4f46e5',
      income: '#0a6530',
      expense: '#a81d17',
      onExpense: '#ffffff',
      warning: '#7f4406',
      scrim: '#141a3366',
    },
    dark: {
      bg: '#0b0e1f',
      surface: '#1a1e38',
      surface2: '#ffffff1a',
      pop: '#161a33',
      field: '#14172e',
      line: '#ffffff33',
      fieldLine: '#787a86',
      cardLine: '#ffffff2e',
      fg: '#f2f4ff',
      muted: '#b6bcdc',
      accent: '#a5a6ff',
      accentFg: '#0b0e1f',
      accentEdge: '#a5a6ff',
      income: '#6ee7a0',
      expense: '#ff9a9a',
      onExpense: '#0b0e1f',
      warning: '#ffd479',
      scrim: '#050712a6',
    },
    radius: { inner: 10, control: 14, card: 20, sheet: 28, pill: 9999 },
  },
  soft: {
    light: {
      bg: '#f4f1ec',
      surface: '#fffdfb',
      surface2: '#ebe6df',
      pop: '#fffdfb',
      field: '#faf7f3',
      line: '#e0d9cf',
      fieldLine: '#918b8a',
      cardLine: '#00000000',
      fg: '#37323c',
      muted: '#6b6470',
      accent: '#6a5ae0',
      accentFg: '#ffffff',
      accentEdge: '#6a5ae0',
      income: '#17764b',
      expense: '#bc2f48',
      onExpense: '#ffffff',
      warning: '#915208',
      scrim: '#37323c66',
    },
    dark: {
      bg: '#1d1b22',
      surface: '#28252e',
      surface2: '#34303b',
      pop: '#2c2933',
      field: '#221f28',
      line: '#423d4a',
      fieldLine: '#75707c',
      cardLine: '#00000000',
      fg: '#f1eef5',
      muted: '#b0a9b8',
      accent: '#a99bff',
      accentFg: '#1a1722',
      accentEdge: '#a99bff',
      income: '#6fdba6',
      expense: '#ff94a8',
      onExpense: '#1d1b22',
      warning: '#f5c66f',
      scrim: '#0c0a10a6',
    },
    radius: { inner: 12, control: 16, card: 24, sheet: 32, pill: 9999 },
  },
} as const satisfies Record<string, ThemeDefinition>

export type ThemeId = keyof typeof THEMES
export const THEME_IDS = Object.keys(THEMES) as ThemeId[]
export const DEFAULT_THEME: ThemeId = 'default'

export const isThemeId = (value: unknown): value is ThemeId => typeof value === 'string' && Object.hasOwn(THEMES, value)

/** Light or dark, chosen separately from the design theme: every theme has both. */
export type ColorMode = 'light' | 'dark' | 'system'
export const isColorMode = (value: unknown): value is ColorMode => value === 'light' || value === 'dark' || value === 'system'

export interface ThemeContextValue {
  theme: ThemeId
  setTheme: (theme: ThemeId) => void
  mode: ColorMode
  /** What is actually showing once "system" is resolved */
  resolved: 'light' | 'dark'
  setMode: (mode: ColorMode) => void
  /** Colours of the theme and mode in use */
  c: Colors
  r: Radius
  fontFamily: string | undefined
}

export const ThemeContext = createContext<ThemeContextValue | null>(null)

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used inside ThemeProvider')
  return context
}

/**
 * Data series: the lines of the fund chart and the sector groups, the same in every theme (the
 * web's `--series-*` tokens).
 */
export const SERIES = {
  light: ['#16a34a', '#2563eb', '#ea580c', '#7c3aed', '#dc2626', '#0891b2', '#db2777', '#a16207', '#65a30d', '#c026d3', '#64748b'],
  dark: ['#4ade80', '#60a5fa', '#fb923c', '#a78bfa', '#f87171', '#22d3ee', '#f472b6', '#facc15', '#a3e635', '#e879f9', '#94a3b8'],
} as const
