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
  goals: {
    contributionEditTitle: 'Edit contribution',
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
  bank: {
    title: 'Bank notifications',
    description: 'Turn the balance notifications of your bank apps into transactions.',
    accessTitle: 'Notification access',
    accessOff:
      'The app can keep bank notifications only after you let it read notifications. It keeps those of the bank apps you switch on below and nothing else, on this phone only.',
    accessRestricted:
      'If Android says the setting is restricted: open App info, tap the menu at the top right, choose "Allow restricted settings", then come back here.',
    accessOn: 'Notification access is on.',
    sensitiveNote:
      'Android 15 and later hides the text of notifications it takes for one-time codes, which can include balance changes that show a short account number. Such a notification arrives here with its text hidden. To let this app read them, connect the phone to a computer once and run:',
    sensitiveAfter: 'Then switch notification access off and on again.',
    openAccess: 'Open notification access',
    openAppInfo: 'Open App info',
    lastCaptured: 'Last notification kept: {{date}}',
    neverCaptured: 'No notification has been kept yet.',
    onlyFromNow: 'Only notifications that arrive after this is turned on are kept. Earlier ones cannot be fetched.',
    banksTitle: 'Bank apps',
    banksHint: 'Only notifications of the apps switched on here are kept.',
    rangeTitle: 'Notifications received',
    from: 'From',
    to: 'To',
    empty: 'No bank notifications in this range',
    selected: '{{count}} selected of {{total}}',
    selectRow: 'Select: {{title}}',
    editRow: 'Edit: {{title}}',
    duplicate: 'Already recorded',
    noAmount: 'No amount',
    noCategory: 'No category',
    assign: 'Set category or method',
    assignTitle: 'Apply to the {{count}} selected',
    editTitle: 'Edit draft',
    original: 'Notification',
    chooseTypeFirst: 'Choose income or expense first.',
    errorType: 'Choose income or expense',
    save: 'Save ({{count}})',
    saved: 'Saved: {{count}}',
    discard: 'Discard',
    discardSelected: 'Discard ({{count}})',
    discardTitle: 'Discard {{count}} of these notifications?',
    discardMessage: 'They leave this list for good. No transaction is created for them.',
  },
  data: {
    shareFailed: 'The file was downloaded but could not be shared on this device.',
    exportEverything: 'Exports every transaction.',
    pickFailed: 'The file could not be opened',
  },
}
