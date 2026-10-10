import 'i18next'
import type en from './locales/en'

// Makes `t('...')` a compile error for a key that has no translation.
declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: typeof en }
  }
}
