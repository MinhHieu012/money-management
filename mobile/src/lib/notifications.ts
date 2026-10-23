import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import type { Reminder } from '../api/types'
import i18n from '../i18n'
import { formatMoney } from './money'
import { getPref } from './storage'

// Local notifications for the reminders. Three separate things:
//  - the reminders themselves are part of the data (the Reminders screen);
//  - what is due right now is computed by the API (`/notifications`) and shown in the app;
//  - this file asks the phone to raise a notification at the reminder time, app open or not.
// The schedule is rebuilt whenever the reminders change and whenever the app opens.

export const DEVICE_NOTIFICATIONS_SUPPORTED = Platform.OS !== 'web'

const CHANNEL = 'reminders'
/** Recurring payments have a day but no time of day. */
const RECURRING_HOUR = 9

export type PermissionState = 'granted' | 'denied' | 'undetermined'

export const deviceNotificationsEnabled = () => getPref('deviceNotifications') === '1'

export async function permissionState(): Promise<PermissionState> {
  if (!DEVICE_NOTIFICATIONS_SUPPORTED) return 'denied'
  const { granted, canAskAgain } = await Notifications.getPermissionsAsync()
  return granted ? 'granted' : canAskAgain ? 'undetermined' : 'denied'
}

/** Shows the system permission prompt when the user has not answered it yet. */
export async function requestPermission(): Promise<PermissionState> {
  if (!DEVICE_NOTIFICATIONS_SUPPORTED) return 'denied'
  const { granted } = await Notifications.requestPermissionsAsync()
  return granted ? 'granted' : 'denied'
}

if (DEVICE_NOTIFICATIONS_SUPPORTED) {
  // Without a handler a notification that fires while the app is open is dropped silently.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  })
}

/** What the phone is asked to schedule for one reminder; null when the reminder has nothing to schedule. */
export function reminderTrigger(reminder: Reminder): Notifications.NotificationTriggerInput | null {
  if (!reminder.enabled) return null
  if (reminder.type === 'DAILY') {
    if (!reminder.time) return null
    const [hour, minute] = reminder.time.split(':').map(Number)
    return { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: CHANNEL }
  }
  if (reminder.dayOfMonth === null) return null
  // ponytail: the system skips a month that lacks this day (31st, or 29-30 in February), while
  // the API moves such a payment to the month's last day. The in-app list still shows it;
  // schedule per-month dates here if that gap matters.
  return {
    type: Notifications.SchedulableTriggerInputTypes.MONTHLY,
    day: reminder.dayOfMonth,
    hour: RECURRING_HOUR,
    minute: 0,
    channelId: CHANNEL,
  }
}

let queue: Promise<void> = Promise.resolve()

/**
 * Makes the phone's schedule match the reminders: everything scheduled is cancelled and the
 * current list is scheduled again, so a reminder can never be scheduled twice. Calls run one
 * after another for the same reason. Does nothing without permission.
 */
export function syncReminderNotifications(reminders: Reminder[]): Promise<void> {
  queue = queue.then(async () => {
    if (!DEVICE_NOTIFICATIONS_SUPPORTED) return
    try {
      await Notifications.cancelAllScheduledNotificationsAsync()
      if (!deviceNotificationsEnabled() || (await permissionState()) !== 'granted') return
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(CHANNEL, {
          name: i18n.t('nav.reminders'),
          importance: Notifications.AndroidImportance.DEFAULT,
        })
      }
      for (const reminder of reminders) {
        const trigger = reminderTrigger(reminder)
        if (!trigger) continue
        await Notifications.scheduleNotificationAsync({
          identifier: `reminder:${reminder.id}`,
          content: {
            title: reminder.title,
            body:
              reminder.type === 'DAILY'
                ? i18n.t('m.reminders.dailyBody')
                : reminder.type === 'FUND_PURCHASE'
                  ? i18n.t('m.reminders.fundBody', { amount: formatMoney(reminder.amount ?? 0) })
                  : i18n.t('m.reminders.recurringBody', { amount: formatMoney(reminder.amount ?? 0) }),
          },
          trigger,
        })
      }
    } catch (error) {
      // Scheduling is a convenience on top of the in-app list; it must never break a screen.
      if (__DEV__) console.warn('[notifications] sync failed', error)
    }
  })
  return queue
}
