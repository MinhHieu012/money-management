import type { PaymentQr } from '../api/types'
import { getPref } from './storage'

// The bank apps a QR payment can be handed to, by their id in VietQR's links
// (https://api.vietqr.io/v2/android-app-deeplinks). `autofill` marks the apps that fill in the
// recipient, amount and content from the link; the others only open.
export const BANK_APPS: { id: string; name: string; autofill?: true }[] = [
  { id: 'icb', name: 'VietinBank iPay', autofill: true },
  { id: 'bidv', name: 'BIDV SmartBanking', autofill: true },
  { id: 'ocb', name: 'OCB OMNI - Digital Bank', autofill: true },
  { id: 'acb', name: 'ACB One', autofill: true },
  { id: 'mb', name: 'MB Bank', autofill: true },
  { id: 'vcb', name: 'Vietcombank' },
  { id: 'tcb', name: 'Techcombank Mobile' },
  { id: 'vpb', name: 'VPBank NEO' },
  { id: 'vib-2', name: 'MyVIB 2.0' },
  { id: 'shb', name: 'SHB SAHA' },
  { id: 'lpb', name: 'Liên Việt 24h' },
  { id: 'seab', name: 'SeAMobile' },
  { id: 'scb', name: 'SCB Mobile Banking' },
  { id: 'vietbank', name: 'Vietbank Digital' },
  { id: 'cake', name: 'CAKE - Digital Banking' },
  { id: 'hdb', name: 'HDBank' },
  { id: 'vba', name: 'Agribank E-Mobile Banking' },
  { id: 'tpb', name: 'TPBank Mobile' },
  { id: 'timo', name: 'Timo Digital Bank' },
  { id: 'vib', name: 'MyVIB' },
  { id: 'shbvn', name: 'Shinhan Bank Vietnam SOL' },
  { id: 'nab', name: 'Nam A Bank - Open Banking' },
  { id: 'abb', name: 'ABBank' },
  { id: 'eib', name: 'Eximbank EDigi' },
  { id: 'coopbank', name: 'Co-opBank Mobile Banking' },
  { id: 'pvcb', name: 'PVConnect' },
  { id: 'wvn', name: 'Woori WON Vietnam' },
  { id: 'klb', name: 'KienlongBank Plus' },
  { id: 'bvb', name: 'BAOVIET Smart' },
  { id: 'vab', name: 'Vietbank Digital Plus' },
  { id: 'tpb-pay', name: 'TPBank QuickPay' },
  { id: 'ncb', name: 'NCB iziMobile' },
  { id: 'acb-biz', name: 'ACB One Biz' },
  { id: 'oceanbank', name: 'OceanBank' },
  { id: 'pbvn', name: 'PB engage VN' },
  { id: 'sgicb', name: 'SAIGONBANK Smart Banking' },
  { id: 'cimb', name: 'OCTO by CIMB' },
]

export const bankApp = (id: string | undefined) => BANK_APPS.find((app) => app.id === id)

/** The bank apps as choices, the ones that fill in a transfer marked with ✓. */
export const bankAppOptions = BANK_APPS.map((app) => ({ value: app.id, label: app.autofill ? `${app.name} ✓` : app.name }))

/** The account chosen for QR payments in Settings, while it still exists. */
export function savedQrAccountId(accounts: { id: number }[]) {
  const saved = Number(getPref('qrAccountId'))
  return accounts.some((account) => account.id === saved) ? saved : undefined
}

/**
 * The link that opens a bank app on a transfer to `to`. Without a recipient the bank is not
 * known to VietQR, so the link only opens the app and the person enters the transfer there.
 */
export function bankAppLink(app: string, to: Pick<PaymentQr, 'accountNumber' | 'bankCode'> | null, amount?: number, content?: string) {
  const params: [string, string][] = [['app', app]]
  if (to?.bankCode) {
    params.push(['ba', `${to.accountNumber}@${to.bankCode}`])
    if (amount) params.push(['am', String(amount)])
    if (content?.trim()) params.push(['tn', content.trim()])
  }
  return `https://dl.vietqr.io/pay?${params.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&')}`
}
