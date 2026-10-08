import { createContext, useContext } from 'react'
import type { Transaction, TransactionInput } from '../../api/types'

export interface OpenTransactionOptions {
  /** Edit this transaction; omit to add a new one */
  transaction?: Transaction
  /** Initial values for a new transaction */
  defaults?: Partial<TransactionInput>
  onSaved?: (transaction: Transaction) => void
}

export const TransactionDialogContext = createContext<((options?: OpenTransactionOptions) => void) | null>(null)

/** Opens the add/edit transaction dialog from anywhere in the app. */
export function useTransactionDialog() {
  const open = useContext(TransactionDialogContext)
  if (!open) throw new Error('useTransactionDialog must be used inside TransactionDialogProvider')
  return open
}
