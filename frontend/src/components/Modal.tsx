import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ConfirmOptions } from './confirm'
import { ConfirmContext } from './confirm'
import { Button, IconButton } from './ui'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}

/**
 * A dialog on the native <dialog>: the browser traps focus, closes on Escape and
 * restores focus to the element that opened it.
 *
 * On phones it is a bottom sheet (full width, anchored to the bottom, so its actions
 * sit under the thumb); from `md` up it is a centred panel.
 */
export function Modal({ open, onClose, title, children }: ModalProps) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      // A click that lands on the dialog element itself is a click on the backdrop.
      onClick={(event) => event.target === ref.current && onClose()}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-full overflow-y-auto rounded-t-3xl border border-line bg-pop p-0 text-fg shadow-pop md:m-auto md:max-h-[calc(100dvh-2rem)] md:max-w-lg md:rounded-2xl"
    >
      {open && (
        <div className="px-5 pt-2 pb-5 md:p-6">
          <div className="mx-auto mb-2 h-1 w-10 rounded-pill bg-line md:hidden" aria-hidden />
          <div className="mb-4 flex items-center justify-between gap-3 md:mb-5">
            <h2 id={titleId} className="text-lg font-bold">
              {title}
            </h2>
            <IconButton label={t('common.close')} onClick={onClose} className="-mr-2">
              <X className="size-5" aria-hidden />
            </IconButton>
          </div>
          {children}
        </div>
      )}
    </dialog>
  )
}

/**
 * The buttons that finish a dialog. In a bottom sheet they stay pinned to the bottom
 * edge, side by side and full width, clear of the home indicator.
 */
export function ModalActions({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 -mx-5 mt-6 -mb-5 flex flex-wrap gap-2 border-t border-line bg-pop px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] *:flex-1 md:static md:m-0 md:mt-6 md:justify-end md:border-0 md:p-0 md:*:flex-none">
      {children}
    </div>
  )
}

/** Renders the single confirmation dialog that `useConfirm()` drives. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<(confirmed: boolean) => void>(undefined)

  const confirm = useCallback((next: ConfirmOptions) => {
    setOptions(next)
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve
    })
  }, [])

  const settle = (confirmed: boolean) => {
    resolver.current?.(confirmed)
    resolver.current = undefined
    setOptions(null)
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal open={options !== null} onClose={() => settle(false)} title={options?.title ?? ''}>
        <div className="text-sm text-muted">{options?.message}</div>
        <ModalActions>
          <Button onClick={() => settle(false)}>{t('common.cancel')}</Button>
          <Button variant={options?.danger ? 'danger' : 'primary'} onClick={() => settle(true)} autoFocus>
            {options?.confirmLabel ?? t('common.confirm')}
          </Button>
        </ModalActions>
      </Modal>
    </ConfirmContext.Provider>
  )
}
