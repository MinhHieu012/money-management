import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Data, Persistence } from '../../../core/src'

// The browser build is a development convenience (the real web app is `frontend/`), so the
// data simply goes in the browser's local storage.
const KEY = 'money-management-data'

export const persistence: Persistence = {
  load: async () => {
    const text = await AsyncStorage.getItem(KEY)
    return text === null ? null : (JSON.parse(text) as Data)
  },
  save: (data) => AsyncStorage.setItem(KEY, JSON.stringify(data)),
}
