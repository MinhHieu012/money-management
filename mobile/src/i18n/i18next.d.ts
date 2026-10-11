import 'i18next'
import type { en } from './index'

// Keys are typed from English, so a missing or misspelled key fails `tsc`.
declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: typeof en }
  }
}
