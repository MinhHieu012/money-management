import type { ReactNode } from 'react'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '../../components/Modal'
import type { OpenTransactionOptions } from './TransactionDialog'
import { TransactionDialogContext } from './TransactionDialog'
import { TransactionForm } from './TransactionForm'

export function TransactionDialogProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const [options, setOptions] = useState<OpenTransactionOptions | null>(null)
  const open = useCallback((next: OpenTransactionOptions = {}) => setOptions(next), [])
  const close = () => setOptions(null)

  return (
    <TransactionDialogContext.Provider value={open}>
      {children}
      <Modal
        open={options !== null}
        onClose={close}
        title={options?.transaction ? t('transactions.editTitle') : t('transactions.addTitle')}
      >
        {options && (
          <TransactionForm
            transaction={options.transaction}
            defaults={options.defaults}
            onCancel={close}
            onSaved={(saved) => {
              options.onSaved?.(saved)
              close()
            }}
          />
        )}
      </Modal>
    </TransactionDialogContext.Provider>
  )
}
