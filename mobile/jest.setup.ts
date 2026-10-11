// Native modules that do not exist under Jest, replaced by the smallest thing that works.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
)
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default)
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-US' }] }))
jest.mock('expo-file-system', () => ({
  File: class {
    uri: string
    constructor(...parts: string[]) {
      this.uri = parts.join('/')
    }
  },
  Paths: { cache: 'cache' },
}))
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}))

// Every test reads text in English, with the device's saved preferences empty.
require('./src/i18n').initI18n()
