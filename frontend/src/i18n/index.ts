import type { ParseKeys } from 'i18next'
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './locales/en'
import vi from './locales/vi'

// To add a language: add its file under locales/, then one line in each of the three maps below.
// Each name is written in its own language, so it reads the same whatever the interface shows.
export const LANGUAGES = { vi: 'Tiếng Việt', en: 'English' } as const
export type Language = keyof typeof LANGUAGES
export type TranslationKey = ParseKeys

const RESOURCES = { vi: { translation: vi }, en: { translation: en } }
const INTL_LOCALES: Record<Language, string> = { vi: 'vi-VN', en: 'en-US' }
const FALLBACK: Language = 'en'
const STORAGE_KEY = 'language'

const isLanguage = (value: string | null | undefined): value is Language => !!value && Object.hasOwn(LANGUAGES, value)

/**
 * A language the user picked wins; otherwise the first of the browser's preferred
 * languages that is supported ("vi-VN" -> vi, "en-GB" -> en); otherwise English.
 */
export function detectLanguage(stored: string | null, preferred: readonly string[]): Language {
  if (isLanguage(stored)) return stored
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0]
    if (isLanguage(base)) return base
  }
  return FALLBACK
}

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    // Storage can be blocked; fall back to the browser's language.
    return null
  }
}

function applyToDocument(language: string) {
  document.documentElement.lang = language
  document.querySelector('meta[name="description"]')?.setAttribute('content', i18n.t('meta.description'))
}

// The translations are bundled, so init finishes before the first render and nothing flashes in the wrong language.
void i18n.use(initReactI18next).init({
  resources: RESOURCES,
  lng: detectLanguage(readStored(), navigator.languages?.length ? navigator.languages : [navigator.language]),
  fallbackLng: FALLBACK,
  supportedLngs: Object.keys(LANGUAGES),
  // React escapes what it renders.
  interpolation: { escapeValue: false },
  initAsync: false,
})
applyToDocument(i18n.language)
i18n.on('languageChanged', applyToDocument)

export function currentLanguage(): Language {
  return isLanguage(i18n.language) ? i18n.language : FALLBACK
}

/** The locale to hand to `Intl` formatters. */
export function intlLocale(): string {
  return INTL_LOCALES[currentLanguage()]
}

/** Switches the interface at once and remembers the choice; only an explicit choice is stored. */
export function setLanguage(language: Language) {
  try {
    localStorage.setItem(STORAGE_KEY, language)
  } catch {
    // The choice still applies for this session.
  }
  void i18n.changeLanguage(language)
}

export default i18n
