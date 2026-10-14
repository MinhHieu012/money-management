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
// The camera is a view whose scan handler a test calls through its props (testID "camera").
jest.mock('expo-camera', () => {
  const { createElement } = require('react')
  const { View } = require('react-native')
  return {
    CameraView: (props: object) => createElement(View, { testID: 'camera', ...props }),
    useCameraPermissions: jest.fn(() => [{ granted: true, canAskAgain: true }, jest.fn()]),
  }
})

// Every test reads text in English, with the device's saved preferences empty.
require('./src/i18n').initI18n()
