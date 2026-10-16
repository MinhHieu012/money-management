import { Download } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useCategories, usePaymentMethods } from '../../api/hooks'
import type { TransactionType } from '../../api/types'
import { Modal, ModalActions } from '../../components/Modal'
import { Button, Field, Input, Segmented, Select } from '../../components/ui'
import { monthRange } from '../../lib/date'
import { categoryText } from '../../lib/categoryIcons'
import { useSaveDownload } from './files'

type Scope = 'transactions' | 'all'

const NO_FILTERS = { type: '' as '' | TransactionType, from: '', to: '', categoryId: '', paymentMethodId: '' }

/** Picks what goes into the workbook. The API builds it from every matching record. */
export function ExcelExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const [scope, setScope] = useState<Scope>('transactions')
  const [filters, setFilters] = useState(NO_FILTERS)
  const categories = useCategories({ includeArchived: true })
  const methods = usePaymentMethods()
  const { save, pending } = useSaveDownload()

  const set = (changes: Partial<typeof NO_FILTERS>) => setFilters((current) => ({ ...current, ...changes }))
  const month =
    filters.from.endsWith('-01') && filters.to === monthRange(filters.from.slice(0, 7)).to ? filters.from.slice(0, 7) : ''
  const close = () => {
    setScope('transactions')
    setFilters(NO_FILTERS)
    onClose()
  }
  const exportFile = () =>
    save(
      {
        kind: 'excel',
        query:
          scope === 'all'
            ? { scope }
            : {
                scope,
                type: filters.type || undefined,
                from: filters.from || undefined,
                to: filters.to || undefined,
                categoryId: Number(filters.categoryId) || undefined,
                paymentMethodId: Number(filters.paymentMethodId) || undefined,
              },
      },
      close,
    )

  return (
    <Modal open={open} onClose={close} title={t('data.exportTitle')}>
      <div className="flex flex-col gap-4">
        <Segmented
          label={t('data.exportScope')}
          options={[
            { value: 'transactions', label: t('data.exportScopeTransactions') },
            { value: 'all', label: t('data.exportScopeAll') },
          ]}
          value={scope}
          onChange={setScope}
          className="w-full"
        />
        {scope === 'all' ? (
          <p className="text-sm text-muted">{t('data.exportAllHint')}</p>
        ) : (
          <>
            <p className="text-sm text-muted">{t('data.exportFilterHint')}</p>
            <Segmented
              label={t('transactions.typeLabel')}
              options={[
                { value: '', label: t('common.all') },
                { value: 'EXPENSE', label: t('common.expenseShort') },
                { value: 'INCOME', label: t('common.incomeShort') },
              ]}
              value={filters.type}
              // A category belongs to one type, so a choice made for the other type is dropped.
              onChange={(type) => set({ type, categoryId: '' })}
              className="w-full"
            />
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('common.month')} className="col-span-2">
                {(control) => (
                  <Input
                    type="month"
                    {...control}
                    value={month}
                    onChange={(event) => set(event.target.value ? monthRange(event.target.value) : { from: '', to: '' })}
                  />
                )}
              </Field>
              <Field label={t('common.fromDate')}>
                {(control) => (
                  <Input type="date" {...control} value={filters.from} max={filters.to || undefined} onChange={(event) => set({ from: event.target.value })} />
                )}
              </Field>
              <Field label={t('common.toDate')}>
                {(control) => (
                  <Input type="date" {...control} value={filters.to} min={filters.from || undefined} onChange={(event) => set({ to: event.target.value })} />
                )}
              </Field>
              <Field label={t('common.category')} className="col-span-2">
                {(control) => (
                  <Select {...control} value={filters.categoryId} onChange={(event) => set({ categoryId: event.target.value })}>
                    <option value="">{t('common.all')}</option>
                    {categories.data
                      ?.filter((c) => !filters.type || c.type === filters.type)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.archived ? t('transactions.archivedOption', { name: categoryText(c) }) : categoryText(c)}
                        </option>
                      ))}
                  </Select>
                )}
              </Field>
              <Field label={t('transactions.detailMethod')} className="col-span-2">
                {(control) => (
                  <Select {...control} value={filters.paymentMethodId} onChange={(event) => set({ paymentMethodId: event.target.value })}>
                    <option value="">{t('common.all')}</option>
                    {methods.data?.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.icon} {m.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
          </>
        )}
        <ModalActions>
          <Button onClick={close}>{t('common.cancel')}</Button>
          <Button variant="primary" loading={pending === 'excel'} onClick={exportFile}>
            <Download className="size-4" aria-hidden />
            {t('data.exportAction')}
          </Button>
        </ModalActions>
      </div>
    </Modal>
  )
}
