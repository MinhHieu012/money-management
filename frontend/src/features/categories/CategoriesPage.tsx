import clsx from 'clsx'
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from 'lucide-react'
import type { FormEvent } from 'react'
import { useState } from 'react'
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
import { Button, Card, CategoryIcon, EmptyState, Field, IconButton, Input, PageHeader, QueryView, Segmented, Select, Skeleton } from '../../components/ui'
import { formatMonth, monthOf, monthRange, today } from '../../lib/date'
import { formatMoney } from '../../lib/money'

const TYPE_OPTIONS = [
  { value: 'EXPENSE', label: 'Chi tiêu' },
  { value: 'INCOME', label: 'Thu nhập' },
] as const

const ICONS = ['🍜', '☕', '🛒', '🚗', '⛽', '🏠', '💡', '🛍️', '👕', '💊', '🏥', '🎮', '🎬', '✈️', '📚', '🎓', '💰', '📈', '💼', '🎁', '💵', '🐶', '👶', '💪', '📱', '🧾', '🎉', '📦']
const COLORS = ['#F97316', '#EF4444', '#EC4899', '#8B5CF6', '#3B82F6', '#14B8A6', '#22C55E', '#EAB308', '#92400E', '#64748B']

function CategoryForm({ category, type, onDone }: { category?: Category; type: TransactionType; onDone: () => void }) {
  const create = useCreateCategory()
  const update = useUpdateCategory()
  const [name, setName] = useState(category?.name ?? '')
  const [icon, setIcon] = useState(category?.icon ?? ICONS[0])
  const [color, setColor] = useState(category?.color ?? COLORS[0])
  const [submitted, setSubmitted] = useState(false)

  const nameError = name.trim() === '' ? 'Nhập tên danh mục' : name.trim().length > 50 ? 'Tên tối đa 50 ký tự' : undefined

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (nameError) return
    const values = { name: name.trim(), icon, color }
    try {
      if (category) await update.mutateAsync({ id: category.id, ...values })
      else await create.mutateAsync({ ...values, type })
      toast.success(category ? 'Đã cập nhật danh mục' : 'Đã tạo danh mục')
      onDone()
    } catch (error) {
      toast.error(error instanceof ApiError && error.status === 409 ? 'Đã có danh mục trùng tên (có thể đang được lưu trữ)' : errorMessage(error))
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <CategoryIcon icon={icon} color={color} className="size-12 text-2xl" />
        <Field label="Tên danh mục" error={submitted ? nameError : undefined} className="flex-1">
          {(control) => <Input {...control} value={name} maxLength={50} autoFocus onChange={(e) => setName(e.target.value)} />}
        </Field>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Biểu tượng</legend>
        <div className="flex flex-wrap gap-1.5">
          {ICONS.map((option) => (
            <label
              key={option}
              className={clsx(
                'flex size-10 cursor-pointer items-center justify-center rounded-xl border text-lg has-focus-visible:outline-2 has-focus-visible:outline-fg',
                option === icon ? 'border-fg bg-surface-2' : 'border-transparent hover:bg-surface-2',
              )}
            >
              <input type="radio" name="icon" className="sr-only" aria-label={`Biểu tượng ${option}`} checked={option === icon} onChange={() => setIcon(option)} />
              <span aria-hidden>{option}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Màu</legend>
        <div className="flex flex-wrap items-center gap-2">
          {COLORS.map((option) => (
            <label
              key={option}
              className={clsx(
                'size-8 cursor-pointer rounded-full border-2 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-fg',
                option === color ? 'border-fg' : 'border-transparent',
              )}
              style={{ backgroundColor: option }}
            >
              <input type="radio" name="color" className="sr-only" aria-label={`Màu ${option}`} checked={option === color} onChange={() => setColor(option)} />
            </label>
          ))}
          <input type="color" aria-label="Màu tùy chọn" value={color} onChange={(e) => setColor(e.target.value)} className="size-8 cursor-pointer rounded-full bg-transparent" />
        </div>
      </fieldset>

      <ModalActions>
        <Button onClick={onDone}>Hủy</Button>
        <Button type="submit" variant="primary" loading={create.isPending || update.isPending}>
          {category ? 'Lưu thay đổi' : 'Tạo danh mục'}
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
        <strong className="text-fg">
          {category.icon} {category.name}
        </strong>{' '}
        đang có {transactionCount} giao dịch, nên không thể xóa ngay. Hãy chọn một trong hai cách:
      </p>

      <div className="rounded-xl border border-line p-4">
        <p className="font-semibold">Lưu trữ danh mục</p>
        <p className="mt-1 mb-3 text-muted">Danh mục ẩn khỏi form nhập, các giao dịch cũ và thống kê giữ nguyên. Có thể khôi phục bất cứ lúc nào.</p>
        <Button loading={archive.isPending} onClick={() => void run(archive.mutateAsync({ id: category.id, archived: true }), 'Đã lưu trữ danh mục')}>
          <Archive className="size-4" aria-hidden />
          Lưu trữ
        </Button>
      </div>

      <div className="rounded-xl border border-line p-4">
        <p className="font-semibold">Chuyển giao dịch rồi xóa</p>
        <p className="mt-1 mb-3 text-muted">Toàn bộ giao dịch được chuyển sang danh mục khác, sau đó danh mục này bị xóa hẳn.</p>
        <div className="flex flex-wrap gap-2">
          <Select aria-label="Danh mục nhận giao dịch" className="min-w-40 flex-1" value={reassignTo} onChange={(e) => setReassignTo(e.target.value)}>
            <option value="" disabled>
              Chọn danh mục nhận
            </option>
            {others.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>
            ))}
          </Select>
          <Button
            variant="danger"
            disabled={reassignTo === ''}
            loading={remove.isPending}
            onClick={() => void run(remove.mutateAsync({ id: category.id, reassignTo: Number(reassignTo) }), 'Đã chuyển giao dịch và xóa danh mục')}
          >
            <Trash2 className="size-4" aria-hidden />
            Chuyển và xóa
          </Button>
        </div>
      </div>
    </div>
  )
}

export function CategoriesPage() {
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
      title: 'Xóa danh mục?',
      message: (
        <>
          Bạn sắp xóa danh mục{' '}
          <strong className="text-fg">
            {category.icon} {category.name}
          </strong>
          .
        </>
      ),
      confirmLabel: 'Xóa',
      danger: true,
    })
    if (!confirmed) return
    try {
      await remove.mutateAsync({ id: category.id })
      toast.success('Đã xóa danh mục')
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
      { onSuccess: () => toast.success('Đã khôi phục danh mục'), onError: (error) => toast.error(errorMessage(error)) },
    )

  return (
    <>
      <PageHeader
        title="Danh mục"
        description="Nhóm các khoản thu chi để biết tiền đến từ đâu và đi đâu."
        actions={
          <Button variant="primary" onClick={() => setForm({})}>
            <Plus className="size-4" aria-hidden />
            Thêm danh mục
          </Button>
        }
      />

      <Segmented label="Loại danh mục" options={TYPE_OPTIONS} value={type} onChange={setType} className="mb-4" />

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
                  <EmptyState title="Chưa có danh mục nào" description="Tạo danh mục để phân loại giao dịch." />
                </Card>
              ) : (
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {active.map((category) => (
                    <li key={category.id} className="flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-surface p-4">
                      <CategoryIcon icon={category.icon} color={category.color} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{category.name}</p>
                        <p className="tabular truncate text-sm text-muted">
                          {formatMonth(month)}: {formatMoney(amountOf(category.id))}
                        </p>
                      </div>
                      <IconButton label={`Sửa danh mục ${category.name}`} onClick={() => setForm({ category })}>
                        <Pencil className="size-4" aria-hidden />
                      </IconButton>
                      <IconButton label={`Xóa danh mục ${category.name}`} onClick={() => void deleteCategory(category)}>
                        <Trash2 className="size-4" aria-hidden />
                      </IconButton>
                    </li>
                  ))}
                </ul>
              )}

              {archived.length > 0 && (
                <section className="mt-8">
                  <h2 className="mb-3 text-base font-semibold">Đã lưu trữ</h2>
                  <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {archived.map((category) => (
                      <li key={category.id} className="flex min-w-0 items-center gap-3 rounded-2xl border border-dashed border-line p-4">
                        <CategoryIcon icon={category.icon} color={category.color} className="opacity-60" />
                        <p className="min-w-0 flex-1 truncate font-medium text-muted">{category.name}</p>
                        <Button size="sm" onClick={() => restore(category)}>
                          <ArchiveRestore className="size-4" aria-hidden />
                          Khôi phục
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <Modal open={inUse !== null} onClose={() => setInUse(null)} title="Danh mục đang được sử dụng">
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

      <Modal open={form !== null} onClose={() => setForm(null)} title={form?.category ? 'Sửa danh mục' : `Thêm danh mục ${type === 'EXPENSE' ? 'chi tiêu' : 'thu nhập'}`}>
        {form && <CategoryForm category={form.category} type={type} onDone={() => setForm(null)} />}
      </Modal>
    </>
  )
}
