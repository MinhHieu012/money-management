import { getPref } from './storage'

// The bank apps a QR payment hands over to, with the link that opens each one. The links are
// where https://dl.vietqr.io/pay?app=<id> sends an Android phone (checked 2026-10-14); opening
// them directly sends nothing to VietQR. No public link opens a bank app on a filled-in
// transfer, so the transfer reaches the app as a QR image its own scanner reads (PayQr).
export const BANK_APPS: { id: string; name: string; url: string }[] = [
  { id: 'mb', name: 'MB Bank', url: 'mbbank://' },
  { id: 'vcb', name: 'VCB Digibank', url: 'vietcombankmobile://' },
  { id: 'tcb', name: 'Techcombank Mobile', url: 'tcb://applink' },
  { id: 'icb', name: 'VietinBank iPay', url: 'vietinbankipay://' },
  { id: 'bidv', name: 'BIDV SmartBanking', url: 'bidv.smartbanking.partner://payment' },
  { id: 'vba', name: 'Agribank Plus', url: 'agribankmobile://' },
  { id: 'acb', name: 'ACB ONE', url: 'acbone://' },
  { id: 'vpb', name: 'VPBank NEO', url: 'vpbankneo://' },
  { id: 'tpb', name: 'TPBank Mobile', url: 'hydro://onboarding' },
  { id: 'ocb', name: 'OCB OMNI', url: 'newomni-app://' },
  { id: 'vib-2', name: 'MyVIB', url: 'myvib2://myvib2.com.vn/data' },
  { id: 'shb', name: 'SHB SAHA', url: 'shbmobile://' },
  { id: 'hdb', name: 'HDBank', url: 'hdbankmobile://' },
  { id: 'lpb', name: 'LPBank', url: 'lv24h://' },
  { id: 'seab', name: 'SeAMobile', url: 'seamobile://app' },
  { id: 'scb', name: 'SCB Mobile Banking', url: 'scbmobilebanking://' },
  { id: 'eib', name: 'Eximbank EDigi', url: 'eximbankmobile://' },
  { id: 'cake', name: 'CAKE', url: 'cake.vn://' },
  { id: 'timo', name: 'Timo', url: 'plus://' },
  { id: 'shbvn', name: 'Shinhan SOL Việt Nam', url: 'shinhanglbvnbank://' },
  { id: 'nab', name: 'Nam A Bank Open Banking', url: 'deeplinkapp://nab/softotp' },
  { id: 'abb', name: 'ABBank', url: 'abbankmobile://' },
  { id: 'coopbank', name: 'Co-opBank Mobile Banking', url: 'coopbankmobile://' },
  { id: 'pvcb', name: 'PVConnect', url: 'pvcombankapp://' },
  { id: 'wvn', name: 'Woori WON Vietnam', url: 'wvbs://' },
  { id: 'klb', name: 'KienlongBank Plus', url: 'ksbank://ksbank.co' },
  { id: 'bvb', name: 'BAOVIET Smart', url: 'baovietmobile://' },
  { id: 'vab', name: 'Vietbank Digital Plus', url: 'vabmobilebanking://' },
  { id: 'ncb', name: 'NCB iziMobile', url: 'ncbizimobile://' },
  { id: 'acb-biz', name: 'ACB ONE Biz', url: 'abaapp://' },
  { id: 'oceanbank', name: 'Ocean Bank Mobile Banking', url: 'oceanbankmobilebanking://' },
  { id: 'pbvn', name: 'PB engage VN', url: 'publicbankmobile://' },
  { id: 'sgicb', name: 'SAIGONBANK Smart Banking', url: 'Sgbmobile://' },
  { id: 'cimb', name: 'Octo by CIMB', url: 'cimb://' },
]

export const bankApp = (id: string | undefined) => BANK_APPS.find((app) => app.id === id)

/** The bank apps as choices. */
export const bankAppOptions = BANK_APPS.map((app) => ({ value: app.id, label: app.name }))

/** The account chosen for QR payments in Settings, while it still exists. */
export function savedQrAccountId(accounts: { id: number }[]) {
  const saved = Number(getPref('qrAccountId'))
  return accounts.some((account) => account.id === saved) ? saved : undefined
}
