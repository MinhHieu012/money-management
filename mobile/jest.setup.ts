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
    create() {}
    write() {}
  },
  Paths: { cache: 'cache' },
}))
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}))
// Saving to the photos asks for permission and stores an asset; tests read the calls.
jest.mock('expo-media-library', () => ({
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  Asset: { create: jest.fn(async () => ({})) },
}))
// The QR image is drawn by react-native-svg; here its picture is the value it was given.
jest.mock('react-native-qrcode-svg', () => {
  const { useEffect } = require('react')
  return ({ value, getRef }: { value: string; getRef?: (svg: object) => void }) => {
    useEffect(() => {
      getRef?.({ toDataURL: (callback: (base64: string) => void) => callback(`png:${value}`) })
    }, [value, getRef])
    return null
  }
})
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
