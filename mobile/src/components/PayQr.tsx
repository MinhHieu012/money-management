import { CameraView, useCameraPermissions } from 'expo-camera'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AppState, Linking, StyleSheet, View } from 'react-native'
import { errorMessage } from '../api/client'
import { useAccounts, usePaymentMethods, usePaymentQrPreview } from '../api/hooks'
import type { Account, PaymentMethod, PaymentQr, Transaction } from '../api/types'
import { bankApp, bankAppLink, bankAppOptions, savedQrAccountId } from '../lib/bankApps'
import { getPref } from '../lib/storage'
import { useTheme } from '../lib/theme'
import { useConfirm, useToast } from './overlay'
import type { TransactionFormValues } from './TransactionForm'
import { TransactionForm } from './TransactionForm'
import { Button, Card, Chips, ErrorState, ErrorText, ListSkeleton, T } from './ui'

/** The payment method a bank transfer is recorded with: the seeded "Ngân hàng", found by its icon or name. */
const bankMethod = (methods: PaymentMethod[]) =>
  methods.find((method) => method.icon === '🏦') ?? methods.find((method) => method.name === 'Ngân hàng')

// ponytail: a guess at how long a bank app (or the browser hop through dl.vietqr.io) takes to
// cover this app; raise it if slow phones report "could not be opened" for an app that did open.
const LEAVE_WITHIN_MS = 3000

/**
 * Resolves true when the app went to the background and came back, false when it never left
 * within LEAVE_WITHIN_MS: then the link opened nothing, and waiting longer would hang the form.
 */
function nextReturn() {
  let stop = () => {}
  const returned = new Promise<boolean>((resolve) => {
    let left = false
    const finish = (value: boolean) => {
      stop()
      resolve(value)
    }
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') left = true
      else if (left) finish(true)
    })
    const timer = setTimeout(() => {
      if (!left) finish(false)
    }, LEAVE_WITHIN_MS)
    stop = () => {
      clearTimeout(timer)
      subscription.remove()
    }
  })
  return { returned, stop }
}

/**
 * Scan a payment code, then pay it in a bank app and record it. The transaction is saved only
 * once the person comes back and says the transfer went through.
 */
export function PayQr({
  onSaved,
  onUnsavedPayment,
}: {
  onSaved: (transaction: Transaction) => void
  /** Told when the money was sent but the expense is not saved yet, so the screen can hold the person there */
  onUnsavedPayment?: (unsaved: boolean) => void
}) {
  const methods = usePaymentMethods()
  const accounts = useAccounts()
  // undefined: still scanning. null: entered by hand, with no recipient read from a code.
  const [recipient, setRecipient] = useState<PaymentQr | null | undefined>(undefined)

  if (recipient === undefined) return <Scanner onRead={setRecipient} />
  if (methods.data && accounts.data) {
    return (
      <PayForm
        recipient={recipient}
        methods={methods.data}
        accounts={accounts.data}
        onUnsavedPayment={onUnsavedPayment}
        onSaved={(transaction) => {
          onUnsavedPayment?.(false)
          onSaved(transaction)
        }}
      />
    )
  }
  if (methods.isError || accounts.isError) {
    return (
      <ErrorState
        error={methods.error ?? accounts.error}
        onRetry={() => {
          void methods.refetch()
          void accounts.refetch()
        }}
      />
    )
  }
  return (
    <View style={styles.padded}>
      <ListSkeleton rows={4} />
    </View>
  )
}

function Scanner({ onRead }: { onRead: (recipient: PaymentQr | null) => void }) {
  const { t } = useTranslation()
  const { c } = useTheme()
  const [permission, requestPermission] = useCameraPermissions()
  const preview = usePaymentQrPreview()
  const [problem, setProblem] = useState<string | null>(null)

  if (!permission) return null
  if (!permission.granted) {
    return (
      <View style={styles.padded}>
        <T>{t('m.qr.cameraNeeded')}</T>
        {permission.canAskAgain ? (
          <Button variant="primary" onPress={() => void requestPermission()}>
            {t('m.qr.allowCamera')}
          </Button>
        ) : (
          <Button variant="primary" onPress={() => void Linking.openSettings()}>
            {t('m.qr.openSettings')}
          </Button>
        )}
        <Button onPress={() => onRead(null)}>{t('m.qr.enterManually')}</Button>
      </View>
    )
  }

  // The camera reports the same code many times a second: one read at a time, none after a refusal.
  const scanning = !preview.isPending && problem === null
  return (
    <View style={[styles.fill, { backgroundColor: c.bg }]}>
      <CameraView
        style={styles.fill}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={
          scanning
            ? ({ data }) =>
                preview.mutate(data, {
                  onSuccess: onRead,
                  onError: (error) => setProblem(errorMessage(error)),
                })
            : undefined
        }
      />
      <View style={[styles.panel, { backgroundColor: c.surface, borderColor: c.line }]}>
        {problem === null ? (
          <T size="sm" color="muted">
            {t('m.qr.pointCamera')}
          </T>
        ) : (
          <>
            <ErrorText>{problem}</ErrorText>
            <Button variant="primary" onPress={() => setProblem(null)}>
              {t('m.qr.scanAgain')}
            </Button>
            <Button onPress={() => onRead(null)}>{t('m.qr.enterManually')}</Button>
          </>
        )}
      </View>
    </View>
  )
}

interface PayFormProps {
  recipient: PaymentQr | null
  methods: PaymentMethod[]
  accounts: Account[]
  onUnsavedPayment?: (unsaved: boolean) => void
  onSaved: (transaction: Transaction) => void
}

function PayForm({ recipient, methods, accounts, onUnsavedPayment, onSaved }: PayFormProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const confirm = useConfirm()
  const preferredApp = getPref('qrBankApp')
  const [app, setApp] = useState(bankApp(preferredApp)?.id ?? '')
  // Once the person says the money was sent, a refused save is retried without paying again.
  const transferred = useRef(false)
  const [paid, setPaid] = useState(false)

  const accountId = savedQrAccountId(accounts)
  const chosen = bankApp(app)
  const fillsIn = !!chosen?.autofill && !!recipient?.bankCode

  const payFirst = async (values: TransactionFormValues) => {
    if (transferred.current) return true
    // The code's own content goes to the bank (an order reference must reach the shop); without one, the note does.
    const link = bankAppLink(app, recipient, values.amount, recipient?.note ?? values.note)
    const back = nextReturn()
    try {
      await Linking.openURL(link)
    } catch {
      back.stop()
      toast.error(t('m.qr.openFailed'))
      return false
    }
    if (!(await back.returned)) {
      toast.error(t('m.qr.openFailed'))
      return false
    }
    const done = await confirm({
      title: t('m.qr.doneTitle'),
      message: t('m.qr.doneMessage'),
      confirmLabel: t('m.qr.done'),
      cancelLabel: t('m.qr.notYet'),
    })
    if (done) {
      transferred.current = true
      setPaid(true)
      onUnsavedPayment?.(true)
    }
    return done
  }

  const header = (
    <>
      <Card>
        <T size="sm" color="muted">
          {t('m.qr.recipient')}
        </T>
        {recipient ? (
          <>
            {recipient.name && <T weight="600">{recipient.name}</T>}
            <T tabular>
              {recipient.bankName} · {recipient.accountNumber}
            </T>
          </>
        ) : (
          <T size="sm">{t('m.qr.noRecipient')}</T>
        )}
      </Card>
      {!bankApp(preferredApp) && (
        <Chips
          label={t('m.qr.bankApp')}
          options={bankAppOptions}
          value={app}
          onChange={setApp}
        />
      )}
      {!chosen ? (
        <T size="sm" color="muted">
          {t('m.qr.chooseApp')}
        </T>
      ) : (
        !fillsIn && (
          <T size="sm" color="muted">
            {t('m.qr.opensOnly', { app: chosen.name })}
          </T>
        )
      )}
    </>
  )

  return (
    <TransactionForm
      header={header}
      defaults={{
        type: 'EXPENSE',
        amount: recipient?.amount ?? undefined,
        note: recipient?.note ?? undefined,
        accountId,
        paymentMethodId: bankMethod(methods)?.id,
      }}
      beforeSave={payFirst}
      submitLabel={paid ? undefined : t('m.qr.transfer')}
      submitDisabled={!chosen}
      onSaved={onSaved}
    />
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  padded: { padding: 16, gap: 12 },
  panel: { padding: 16, gap: 12, borderTopWidth: 1 },
})
