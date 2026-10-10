import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import i18n from './i18n'

// jsdom reports an English browser; the component tests read the Vietnamese interface.
await i18n.changeLanguage('vi')

afterEach(cleanup)
