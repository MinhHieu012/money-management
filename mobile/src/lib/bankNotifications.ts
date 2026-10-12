import { requireOptionalNativeModule } from 'expo'
import Constants from 'expo-constants'
import { Platform } from 'react-native'
import type { BankNotificationInput } from '../api/types'
import { nowTime, today, toLocalDate } from './date'

// The notifications of bank apps, collected on the phone by `modules/bank-notifications`
// (Android only). Three separate things:
//  - the native service keeps what the chosen apps post, app open or not, in its own inbox;
//  - the API reads each one into a draft transaction (`/bank-notifications/preview`);
//  - this file is the door to the inbox: read a range of days, remove what was dealt with.
// A notification is not part of the money data until the user saves it as a transaction.

interface Captured {
  id: number
  app: string
  title: string
  text: string
  /** Epoch milliseconds */
  postedAt: number
}

interface NativeInbox {
  isEnabled(): boolean
  openSettings(): void
  getApps(): string[]
  setApps(apps: string[]): void
  lastCapturedAt(): number
  list(from: number, to: number): Promise<Captured[]>
  remove(ids: number[]): Promise<void>
}

// Absent on iOS and the web, and in Expo Go, which has no room for a native module of ours.
const inbox = Platform.OS === 'android' ? requireOptionalNativeModule<NativeInbox>('BankNotifications') : null

export const BANK_NOTIFICATIONS_SUPPORTED = inbox !== null

/** The bank apps a user can choose from, by Android package (each checked on Google Play). */
export const BANKS = [
  { app: 'com.VCB', name: 'Vietcombank' },
  { app: 'com.mbmobile', name: 'MB Bank' },
  { app: 'vn.com.techcombank.bb.app', name: 'Techcombank' },
  { app: 'com.tpb.mb.gprsandroid', name: 'TPBank' },
  { app: 'com.vnpay.vpbankonline', name: 'VPBank' },
  { app: 'com.vnpay.bidv', name: 'BIDV' },
  { app: 'com.vietinbank.ipay', name: 'VietinBank' },
  { app: 'mobile.acb.com.vn', name: 'ACB' },
  { app: 'com.vnpay.Agribank3g', name: 'Agribank' },
  { app: 'com.sacombank.ewallet', name: 'Sacombank' },
  { app: 'com.vib.myvib2', name: 'VIB' },
  { app: 'vn.com.msb.smartBanking', name: 'MSB' },
  { app: 'com.vnpay.hdbank', name: 'HDBank' },
  { app: 'vn.com.ocb.awe', name: 'OCB' },
  { app: 'io.lifestyle.plus', name: 'Timo' },
  { app: 'xyz.be.cake', name: 'Cake' },
] as const

export const bankName = (app: string) => BANKS.find((bank) => bank.app === app)?.name ?? app

/** Whether the user has granted notification access in the system settings. */
export const accessEnabled = () => inbox?.isEnabled() ?? false

/** Opens the system screen where notification access is granted. */
export const openAccessSettings = () => inbox?.openSettings()

export const enabledApps = () => inbox?.getApps() ?? []

export const setEnabledApps = (apps: string[]) => inbox?.setApps(apps)

/** When a notification was last kept; null when none ever was. */
export function lastCapturedAt(): string | null {
  const at = inbox?.lastCapturedAt() ?? 0
  return at > 0 ? new Date(at).toISOString() : null
}

/** The first moment of `from` and the last of `to`, on the device's clock, in epoch milliseconds. */
export function dayBounds(from: string, to: string): [number, number] {
  return [toLocalDate(from).getTime(), toLocalDate(to, '23:59').getTime() + 59_999]
}

/** A kept notification as the API takes it: its arrival as a calendar date and a time. */
export function toInput({ postedAt, title, text, ...rest }: Captured): BankNotificationInput {
  const at = new Date(postedAt)
  // Cut to what the API takes: one overlong notification must not refuse the whole range.
  return { ...rest, title: title.slice(0, 1000), text: text.slice(0, 5000), date: today(at), time: nowTime(at) }
}

/**
 * From Android 15 (API 35) the system blanks the text of what it takes for a one-time code
 * before a listener sees it, unless the listener's app holds this app-op. Only adb can grant
 * it; this is the command, or null where it is not needed.
 */
export const SENSITIVE_COMMAND =
  Platform.OS === 'android' && Number(Platform.Version) >= 35 && Constants.expoConfig?.android?.package
    ? `adb shell appops set ${Constants.expoConfig.android.package} RECEIVE_SENSITIVE_NOTIFICATIONS allow`
    : null

/** The notifications that arrived from `from` to `to` (both days included), oldest first. */
export async function capturedBetween(from: string, to: string): Promise<BankNotificationInput[]> {
  if (!inbox) return []
  return (await inbox.list(...dayBounds(from, to))).map(toInput)
}

/** Removes notifications from the inbox: they were saved as transactions, or discarded. */
export const removeCaptured = async (ids: number[]) => void (await inbox?.remove(ids))
