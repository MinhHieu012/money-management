import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { useCameraPermissions } from 'expo-camera'
import { File } from 'expo-file-system'
import { Asset, requestPermissionsAsync } from 'expo-media-library'
import { AppState, Linking } from 'react-native'
import type { Data, LocalApi } from '../../../core/src'
import { api } from '../api/client'
import type { Page, Transaction } from '../api/types'
import { setPref } from '../lib/storage'
import { ThemeProvider } from '../lib/ThemeProvider'
import { OverlayHost } from './overlay'
import { PayQr } from './PayQr'

// The QR payment flow on the real API, with the camera, the photos, the bank app and the trip
// to it replaced.

const mockDisk: { saved: string | null; api?: LocalApi } = { saved: null }
jest.mock('../api/local', () => ({
  get localApi() {
    const { createLocalApi } = jest.requireActual<typeof import('../../../core/src')>('../../../core/src')
    return (mockDisk.api ??= createLocalApi({
      persistence: {
        load: async () => (mockDisk.saved === null ? null : (JSON.parse(mockDisk.saved) as Data)),
        save: async (data: Data) => {
          mockDisk.saved = JSON.stringify(data)
        },
      },
      loadExcel: () => Promise.reject(new Error('Excel is not used here')),
    }))
  },
}))

// MB Bank, account 0123456789, 50,000 VND, name NGUYEN VAN A, content "Tra tien".
const DYNAMIC_MB =
  '00020101021238540010A00000072701240006970422011001234567890208QRIBFTTA53037045405500005802VN5912NGUYEN VAN A62120808Tra tien6304D209'
// Vietcombank, account 0011001234567, no amount and no content.
const STATIC_VCB = '00020101021138570010A00000072701270006970436011300110012345670208QRIBFTTA53037045802VN6304E8DB'

const savedTransactions = async () => (await api<Page<Transaction>>('/transactions')).data
const openedApp = () => jest.mocked(Linking.openURL).mock.calls.at(-1)?.[0]
/** What the QR image saved to the photos says, read back with core's own reader. */
const savedQr = () => {
  const { readVietQr } = jest.requireActual<typeof import('../../../core/src/lib/vietqr')>('../../../core/src/lib/vietqr')
  const image = jest.mocked(File.prototype.write).mock.calls.at(-1)?.[0] as string | undefined
  return image ? readVietQr(image.replace(/^png:/, '')) : undefined
}

let appStateListeners: ((state: string) => void)[] = []
// The bank app takes the app to the background, then the person comes back.
const comeBack = () =>
  act(() => {
    appStateListeners.forEach((listener) => listener('background'))
    appStateListeners.forEach((listener) => listener('active'))
  })

beforeEach(() => {
  // React Native's Linking is already a Jest mock, and its calls outlive a restore.
  jest.clearAllMocks()
  jest.mocked(useCameraPermissions).mockReturnValue([{ granted: true, canAskAgain: true } as never, jest.fn(), jest.fn()])
  mockDisk.saved = null
  mockDisk.api = undefined
  setPref('lastPaymentMethodId', null)
  setPref('qrBankApp', 'mb')
  setPref('qrAccountId', null)
  appStateListeners = []
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    appStateListeners.push(listener as (state: string) => void)
    return { remove: () => (appStateListeners = appStateListeners.filter((other) => other !== listener)) }
  })
  jest.spyOn(Linking, 'openURL').mockResolvedValue(true)
  jest.spyOn(File.prototype, 'write')
  jest.mocked(requestPermissionsAsync).mockResolvedValue({ granted: true } as never)
})

afterEach(() => jest.restoreAllMocks())

async function renderPay(onSaved = jest.fn(), onUnsavedPayment = jest.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  await render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <OverlayHost>
          <PayQr onSaved={onSaved} onUnsavedPayment={onUnsavedPayment} />
        </OverlayHost>
      </ThemeProvider>
    </QueryClientProvider>,
  )
  return onSaved
}

async function scan(code: string) {
  await act(() => screen.getByTestId('camera').props.onBarcodeScanned({ type: 'qr', data: code }))
}

/** Scans, picks a category and presses Transfer; the bank app is then "open". */
async function scanAndTransfer(code = DYNAMIC_MB) {
  await scan(code)
  await fireEvent.press(await screen.findByLabelText('Ăn uống'))
  await fireEvent.press(screen.getByText('Transfer'))
  await waitFor(() => expect(Linking.openURL).toHaveBeenCalled())
}

describe('PayQr', () => {
  it('fills in the recipient, amount, content and the bank payment method from the code', async () => {
    await renderPay()
    await scan(DYNAMIC_MB)

    expect(await screen.findByText('NGUYEN VAN A')).toBeTruthy()
    expect(screen.getByText('MBBank · 0123456789')).toBeTruthy()
    expect(screen.getByLabelText('Amount').props.value).toBe('50,000')
    expect(screen.getByLabelText('Note').props.value).toBe('Tra tien')
    expect(screen.getByLabelText('Ngân hàng').props.accessibilityState.checked).toBe(true)
  })

  it('records the expense only after the person comes back and says the transfer went through', async () => {
    const onSaved = await renderPay()
    await scan(DYNAMIC_MB)
    await fireEvent.changeText(await screen.findByLabelText('Amount'), '60000')
    await fireEvent.press(screen.getByLabelText('Ăn uống'))
    await fireEvent.press(screen.getByText('Transfer'))

    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledTimes(1))
    // The bank app opens by its own link, nothing is sent anywhere, and the photos hold this
    // payment's QR code: same recipient, the amount from the form.
    expect(openedApp()).toBe('mbbank://')
    expect(Asset.create).toHaveBeenCalledTimes(1)
    expect(savedQr()).toMatchObject({ accountNumber: '0123456789', amount: 60000, note: 'Tra tien' })
    expect(await savedTransactions()).toHaveLength(0)

    await comeBack()
    await fireEvent.press(await screen.findByText('Transferred'))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(await savedTransactions()).toEqual([
      expect.objectContaining({ type: 'EXPENSE', amount: 60000, paymentMethod: expect.objectContaining({ name: 'Ngân hàng' }) }),
    ])
  })

  it('saves nothing when the transfer was not made', async () => {
    const onSaved = await renderPay()
    await scanAndTransfer()
    await comeBack()
    await fireEvent.press(await screen.findByText('Not yet'))

    await waitFor(() => expect(screen.queryByText('Not yet')).toBeNull())
    expect(onSaved).not.toHaveBeenCalled()
    expect(await savedTransactions()).toHaveLength(0)
    expect(screen.getByText('Transfer')).toBeTruthy()
  })

  it('reports a bank app that cannot be opened and saves nothing', async () => {
    jest.mocked(Linking.openURL).mockRejectedValue(new Error('no app'))
    await renderPay()
    await scanAndTransfer()

    expect(await screen.findByText('The bank app could not be opened')).toBeTruthy()
    expect(await savedTransactions()).toHaveLength(0)
  })

  it('stops waiting when the link opens nothing, and lets the person try again', async () => {
    jest.useFakeTimers()
    try {
      await renderPay()
      await scanAndTransfer()
      // The app never leaves the screen: no bank app took over.
      await act(() => jest.advanceTimersByTime(5000))

      expect(await screen.findByText('The bank app could not be opened')).toBeTruthy()
      expect(screen.queryByText('Transfer finished?')).toBeNull()
      expect(await savedTransactions()).toHaveLength(0)
      // The button works again: a second press opens the bank app again.
      await fireEvent.press(screen.getByText('Transfer'))
      await waitFor(() => expect(Linking.openURL).toHaveBeenCalledTimes(2))
    } finally {
      jest.useRealTimers()
    }
  })

  it('sends the code content to the bank even when the note is changed, and saves the note', async () => {
    await renderPay()
    await scan(DYNAMIC_MB)
    await fireEvent.changeText(await screen.findByLabelText('Note'), 'Cà phê')
    await fireEvent.press(screen.getByLabelText('Ăn uống'))
    await fireEvent.press(screen.getByText('Transfer'))
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalled())
    expect(savedQr()?.note).toBe('Tra tien')

    await comeBack()
    await fireEvent.press(await screen.findByText('Transferred'))
    await waitFor(async () => expect(await savedTransactions()).toEqual([expect.objectContaining({ note: 'Cà phê' })]))
  })

  it('sends the note as the content when the code has none', async () => {
    await renderPay()
    await scan(STATIC_VCB)
    await fireEvent.changeText(await screen.findByLabelText('Amount'), '120000')
    await fireEvent.changeText(screen.getByLabelText('Note'), 'Tiền điện')
    await fireEvent.press(screen.getByLabelText('Ăn uống'))
    await fireEvent.press(screen.getByText('Transfer'))

    await waitFor(() => expect(Linking.openURL).toHaveBeenCalled())
    expect(savedQr()).toMatchObject({ accountNumber: '0011001234567', amount: 120000, note: 'Tien dien' })
  })

  it('still opens the bank app when the QR image cannot be saved', async () => {
    jest.mocked(requestPermissionsAsync).mockResolvedValue({ granted: false } as never)
    await renderPay()
    await scanAndTransfer()

    expect(await screen.findByText(/The QR image could not be saved/)).toBeTruthy()
    expect(Asset.create).not.toHaveBeenCalled()
    expect(openedApp()).toBe('mbbank://')
  })

  it('asks for a bank app when none is set, and says how to pay there', async () => {
    setPref('qrBankApp', null)
    await renderPay()
    await scan(DYNAMIC_MB)
    await fireEvent.press(await screen.findByLabelText('Ăn uống'))

    expect(screen.getByText('Choose a bank app to transfer with')).toBeTruthy()
    await fireEvent.press(screen.getByText('Transfer'))
    expect(Linking.openURL).not.toHaveBeenCalled()

    await fireEvent.press(screen.getByLabelText('VCB Digibank'))
    expect(screen.getByText(/opens VCB Digibank\. There, choose Scan QR/)).toBeTruthy()
    await fireEvent.press(screen.getByText('Transfer'))
    await waitFor(() => expect(openedApp()).toBe('vietcombankmobile://'))
  })

  it('starts on the chosen account, or the default one when it no longer exists', async () => {
    await api('/accounts', { method: 'POST', body: { name: 'Bank', type: 'BANK', openingBalance: 1_000_000 } })
    const { id } = await api<{ id: number }>('/accounts', { method: 'POST', body: { name: 'Wallet', type: 'E_WALLET', openingBalance: 500_000 } })
    setPref('qrAccountId', String(id))
    await renderPay()
    await scan(DYNAMIC_MB)
    expect((await screen.findByLabelText('Wallet')).props.accessibilityState.checked).toBe(true)
  })

  it('falls back to the default account when the chosen one was deleted', async () => {
    await api('/accounts', { method: 'POST', body: { name: 'Bank', type: 'BANK', openingBalance: 1_000_000 } })
    setPref('qrAccountId', '99')
    await renderPay()
    await scan(DYNAMIC_MB)
    expect((await screen.findByLabelText('Bank')).props.accessibilityState.checked).toBe(true)
  })

  it('after a refused save, saves on another account without opening the bank app again', async () => {
    await api('/accounts', { method: 'POST', body: { name: 'Bank', type: 'BANK', openingBalance: 1_000_000 } })
    const { id } = await api<{ id: number }>('/accounts', { method: 'POST', body: { name: 'Empty', type: 'E_WALLET', openingBalance: 0 } })
    setPref('qrAccountId', String(id))
    const onUnsavedPayment = jest.fn()
    const onSaved = await renderPay(jest.fn(), onUnsavedPayment)
    await scanAndTransfer()
    await comeBack()
    await fireEvent.press(await screen.findByText('Transferred'))

    // The account the app tracks holds less than was sent: the API refuses the expense,
    // and the screen is told the money left without a record, so it can hold the person there.
    expect(await screen.findByText(/"Empty"/)).toBeTruthy()
    await waitFor(() => expect(screen.queryByText('Transfer')).toBeNull())
    expect(await savedTransactions()).toHaveLength(0)
    expect(onUnsavedPayment).toHaveBeenLastCalledWith(true)

    await fireEvent.press(screen.getByLabelText('Bank'))
    await fireEvent.press(screen.getByText('Save transaction'))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(Linking.openURL).toHaveBeenCalledTimes(1)
    expect(await savedTransactions()).toHaveLength(1)
    expect(onUnsavedPayment).toHaveBeenLastCalledWith(false)
  })

  it('says why a code is refused and scans again', async () => {
    await renderPay()
    await scan(DYNAMIC_MB.replace('0123456789', '0123456788'))

    expect(await screen.findByText('This QR code is not a VietQR bank transfer')).toBeTruthy()
    expect(screen.getByTestId('camera').props.onBarcodeScanned).toBeUndefined()
    await fireEvent.press(screen.getByText('Scan again'))
    expect(screen.getByTestId('camera').props.onBarcodeScanned).toBeDefined()
  })

  it('lets the person enter a payment by hand when the code is not VietQR', async () => {
    const onSaved = await renderPay()
    await scan('https://example.com/pay')
    await fireEvent.press(await screen.findByText('Enter it myself'))

    expect(await screen.findByText(/No recipient was read/)).toBeTruthy()
    expect(screen.getByLabelText('Amount').props.value).toBe('')
    expect(screen.getByLabelText('Ngân hàng').props.accessibilityState.checked).toBe(true)
    await fireEvent.changeText(screen.getByLabelText('Amount'), '30000')
    await fireEvent.press(screen.getByLabelText('Ăn uống'))
    await fireEvent.press(screen.getByText('Transfer'))

    await waitFor(() => expect(Linking.openURL).toHaveBeenCalled())
    // No code, no image: the bank app only opens.
    expect(openedApp()).toBe('mbbank://')
    expect(Asset.create).not.toHaveBeenCalled()
    await comeBack()
    await fireEvent.press(await screen.findByText('Transferred'))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(await savedTransactions()).toEqual([expect.objectContaining({ amount: 30000 })])
  })

  it('explains the camera and asks for it when it is not allowed yet', async () => {
    const request = jest.fn()
    jest.mocked(useCameraPermissions).mockReturnValue([{ granted: false, canAskAgain: true } as never, request, jest.fn()])
    await renderPay()

    expect(screen.getByText(/The camera is used to read the payment code/)).toBeTruthy()
    await fireEvent.press(screen.getByText('Allow the camera'))
    expect(request).toHaveBeenCalled()
  })
})
