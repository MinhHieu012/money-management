import { ArchiveRestore, Plus } from 'lucide-react-native'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { ApiError, errorMessage } from '../api/client'
import { useArchiveCategory, useCategories, useCategoryStats, useCreateCategory, useDeleteCategory, useUpdateCategory } from '../api/hooks'
import type { Category, TransactionType } from '../api/types'
import { Sheet, useConfirm, useToast } from '../components/overlay'
import { Button, Card, CategoryIcon, Chips, EmptyState, ErrorText, Field, Input, ListSkeleton, QueryView, Screen, Segmented, T } from '../components/ui'
import { formatMonth, monthOf, monthRange, today } from '../lib/date'
import { formatMoney } from '../lib/money'
import { plain } from '../lib/text'
import { useTheme } from '../lib/theme'

const NAME_MAX = 50

// The same choices as the web app, so a category looks the same on both.
const ICONS = ['🍜', '☕', '🛒', '🚗', '⛽', '🏠', '💡', '🛍️', '👕', '💊', '🏥', '🎮', '🎬', '✈️', '📚', '🎓', '💰', '📈', '💼', '🎁', '💵', '🐶', '👶', '💪', '📱', '🧾', '🎉', '📦']
const COLORS = ['#F97316', '#EF4444', '#EC4899', '#8B5CF6', '#3B82F6', '#14B8A6', '#22C55E', '#EAB308', '#92400E', '#64748B']

interface CategoryFormProps {
  category?: Category
  type: TransactionType
  onDone: () => void
  /** Called when the API refuses to delete a category that still has transactions */
  onInUse: (category: Category, transactionCount: number) => void
}

function CategoryForm({ category, type, onDone, onInUse }: CategoryFormProps) {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const toast = useToast()
  const confirm = useConfirm()
  const create = useCreateCategory()
  const update = useUpdateCategory()
  const remove = useDeleteCategory()
  const [name, setName] = useState(category?.name ?? '')
  const [icon, setIcon] = useState(category?.icon ?? ICONS[0])
  const [color, setColor] = useState(category?.color ?? COLORS[0])
  const [submitted, setSubmitted] = useState(false)
  const [failure, setFailure] = useState<string>()

  const trimmed = name.trim()
  const nameError = trimmed === '' ? t('categories.errorName') : trimmed.length > NAME_MAX ? t('categories.errorNameLength', { max: NAME_MAX }) : undefined
  // A colour picked on the web app outside this palette stays selectable here.
  const colors = COLORS.includes(color.toUpperCase()) ? COLORS : [...COLORS, color]

  const save = async () => {
    setSubmitted(true)
    if (nameError) return
    const values = { name: trimmed, icon, color }
    try {
      if (category) await update.mutateAsync({ id: category.id, ...values })
      else await create.mutateAsync({ ...values, type })
      toast.success(category ? t('categories.updated') : t('categories.created'))
      onDone()
    } catch (error) {
      setFailure(error instanceof ApiError && error.status === 409 ? t('categories.errorDuplicate') : errorMessage(error))
    }
  }

  const deleteCategory = async () => {
    if (!category) return
    const confirmed = await confirm({
      title: t('categories.deleteTitle'),
      message: plain(t('categories.deleteMessage', { name: `${category.icon} ${category.name}` })),
      confirmLabel: t('common.delete'),
      danger: true,
    })
    if (!confirmed) return
    try {
      await remove.mutateAsync({ id: category.id })
      toast.success(t('categories.deleted'))
      onDone()
    } catch (error) {
      // A category with transactions is never deleted outright; the API says how many it has.
      if (error instanceof ApiError && error.status === 409) onInUse(category, Number(error.body.transactionCount))
      else setFailure(errorMessage(error))
    }
  }

  return (
    <>
      <View style={styles.row}>
        <CategoryIcon icon={icon} color={color} size={48} />
        <View style={styles.grow}>
          <Field label={t('categories.formName')} error={submitted ? nameError : undefined}>
            <Input accessibilityLabel={t('categories.formName')} value={name} onChangeText={setName} maxLength={NAME_MAX} autoFocus={!category} />
          </Field>
        </View>
      </View>

      <Field label={t('categories.formIcon')}>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('categories.formIcon')} style={styles.wrap}>
          {ICONS.map((option) => (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityLabel={t('categories.formIconOption', { icon: option })}
              accessibilityState={{ selected: option === icon, checked: option === icon }}
              onPress={() => setIcon(option)}
              style={[styles.iconOption, { borderRadius: r.control, borderColor: option === icon ? c.fg : 'transparent', backgroundColor: option === icon ? c.surface2 : 'transparent' }]}
            >
              <Text style={styles.iconText}>{option}</Text>
            </Pressable>
          ))}
        </View>
      </Field>

      <Field label={t('categories.formColor')}>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('categories.formColor')} style={styles.wrap}>
          {colors.map((option) => {
            const selected = option.toUpperCase() === color.toUpperCase()
            return (
              <Pressable
                key={option}
                accessibilityRole="radio"
                accessibilityLabel={t('categories.formColorOption', { color: option })}
                accessibilityState={{ selected, checked: selected }}
                onPress={() => setColor(option)}
                style={[styles.colorOption, { borderRadius: r.pill, borderColor: selected ? c.fg : 'transparent' }]}
              >
                <View style={[styles.colorDot, { backgroundColor: option, borderRadius: r.pill }]} />
              </Pressable>
            )
          })}
        </View>
      </Field>

      {failure && <ErrorText>{failure}</ErrorText>}
      <Button variant="primary" loading={create.isPending || update.isPending} onPress={() => void save()}>
        {category ? t('common.saveChanges') : t('categories.formCreate')}
      </Button>
      {category && (
        <Button variant="danger" loading={remove.isPending} onPress={() => void deleteCategory()}>
          {t('common.delete')}
        </Button>
      )}
    </>
  )
}

interface InUseTarget {
  category: Category
  transactionCount: number
}

/** A category with transactions is never deleted outright: archive it, or move the transactions first. */
function InUseForm({ target, others, onDone }: { target: InUseTarget; others: Category[]; onDone: () => void }) {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const toast = useToast()
  const archive = useArchiveCategory()
  const remove = useDeleteCategory()
  const [reassignTo, setReassignTo] = useState<number>()
  const [failure, setFailure] = useState<string>()
  const { category, transactionCount } = target

  const run = (promise: Promise<unknown>, success: string) =>
    promise.then(
      () => {
        toast.success(success)
        onDone()
      },
      (error: unknown) => setFailure(errorMessage(error)),
    )
  const box = [styles.box, { borderColor: c.line, borderRadius: r.control }]

  return (
    <>
      <T size="sm" color="muted">
        {plain(t('categories.inUseIntro', { count: transactionCount, name: `${category.icon} ${category.name}` }))}
      </T>

      <View style={box}>
        <T weight="600">{t('categories.archiveTitle')}</T>
        <T size="sm" color="muted">
          {t('categories.archiveDescription')}
        </T>
        <Button loading={archive.isPending} onPress={() => void run(archive.mutateAsync({ id: category.id, archived: true }), t('categories.archived'))}>
          {t('categories.archiveAction')}
        </Button>
      </View>

      <View style={box}>
        <T weight="600">{t('categories.reassignTitle')}</T>
        <T size="sm" color="muted">
          {t('categories.reassignDescription')}
        </T>
        <Chips
          label={t('categories.reassignLabel')}
          options={others.map((other) => ({ value: other.id, label: other.name, icon: other.icon }))}
          value={reassignTo}
          onChange={setReassignTo}
        />
        <Button
          variant="danger"
          disabled={reassignTo === undefined}
          loading={remove.isPending}
          onPress={() => void run(remove.mutateAsync({ id: category.id, reassignTo }), t('categories.reassigned'))}
        >
          {t('categories.reassignAction')}
        </Button>
      </View>
      {failure && <ErrorText>{failure}</ErrorText>}
    </>
  )
}

export default function CategoriesScreen() {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const toast = useToast()
  const [type, setType] = useState<TransactionType>('EXPENSE')
  const [form, setForm] = useState<{ category?: Category } | null>(null)
  const [inUse, setInUse] = useState<InUseTarget | null>(null)
  const month = monthOf(today())
  const categories = useCategories({ type, includeArchived: true })
  const stats = useCategoryStats(monthRange(month), type)
  const archive = useArchiveCategory()

  const amountOf = (id: number) => stats.data?.items.find((item) => item.category.id === id)?.amount ?? 0
  const restore = (category: Category) =>
    archive.mutate(
      { id: category.id, archived: false },
      { onSuccess: () => toast.success(t('categories.restored')), onError: (error) => toast.error(errorMessage(error)) },
    )

  return (
    <Screen refresh={[categories, stats]}>
      <Segmented
        label={t('categories.typeLabel')}
        options={[
          { value: 'EXPENSE', label: t('common.expense') },
          { value: 'INCOME', label: t('common.income') },
        ]}
        value={type}
        onChange={setType}
      />
      <Button variant="primary" icon={<Plus size={18} color={c.accentFg} />} onPress={() => setForm({})}>
        {t('categories.add')}
      </Button>

      <QueryView query={categories} loading={<ListSkeleton rows={6} height={64} />}>
        {(data) => {
          const active = data.filter((category) => !category.archived)
          const archived = data.filter((category) => category.archived)
          return (
            <>
              {active.length === 0 ? (
                <Card>
                  <EmptyState title={t('categories.emptyTitle')} description={t('categories.emptyDescription')} />
                </Card>
              ) : (
                <Card style={styles.list}>
                  {active.map((category) => (
                    <Pressable
                      key={category.id}
                      accessibilityRole="button"
                      accessibilityLabel={t('categories.editItem', { name: category.name })}
                      onPress={() => setForm({ category })}
                      style={({ pressed }) => [styles.item, { opacity: pressed ? 0.6 : 1 }]}
                    >
                      <CategoryIcon icon={category.icon} color={category.color} />
                      <View style={styles.grow}>
                        <T weight="500" numberOfLines={1}>
                          {category.name}
                        </T>
                        <T size="sm" color="muted" tabular numberOfLines={1}>
                          {formatMonth(month)}: {formatMoney(amountOf(category.id))}
                        </T>
                      </View>
                    </Pressable>
                  ))}
                </Card>
              )}

              {archived.length > 0 && (
                <>
                  <T weight="600" accessibilityRole="header" style={styles.heading}>
                    {t('categories.archivedTitle')}
                  </T>
                  {archived.map((category) => (
                    <View key={category.id} style={[styles.archived, { borderColor: c.line, borderRadius: r.card }]}>
                      <CategoryIcon icon={category.icon} color={category.color} faded />
                      <T weight="500" color="muted" numberOfLines={1} style={styles.grow}>
                        {category.name}
                      </T>
                      <Button icon={<ArchiveRestore size={16} color={c.fg} />} onPress={() => restore(category)}>
                        {t('categories.restore')}
                      </Button>
                    </View>
                  ))}
                </>
              )}

              <Sheet open={inUse !== null} onClose={() => setInUse(null)} title={t('categories.inUseTitle')}>
                {inUse && (
                  <InUseForm
                    target={inUse}
                    others={active.filter((category) => category.id !== inUse.category.id)}
                    onDone={() => setInUse(null)}
                  />
                )}
              </Sheet>
            </>
          )
        }}
      </QueryView>

      <Sheet
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.category ? t('categories.editTitle') : type === 'EXPENSE' ? t('categories.addExpenseTitle') : t('categories.addIncomeTitle')}
      >
        {form && (
          <CategoryForm
            key={form.category?.id ?? 'new'}
            category={form.category}
            type={type}
            onDone={() => setForm(null)}
            onInUse={(category, transactionCount) => {
              setForm(null)
              setInUse({ category, transactionCount })
            }}
          />
        )}
      </Sheet>
    </Screen>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  iconOption: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  iconText: { fontSize: 20 },
  colorOption: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  colorDot: { width: 30, height: 30 },
  box: { gap: 8, padding: 14, borderWidth: 1 },
  list: { paddingVertical: 6, gap: 0 },
  item: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  heading: { marginTop: 12 },
  archived: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1, borderStyle: 'dashed' },
})
