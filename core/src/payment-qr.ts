import { t } from './lib/i18n'
import { readVietQr } from './lib/vietqr'
import { fail, parse, text } from './http'

// A scanned payment code, read into who gets the money. Nothing is written: the phone opens
// the bank app with it, and the transaction is saved through POST /transactions afterwards.

export function previewPaymentQr(body: unknown) {
  const { code } = parse(body, { code: text(1, 1000) })
  const qr = readVietQr(code)
  if (!qr) throw fail(400, t('paymentQrInvalid'))
  return qr
}
