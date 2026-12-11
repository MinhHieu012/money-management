import type { UseQueryResult } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from '@/components/icons'
import type { ReactNode } from 'react'
import { createElement, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PressableProps, StyleProp, TextInputProps, TextProps, TextStyle, ViewProps, ViewStyle } from 'react-native'
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { errorMessage } from '../api/client'
import type { BudgetStatus, TransactionType } from '../api/types'
import { addMonths, formatMonth, monthOf, today } from '../lib/date'
import { formatNumber, formatSigned, MAX_AMOUNT, parseMoneyInput } from '../lib/money'
import type { Colors } from '../lib/theme'
import { categoryIconOf } from '../lib/categoryIcons'
import { useTheme } from '../lib/theme'

// The shared building blocks. Every colour and radius comes from the theme, so all five
// themes and both colour modes work everywhere; metrics (spacing, 48px controls) never change
// with the theme. Touch targets are at least 44px.

/** Height of buttons, inputs and other controls. */
export const CONTROL_HEIGHT = 48

const FONT_SIZES = { xs: 12, sm: 14, base: 16, lg: 18, xl: 20, '2xl': 24, '3xl': 30 }

interface TProps extends TextProps {
  size?: keyof typeof FONT_SIZES
  weight?: TextStyle['fontWeight']
  color?: keyof Colors
  /** Digits of equal width, for amounts that line up */
  tabular?: boolean
}

/** Text in the theme's colour and font. Scales with the system font size. */
export function T({ size = 'base', weight = '400', color = 'fg', tabular, style, ...props }: TProps) {
  const { c, fontFamily } = useTheme()
  return (
    <Text
      {...props}
      style={[
        { color: c[color], fontSize: FONT_SIZES[size], fontWeight: weight, fontFamily },
        tabular && styles.tabular,
        style,
      ]}
    />
  )
}

interface ScreenProps {
  children: ReactNode
  /** Queries to refetch on pull-to-refresh */
  refresh?: { refetch: () => unknown; isRefetching: boolean }[]
}

/** A scrolling page with the standard gutter, pull-to-refresh and room for the keyboard. */
export function Screen({ children, refresh }: ScreenProps) {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  // Only a pull shows the spinner: background refetches after a save must not.
  const [pulled, setPulled] = useState(false)
  const refreshing = pulled && !!refresh?.some((query) => query.isRefetching)
  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[styles.screen, { paddingBottom: insets.bottom + 24 }]}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      refreshControl={
        refresh && (
          <RefreshControl
            refreshing={refreshing}
            tintColor={c.muted}
            onRefresh={() => {
              setPulled(true)
              void Promise.all(refresh.map((query) => query.refetch())).finally(() => setPulled(false))
            }}
          />
        )
      }
    >
      {children}
    </ScrollView>
  )
}

export function Card({ style, ...props }: ViewProps) {
  const { c, r } = useTheme()
  return (
    <View
      {...props}
      style={[
        { backgroundColor: c.surface, borderColor: c.cardLine, borderWidth: 1, borderRadius: r.card, padding: 16, gap: 12 },
        style,
      ]}
    />
  )
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <View style={styles.rowBetween}>
      <T weight="700" style={styles.grow} accessibilityRole="header">
        {children}
      </T>
      {action}
    </View>
  )
}

/** A text link with a full-size touch target. */
export function LinkText({ children, onPress }: { children: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={12} style={styles.link}>
      <T size="sm" weight="600" style={styles.underline}>
        {children}
      </T>
    </Pressable>
  )
}

interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  children: ReactNode
  variant?: 'primary' | 'secondary' | 'danger'
  /** Shows a spinner and ignores presses, so a slow request cannot be sent twice */
  loading?: boolean
  icon?: ReactNode
  style?: StyleProp<ViewStyle>
}

export function Button({ children, variant = 'secondary', loading, disabled, icon, style, ...props }: ButtonProps) {
  const { c, r } = useTheme()
  const palette = {
    primary: { bg: c.accent, fg: 'accentFg', border: c.accentEdge },
    secondary: { bg: c.field, fg: 'fg', border: c.fieldLine },
    danger: { bg: c.expense, fg: 'onExpense', border: c.expense },
  } as const
  const { bg, fg, border } = palette[variant]
  const inactive = disabled || loading
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      {...props}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, borderColor: border, borderRadius: r.control, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={c[fg]} /> : icon}
      <T color={fg} weight="600" numberOfLines={1}>
        {children}
      </T>
    </Pressable>
  )
}

interface IconButtonProps extends Omit<PressableProps, 'children'> {
  /** Read by screen readers: an icon alone says nothing */
  label: string
  children: ReactNode
}

export function IconButton({ label, children, disabled, style, ...props }: IconButtonProps) {
  const { r } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      {...props}
      style={(state) => [
        styles.iconButton,
        { borderRadius: r.control, opacity: disabled ? 0.35 : state.pressed ? 0.6 : 1 },
        typeof style === 'function' ? style(state) : style,
      ]}
    >
      {children}
    </Pressable>
  )
}

/** A label above a control, with the error underneath where a screen reader announces it. */
export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <T size="sm" weight="500">
        {label}
      </T>
      {children}
      {hint && !error && (
        <T size="sm" color="muted">
          {hint}
        </T>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </View>
  )
}

export function ErrorText({ children }: { children: string }) {
  return (
    <T size="sm" color="expense" accessibilityRole="alert" accessibilityLiveRegion="polite">
      {children}
    </T>
  )
}

export function Input({ style, ...props }: TextInputProps) {
  const { c, r, fontFamily } = useTheme()
  return (
    <TextInput
      placeholderTextColor={c.muted}
      {...props}
      style={[
        styles.input,
        { color: c.fg, backgroundColor: c.field, borderColor: c.fieldLine, borderRadius: r.control, fontFamily },
        style,
      ]}
    />
  )
}

interface MoneyInputProps extends Omit<TextInputProps, 'value' | 'onChange' | 'onChangeText'> {
  value: number | undefined
  /** Reports an integer amount, or undefined when the field is empty */
  onChange: (value: number | undefined) => void
  /** The large field at the top of the transaction form */
  large?: boolean
  /** Drawn right before the digits of the large field, such as the sign of the type */
  prefix?: ReactNode
}

/**
 * Amount entry on the number pad. The field shows grouped digits ("1.500.000") but only ever
 * reports the integer, so formatted text can never reach the API.
 */
export function MoneyInput({ value, onChange, large, prefix, style, ...props }: MoneyInputProps) {
  const { c } = useTheme()
  const [focused, setFocused] = useState(false)
  const text = value === undefined ? '' : formatNumber(value)
  const input = (
    <Input
      keyboardType="number-pad"
      inputMode="numeric"
      placeholder="0"
      {...props}
      value={text}
      // The large field is invisible, so its cursor stays at the end, where the drawn one is.
      selection={large ? { start: text.length, end: text.length } : undefined}
      onChangeText={(next) => {
        const amount = parseMoneyInput(next)
        // Typing past the largest amount the API accepts is ignored rather than saved wrong.
        if (amount === undefined || amount <= MAX_AMOUNT) onChange(amount)
      }}
      onFocus={(event) => {
        setFocused(true)
        props.onFocus?.(event)
      }}
      onBlur={(event) => {
        setFocused(false)
        props.onBlur?.(event)
      }}
      style={large ? [styles.moneyInputHidden, { color: c.surface }] : [styles.moneyInput, style]}
    />
  )
  // The large one is a figure, not a box: the digits are drawn as text, sized to what they say, with
  // the sign and the currency right against them. The real field lies over it, invisible, and takes
  // the touches and the typing (a native field's measured width lags behind its text on Android).
  if (large) {
    const color = StyleSheet.flatten(style)?.color ?? c.fg
    return (
      <View style={styles.moneyLarge}>
        <View style={styles.moneyFigure} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {prefix}
          <T weight="700" tabular color={value === undefined ? 'muted' : undefined} style={[styles.moneyDigits, value !== undefined && { color }]}>
            {text || '0'}
          </T>
          {focused && <View style={[styles.caret, { backgroundColor: c.accentEdge }]} />}
          <T size="xl" weight="600" color="muted">
            đ
          </T>
        </View>
        {input}
      </View>
    )
  }
  return (
    <View>
      {input}
      <View pointerEvents="none" style={styles.moneySuffix}>
        <T weight="600" color="muted">
          đ
        </T>
      </View>
    </View>
  )
}

/**
 * Entry of a number with decimals (fund units, a NAV) on the decimal pad. The text stays as typed,
 * so "100," can be finished; read it with `parseDecimalInput`, which takes a comma or a dot.
 */
export function DecimalInput(props: TextInputProps) {
  return <Input keyboardType="decimal-pad" inputMode="decimal" placeholder="0" {...props} />
}

interface SegmentedProps<V extends string> {
  /** Read by screen readers as the name of the group */
  label: string
  options: readonly { value: V; label: string }[]
  value: V
  onChange: (value: V) => void
}

export function Segmented<V extends string>({ label, options, value, onChange }: SegmentedProps<V>) {
  const { c, r } = useTheme()
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.segmented, { backgroundColor: c.surface2, borderRadius: r.control }]}
    >
      {options.map((option) => {
        const selected = option.value === value
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected, checked: selected }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, { borderRadius: r.inner }, selected && { backgroundColor: c.surface }]}
          >
            <T size="sm" weight={selected ? '700' : '500'} color={selected ? 'fg' : 'muted'} numberOfLines={2} style={styles.centerText}>
              {option.label}
            </T>
          </Pressable>
        )
      })}
    </View>
  )
}

interface ChipProps {
  label: string
  icon?: string
  selected: boolean
  onPress: () => void
  /** `checkbox` for chips that toggle on their own, `radio` for one choice among several */
  role?: 'radio' | 'checkbox'
  /** Shown faded and not pressable, such as a range longer than the data */
  disabled?: boolean
}

export function Chip({ label, icon, selected, onPress, role = 'radio', disabled }: ChipProps) {
  const { c, r } = useTheme()
  const Icon = icon ? categoryIconOf(icon) : undefined
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ selected, checked: selected, disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.chip,
        disabled && styles.disabled,
        { borderRadius: r.control, borderColor: selected ? c.fg : c.fieldLine, backgroundColor: selected ? c.fg : c.field },
      ]}
    >
      {Icon ? createElement(Icon, { size: 16, color: selected ? c.bg : c.fg }) : icon && <Text style={styles.chipIcon}>{icon}</Text>}
      <T size="sm" weight={selected ? '700' : '400'} color={selected ? 'bg' : 'fg'}>
        {label}
      </T>
    </Pressable>
  )
}

interface ChipsProps<V> {
  label: string
  options: readonly { value: V; label: string; icon?: string }[]
  value: V | undefined
  onChange: (value: V) => void
  error?: string
  /** Show only this many (and the chosen one) until "N more" is pressed */
  limit?: number
}

/** One-tap choice between a handful of options, such as the categories of a transaction. */
export function Chips<V extends string | number>({ label, options, value, onChange, error, limit = Infinity }: ChipsProps<V>) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? options : options.filter((option, index) => index < limit || option.value === value)
  const hidden = options.length - shown.length
  return (
    <View style={styles.field}>
      <T size="sm" weight="500">
        {label}
      </T>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.chips}>
        {shown.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            icon={option.icon}
            selected={option.value === value}
            onPress={() => onChange(option.value)}
          />
        ))}
        {(hidden > 0 || (expanded && options.length > limit)) && (
          <Pressable accessibilityRole="button" onPress={() => setExpanded(!expanded)} style={styles.chipMore}>
            <T size="sm" weight="600" style={styles.underline}>
              {expanded ? t('transactions.fewerCategories') : t('transactions.moreCategories', { count: hidden })}
            </T>
          </Pressable>
        )}
      </View>
      {error && <ErrorText>{error}</ErrorText>}
    </View>
  )
}

interface ProgressBarProps {
  percent: number
  status: BudgetStatus
  label: string
  /** A mark across the bar, such as where an even pace would be today; say the same in text next to it */
  marker?: number
}

export function ProgressBar({ percent, status, label, marker }: ProgressBarProps) {
  const { c, r } = useTheme()
  const color = { ok: c.income, warning: c.warning, exceeded: c.expense }[status]
  const shown = Math.max(0, Math.min(100, percent))
  return (
    <View>
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(shown) }}
        style={[styles.track, { backgroundColor: c.surface2, borderRadius: r.pill }]}
      >
        <View style={{ width: `${shown}%`, height: '100%', backgroundColor: color, borderRadius: r.pill }} />
      </View>
      {marker !== undefined && (
        <View pointerEvents="none" style={[styles.marker, { left: `${Math.min(100, marker)}%`, backgroundColor: c.fg, borderRadius: r.pill }]} />
      )}
    </View>
  )
}

export function Skeleton({ height, style }: { height: number; style?: StyleProp<ViewStyle> }) {
  const { c, r } = useTheme()
  return <View style={[{ height, backgroundColor: c.surface2, borderRadius: r.control }, style]} />
}

/** Placeholder rows shown while a list loads. */
export function ListSkeleton({ rows = 3, height = 48 }: { rows?: number; height?: number }) {
  const { t } = useTranslation()
  return (
    <View style={styles.list} accessibilityLabel={t('m.common.loading')} accessibilityState={{ busy: true }}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={height} />
      ))}
    </View>
  )
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <View style={styles.state}>
      <T weight="600" style={styles.centerText}>
        {title}
      </T>
      {description && (
        <T size="sm" color="muted" style={styles.centerText}>
          {description}
        </T>
      )}
      {action}
    </View>
  )
}

/** A failed load, with what went wrong and a way to try again. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <View style={styles.state} accessibilityRole="alert">
      <T weight="600" style={styles.centerText}>
        {t('errors.loadFailed')}
      </T>
      <T size="sm" color="muted" style={styles.centerText}>
        {errorMessage(error)}
      </T>
      <View style={styles.stateActions}>
        <Button onPress={onRetry}>{t('common.retry')}</Button>
      </View>
    </View>
  )
}

interface QueryViewProps<T> {
  query: UseQueryResult<T>
  loading: ReactNode
  children: (data: T) => ReactNode
}

/** The three states of every data view: the skeleton, an error with a retry, or the data. */
export function QueryView<T>({ query, loading, children }: QueryViewProps<T>) {
  if (query.data !== undefined) return <>{children(query.data)}</>
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  return <>{loading}</>
}

export function CategoryIcon({ icon, color, size = 40, faded }: { icon: string; color: string; size?: number; faded?: boolean }) {
  const { r } = useTheme()
  const Icon = categoryIconOf(icon)
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.categoryIcon,
        // The icon in the category colour on a 15% wash of it.
        { width: size, height: size, borderRadius: r.control, backgroundColor: `${color}26`, opacity: faded ? 0.6 : 1 },
      ]}
    >
      {Icon ? createElement(Icon, { size: size * 0.5, color }) : <Text style={{ fontSize: size * 0.5 }}>{icon}</Text>}
    </View>
  )
}

/** Income and expense are told apart by the sign as well as the colour. */
export function SignedAmount({ type, amount, size = 'base' }: { type: TransactionType; amount: number; size?: TProps['size'] }) {
  return (
    <T tabular weight="700" size={size} color={type === 'INCOME' ? 'income' : 'expense'}>
      {formatSigned(type, amount)}
    </T>
  )
}

/** Steps through months; the future is not offered because nothing can be recorded there yet. */
export function MonthSwitcher({ month, onChange, allowFuture }: { month: string; onChange: (month: string) => void; allowFuture?: boolean }) {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  return (
    <View style={[styles.monthSwitcher, { backgroundColor: c.field, borderColor: c.fieldLine, borderRadius: r.control }]}>
      <IconButton label={t('dashboard.previousMonth')} onPress={() => onChange(addMonths(month, -1))}>
        <ChevronLeft size={22} color={c.fg} />
      </IconButton>
      <T weight="600" style={[styles.grow, styles.centerText]} accessibilityLiveRegion="polite">
        {formatMonth(month)}
      </T>
      <IconButton
        label={t('dashboard.nextMonth')}
        disabled={!allowFuture && month >= monthOf(today())}
        onPress={() => onChange(addMonths(month, 1))}
      >
        <ChevronRight size={22} color={c.fg} />
      </IconButton>
    </View>
  )
}

const styles = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
  screen: { padding: 16, gap: 12 },
  grow: { flex: 1 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  link: { minHeight: 24, justifyContent: 'center' },
  underline: { textDecorationLine: 'underline' },
  button: {
    minHeight: CONTROL_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    borderWidth: 1,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  field: { gap: 6 },
  // 16px text: iOS zooms the screen when a focused field has smaller text.
  input: { minHeight: CONTROL_HEIGHT, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, fontSize: 16 },
  moneyInput: { paddingRight: 36, fontWeight: '700', fontVariant: ['tabular-nums'] },
  moneyLarge: { minHeight: 72, justifyContent: 'center' },
  moneyFigure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  moneyDigits: { fontSize: 44, flexShrink: 1 },
  caret: { width: 2, height: 40, marginLeft: -4 },
  moneyInputHidden: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: 0 },
  moneySuffix: { position: 'absolute', right: 14, top: 0, bottom: 0, justifyContent: 'center' },
  segmented: { flexDirection: 'row', padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, paddingVertical: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderWidth: 1 },
  chipIcon: { fontSize: 16 },
  disabled: { opacity: 0.5 },
  chipMore: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  track: { height: 8, overflow: 'hidden' },
  marker: { position: 'absolute', top: -4, bottom: -4, width: 2, marginLeft: -1 },
  list: { gap: 12 },
  state: { alignItems: 'center', gap: 8, paddingVertical: 24, paddingHorizontal: 8 },
  stateActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 8 },
  centerText: { textAlign: 'center' },
  categoryIcon: { alignItems: 'center', justifyContent: 'center' },
  monthSwitcher: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, padding: 2 },
})
