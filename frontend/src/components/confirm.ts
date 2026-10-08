import type { ReactNode } from 'react'
import { createContext, useContext } from 'react'

export interface ConfirmOptions {
  title: string
  message: ReactNode
  confirmLabel?: string
  danger?: boolean
}

export const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null)

/** `const confirm = useConfirm(); if (await confirm({ ... })) { ... }` */
export function useConfirm() {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('useConfirm must be used inside ConfirmProvider')
  return confirm
}
