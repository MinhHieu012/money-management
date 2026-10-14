import { t } from './lib/i18n'
import { MAX_AMOUNT } from './lib/constants'
import { readVietQr, withTransfer } from './lib/vietqr'
import { blankToNull, fail, int, parse, text } from './http'

// A scanned payment code, read into who gets the money, and rebuilt for the amount the person
// chose so a bank app's own scanner fills in the whole transfer. Nothing is written: the
// transaction is saved through POST /transactions once the person says the money was sent.

export function previewPaymentQr(body: unknown) {
  const { code } = parse(body, { code: text(1, 1000) })
  const qr = readVietQr(code)
  if (!qr) throw fail(400, t('paymentQrInvalid'))
  return qr
}

export function paymentQrForTransfer(body: unknown) {
  const { code, amount, note } = parse(body, {
    code: text(1, 1000),
    amount: int(1, MAX_AMOUNT),
    note: blankToNull(text(0, 255)),
  })
  const transfer = withTransfer(code, amount, note ?? null)
  if (!transfer) throw fail(400, t('paymentQrInvalid'))
  return { code: transfer }
}
