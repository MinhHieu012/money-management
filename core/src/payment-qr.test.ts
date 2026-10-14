import { describe, expect, it } from 'vitest'
import type { Data, LocalRequest } from './index'
import { createLocalApi } from './index'

// A payment code is read in one request that writes nothing: what it says, or why it is not one.

function apiOn() {
  let saved: Data | null = null
  const api = createLocalApi({
    persistence: { load: async () => saved, save: async (data) => void (saved = data) },
    loadExcel: () => Promise.reject(new Error('not used')),
  })
  return async (body: unknown, extra: Partial<LocalRequest> = {}, path = '/payment-qr/preview') => {
    const answer = await api.request({ method: 'POST', path, body, ...extra })
    return { status: answer.status, body: answer.body as Record<string, any> }
  }
}

const DYNAMIC_MB =
  '00020101021238540010A00000072701240006970422011001234567890208QRIBFTTA53037045405500005802VN5912NGUYEN VAN A62120808Tra tien6304D209'

describe('POST /payment-qr/preview', () => {
  it('answers with the recipient, the amount and the content of a VietQR code', async () => {
    const ask = apiOn()
    expect(await ask({ code: DYNAMIC_MB })).toEqual({
      status: 200,
      body: {
        bin: '970422',
        bankName: 'MBBank',
        accountNumber: '0123456789',
        amount: 50000,
        name: 'NGUYEN VAN A',
        note: 'Tra tien',
      },
    })
  })

  it('refuses a code that is not a VietQR transfer, in the language of the request', async () => {
    const ask = apiOn()
    const vi = await ask({ code: 'https://example.com/pay' })
    expect(vi.status).toBe(400)
    expect(vi.body.message).toBe('Mã QR này không phải mã chuyển khoản VietQR')
    const en = await ask({ code: 'https://example.com/pay' }, { language: 'en' })
    expect(en.body.message).toBe('This QR code is not a VietQR bank transfer')
  })

  it('refuses a field it does not know', async () => {
    const ask = apiOn()
    expect((await ask({ code: DYNAMIC_MB, extra: 1 })).status).toBe(400)
  })
})

describe('POST /payment-qr/transfer', () => {
  it('answers with the code rebuilt for the chosen amount', async () => {
    const ask = apiOn()
    const { status, body } = await ask({ code: DYNAMIC_MB, amount: 60000, note: 'x' }, {}, '/payment-qr/transfer')
    expect(status).toBe(200)
    const read = await ask({ code: body.code })
    expect(read.body).toMatchObject({ accountNumber: '0123456789', amount: 60000, note: 'Tra tien' })
  })

  it('refuses a code that is not a VietQR transfer, and an amount that is not a whole positive number', async () => {
    const ask = apiOn()
    expect((await ask({ code: 'https://example.com/pay', amount: 5000 }, {}, '/payment-qr/transfer')).status).toBe(400)
    expect((await ask({ code: DYNAMIC_MB, amount: 0 }, {}, '/payment-qr/transfer')).status).toBe(400)
    expect((await ask({ code: DYNAMIC_MB, amount: 12.5 }, {}, '/payment-qr/transfer')).status).toBe(400)
  })
})
