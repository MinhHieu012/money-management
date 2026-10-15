import clsx from 'clsx'
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from 'lucide-react'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ApiError, errorMessage } from '../../api/client'
import {
  useArchiveCategory,
  useCategories,
  useCategoryStats,
  useCreateCategory,
  useDeleteCategory,
  useUpdateCategory,
} from '../../api/hooks'
import type { Category, TransactionType } from '../../api/types'
import { useConfirm } from '../../components/confirm'
import { Modal, ModalActions } from '../../components/Modal'
import { Button, Card, CategoryIcon, EmptyState, Field, IconButton, Input, PageHeader, QueryView, Rich, Segmented, Select, Skeleton } from '../../components/ui'
import { formatMonth, monthOf, monthRange, today } from '../../lib/date'
import { CATEGORY_ICON_NAMES, categoryText } from '../../lib/categoryIcons'
import { formatMoney } from '../../lib/money'

const NAME_MAX = 50

// Away from the red and green of expenses and income, and apart in lightness as well as hue.
const COLORS = ['#E8590C', '#1971C2', '#5F3DC4', '#D6336C', '#0C8599', '#AE3EC9', '#9C6F00', '#364FC7', '#7950F2', '#F08C00', '#868E96']

function CategoryForm({ category, type, onDone }: { category?: Category; type: TransactionType; onDone: () => void }) {
  const { t } = useTranslation()
  const create = useCreateCategory()
  const update = useUpdateCategory()
  const [name, setName] = useState(category?.name ?? '')
  const [icon, setIcon] = useState(category?.icon ?? CATEGORY_ICON_NAMES[0])
  const [color, setColor] = useState(category?.color ?? COLORS[0])
  const [submitted, setSubmitted] = useState(false)

  const nameError = name.trim() === '' ? t('categories.errorName') : name.trim().length > NAME_MAX ? t('categories.errorNameLength', { max: NAME_MAX }) : undefined

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (nameError) return
    const values = { name: name.trim(), icon, color }
    try {
      if (category) await update.mutateAsync({ id: category.id, ...values })
      else await create.mutateAsync({ ...values, type })
      toast.success(category ? t('categories.updated') : t('categories.created'))
      onDone()
    } catch (error) {
      toast.error(error instanceof ApiError && error.status === 409 ? t('categories.errorDuplicate') : errorMessage(error))
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <CategoryIcon icon={icon} color={color} className="size-12 text-2xl" />
        <Field label={t('categories.formName')} error={submitted ? nameError : undefined} className="flex-1">
          {(control) => <Input {...control} value={name} maxLength={NAME_MAX} autoFocus onChange={(e) => setName(e.target.value)} />}
        </Field>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">{t('categories.formIcon')}</legend>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_ICON_NAMES.map((option) => (
            <label
              key={option}
              className={clsx(
                'flex size-10 cursor-pointer items-center justify-center rounded-xl border text-lg has-focus-visible:outline-2 has-focus-visible:outline-ring',
                option === icon ? 'border-fg bg-surface-2' : 'border-transparent hover:bg-surface-2',
              )}
            >
              <input type="radio" name="icon" className="sr-only" aria-label={t('categories.formIconOption', { icon: option })} checked={option === icon} onChange={() => setIcon(option)} />
              <CategoryIcon icon={option} color={color} className="size-8 rounded-lg" />
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">{t('categories.formColor')}</legend>
        <div className="flex flex-wrap items-center gap-2">
          {COLORS.map((option) => (
            <label
              key={option}
              className={clsx(
                'size-8 cursor-pointer rounded-pill border-2 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
                option === color ? 'border-fg' : 'border-transparent',
              )}
              style={{ backgroundColor: option }}
            >
              <input type="radio" name="color" className="sr-only" aria-label={t('categories.formColorOption', { color: option })} checked={option === color} onChange={() => setColor(option)} />
            </label>
          ))}
          <input type="color" aria-label={t('categories.formCustomColor')} value={color} onChange={(e) => setColor(e.target.value)} className="size-8 cursor-pointer rounded-pill bg-transparent" />
        </div>
      </fieldset>

      <ModalActions>
        <Button onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="submit" variant="primary" loading={create.isPending || update.isPending}>
          {category ? t('common.saveChanges') : t('categories.formCreate')}
        </Button>
      </ModalActions>
    </form>
  )
}

interface InUseDialogProps {
  /** The category that could not be deleted, with how many transactions use it */
  target: { category: Category; transactionCount: number }
  others: Category[]
  onDone: () => void
}

/** A category with transactions is never deleted outright: archive it, or move the transactions first. */
function InUseForm({ target, others, onDone }: InUseDialogProps) {
  const { t } = useTranslation()
  const archive = useArchiveCategory()
  const remove = useDeleteCategory()
  const [reassignTo, setReassignTo] = useState('')
  const { category, transactionCount } = target

  const run = (promise: Promise<unknown>, success: string) =>
    promise.then(
      () => {
        toast.success(success)
        onDone()
      },
      (error: unknown) => toast.error(errorMessage(error)),
    )

  return (
    <div className="flex flex-col gap-5 text-sm">
      <p className="text-muted">
        <Rich i18nKey="categories.inUseIntro" count={transactionCount} values={{ name: categoryText(category) }} />
      </p>

      <div className="rounded-xl border border-line p-4">
        <p className="font-semibold">{t('categories.archiveTitle')}</p>
        <p className="mt-1 mb-3 text-muted">{t('categories.archiveDescription')}</p>
        <Button loading={archive.isPending} onClick={() => void run(archive.mutateAsync({ id: category.id, archived: true }), t('categories.archived'))}>
          <Archive className="size-4" aria-hidden />
          {t('categories.archiveAction')}
        </Button>
      </div>

      <div className="rounded-xl border border-line p-4">
        <p className="font-semibold">{t('categories.reassignTitle')}</p>
        <p className="mt-1 mb-3 text-muted">{t('categories.reassignDescription')}</p>
        <div className="flex flex-wrap gap-2">
          <Select aria-label={t('categories.reassignLabel')} className="min-w-40 flex-1" value={reassignTo} onChange={(e) => setReassignTo(e.target.value)}>
            <option value="" disabled>
              {t('categories.reassignPlaceholder')}
            </option>
            {others.map((c) => (
              <option key={c.id} value={c.id}>
                {categoryText(c)}
              </option>
            ))}
          </Select>
          <Button
            variant="danger"
            disabled={reassignTo === ''}
            loading={remove.isPending}
            onClick={() => void run(remove.mutateAsync({ id: category.id, reassignTo: Number(reassignTo) }), t('categories.reassigned'))}
          >
            <Trash2 className="size-4" aria-hidden />
            {t('categories.reassignAction')}
          </Button>
        </div>
      </div>
    </div>
  )
}

export function CategoriesPage() {
  const { t } = useTranslation()
  const [type, setType] = useState<TransactionType>('EXPENSE')
  const [form, setForm] = useState<{ category?: Category } | null>(null)
  const [inUse, setInUse] = useState<InUseDialogProps['target'] | null>(null)
  const month = monthOf(today())
  const categories = useCategories({ type, includeArchived: true })
  const stats = useCategoryStats(monthRange(month), type)
  const remove = useDeleteCategory()
  const archive = useArchiveCategory()
  const confirm = useConfirm()

  const amountOf = (id: number) => stats.data?.items.find((item) => item.category.id === id)?.amount ?? 0

  const deleteCategory = async (category: Category) => {
    const confirmed = await confirm({
      title: t('categories.deleteTitle'),
      message: <Rich i18nKey="categories.deleteMessage" values={{ name: categoryText(category) }} />,
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    try {
      await remove.mutateAsync({ id: category.id })
      toast.success(t('categories.deleted'))
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setInUse({ category, transactionCount: Number(error.body.transactionCount) })
      } else {
        toast.error(errorMessage(error))
      }
    }
  }

  const restore = (category: Category) =>
    archive.mutate(
      { id: category.id, archived: false },
      { onSuccess: () => toast.success(t('categories.restored')), onError: (error) => toast.error(errorMessage(error)) },
    )

  return (
    <>
      <PageHeader
        title={t('categories.title')}
        description={t('categories.description')}
        actions={
          <Button variant="primary" onClick={() => setForm({})}>
            <Plus className="size-4" aria-hidden />
            {t('categories.add')}
          </Button>
        }
      />

      <Segmented
        label={t('categories.typeLabel')}
        options={[
          { value: 'EXPENSE', label: t('common.expense') },
          { value: 'INCOME', label: t('common.income') },
        ]}
        value={type}
        onChange={setType}
        className="mb-4"
      />

      <QueryView
        query={categories}
        loading={
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy>
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-20" />
            ))}
          </div>
        }
      >
        {(data) => {
          const active = data.filter((c) => !c.archived)
          const archived = data.filter((c) => c.archived)
          return (
            <>
              {active.length === 0 ? (
                <Card>
                  <EmptyState title={t('categories.emptyTitle')} description={t('categories.emptyDescription')} />
                </Card>
              ) : (
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {active.map((category) => (
                    <li key={category.id} className="panel flex min-w-0 items-center gap-3 rounded-2xl border p-4">
                      <CategoryIcon icon={category.icon} color={category.color} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{category.name}</p>
                        <p className="tabular truncate text-sm text-muted">
                          {formatMonth(month)}: {formatMoney(amountOf(category.id))}
                        </p>
                      </div>
                      <IconButton label={t('categories.editItem', { name: category.name })} onClick={() => setForm({ category })}>
                        <Pencil className="size-4" aria-hidden />
                      </IconButton>
                      <IconButton label={t('categories.deleteItem', { name: category.name })} onClick={() => void deleteCategory(category)}>
                        <Trash2 className="size-4" aria-hidden />
                      </IconButton>
                    </li>
                  ))}
                </ul>
              )}

              {archived.length > 0 && (
                <section className="mt-8">
                  <h2 className="mb-3 text-base font-semibold">{t('categories.archivedTitle')}</h2>
                  <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {archived.map((category) => (
                      <li key={category.id} className="flex min-w-0 items-center gap-3 rounded-2xl border border-dashed border-line p-4">
                        <CategoryIcon icon={category.icon} color={category.color} className="opacity-60" />
                        <p className="min-w-0 flex-1 truncate font-medium text-muted">{category.name}</p>
                        <Button size="sm" onClick={() => restore(category)}>
                          <ArchiveRestore className="size-4" aria-hidden />
                          {t('categories.restore')}
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <Modal open={inUse !== null} onClose={() => setInUse(null)} title={t('categories.inUseTitle')}>
                {inUse && (
                  <InUseForm
                    target={inUse}
                    others={active.filter((c) => c.id !== inUse.category.id)}
                    onDone={() => setInUse(null)}
                  />
                )}
              </Modal>
            </>
          )
        }}
      </QueryView>

      <Modal open={form !== null} onClose={() => setForm(null)} title={form?.category ? t('categories.editTitle') : type === 'EXPENSE' ? t('categories.addExpenseTitle') : t('categories.addIncomeTitle')}>
        {form && <CategoryForm category={form.category} type={type} onDone={() => setForm(null)} />}
      </Modal>
    </>
  )
}
