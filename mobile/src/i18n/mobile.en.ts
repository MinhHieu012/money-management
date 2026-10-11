// English text that only the mobile app shows. Everything else comes from the web app's
// locale files, so both clients use the same words. Same keys as mobile.vi.ts.

export default {
  common: {
    save: 'Save',
    done: 'Done',
    clear: 'Clear',
    loading: 'Loading',
    loadingMore: 'Loading more',
  },
  nav: {
    home: 'Home',
    data: 'Data management',
    notifications: 'Notifications',
  },
  form: {
    discardTitle: 'Discard changes?',
    discardMessage: 'What you entered has not been saved.',
    discard: 'Discard',
    keepEditing: 'Keep editing',
    noCategories: 'No categories of this type yet. Create one in More > Categories.',
    pickDate: 'Choose a date',
    pickTime: 'Choose a time',
  },
  transactions: {
    filterType: 'Type',
    grouped: '{{count}} shown of {{total}}',
  },
  statistics: {
    seriesExpense: 'Expenses only',
    seriesBoth: 'Income and expenses',
    tapHint: 'Tap a bar to see its amounts.',
    chartSummary: '{{count}} periods, highest {{max}}',
    noData: 'No transactions in this range',
  },
  reminders: {
    deviceTitle: 'Notifications on this device',
    deviceDescription:
      'Reminders always show in the app. Turn this on to also get a notification from the phone at the reminder time, even when the app is closed.',
    deviceLimits:
      'The phone schedules these itself from the reminders last loaded: a daily reminder arrives whether or not you already recorded a transaction, and a monthly one arrives at 09:00 on its day. Changes made on another device apply after you open the app here.',
    deviceWhy: 'The app asks for permission to send notifications only to deliver these reminders.',
    deviceDenied: 'Notifications are blocked for this app. Allow them in the system settings.',
    deviceUnsupported: 'Device notifications are not available here.',
    deviceOn: 'Device notifications are on',
    deviceOff: 'Device notifications are off',
    openSystemSettings: 'Open system settings',
    dailyBody: 'Remember to record what you spent today.',
    recurringBody: '{{amount}} is due today.',
  },
  settings: {
    dataDescription:
      'Currency: {{currency}}. Your data is stored on this phone only and is not sent anywhere. Uninstalling the app deletes it, so export a backup regularly.',
    aboutTitle: 'About',
    version: 'Version {{version}}',
    themeNoteGlass: 'On phones Glass uses solid panels instead of blur, to stay readable and fast.',
  },
  data: {
    shareFailed: 'The file was downloaded but could not be shared on this device.',
    exportEverything: 'Exports every transaction.',
    pickFailed: 'The file could not be opened',
  },
}
