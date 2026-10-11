// Hermes has no Intl.PluralRules on every platform; i18next needs it to pick `_one` / `_other`.
import 'intl-pluralrules'

import { getLocales } from 'expo-localization'
import type { ParseKeys } from 'i18next'
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
// Shared with the web app: plain objects, the same wording on both clients.
import webEn from '../../../frontend/src/i18n/locales/en'
import webVi from '../../../frontend/src/i18n/locales/vi'
import { getPref, setPref } from '../lib/storage'
import mobileEn from './mobile.en'
import mobileVi from './mobile.vi'

/** The web app's text plus `m.*`, the text only this app shows. */
export const en = { ...webEn, m: mobileEn }
// Vietnamese has one plural form, so its files have no `_one` keys and are not typed against English.
const vi = { ...webVi, m: mobileVi }

export const LANGUAGES = { vi: 'Tiếng Việt', en: 'English' } as const
export type Language = keyof typeof LANGUAGES
export type TranslationKey = ParseKeys

const INTL_LOCALES: Record<Language, string> = { vi: 'vi-VN', en: 'en-US' }
const FALLBACK: Language = 'en'

const isLanguage = (value: string | null | undefined): value is Language => !!value && Object.hasOwn(LANGUAGES, value)

/** A language the user picked wins; otherwise the first supported device language; otherwise English. */
export function detectLanguage(stored: string | null | undefined, preferred: readonly string[]): Language {
  if (isLanguage(stored)) return stored
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0]
    if (isLanguage(base)) return base
  }
  return FALLBACK
}

/** Call once, after the saved preferences are loaded and before the first render. */
export function initI18n() {
  if (i18n.isInitialized) return
  void i18n.use(initReactI18next).init({
    resources: { vi: { translation: vi }, en: { translation: en } },
    lng: detectLanguage(
      getPref('language'),
      getLocales().map((locale) => locale.languageTag),
    ),
    fallbackLng: FALLBACK,
    supportedLngs: Object.keys(LANGUAGES),
    // React Native renders text as text; nothing to escape.
    interpolation: { escapeValue: false },
    initAsync: false,
  })
}

export function currentLanguage(): Language {
  return isLanguage(i18n.language) ? i18n.language : FALLBACK
}

/** The locale to hand to `Intl` formatters. */
export function intlLocale(): string {
  return INTL_LOCALES[currentLanguage()]
}

/** Switches the interface at once and remembers the choice; only an explicit choice is stored. */
export function setLanguage(language: Language) {
  setPref('language', language)
  void i18n.changeLanguage(language)
}

export default i18n
