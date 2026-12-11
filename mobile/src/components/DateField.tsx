import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { Calendar, Clock, X } from '@/components/icons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Platform, Pressable, StyleSheet, View } from 'react-native'
import { addDays, formatDate, nowTime, today, toLocalDate } from '../lib/date'
import { useTheme } from '../lib/theme'
import { Sheet } from './overlay'
import { Button, CONTROL_HEIGHT, IconButton, T } from './ui'

export interface DateFieldProps {
  mode: 'date' | 'time'
  /** "YYYY-MM-DD" or "HH:mm", as the API stores them; null when nothing is chosen */
  value: string | null
  onChange: (value: string | null) => void
  /** Names the field for screen readers and titles the picker */
  label: string
  /** Offers a button that empties the field */
  clearable?: boolean
  /** Just the value, without a box or icon, for a row that draws its own (today and yesterday by name) */
  bare?: boolean
}

/**
 * A date or a time chosen with the system picker: the Android dialog, or the iOS wheels in a
 * bottom sheet. The value stays a local calendar string end to end, so no timezone can shift it.
 * `DateField.web.tsx` is the browser version.
 */
export function DateField({ mode, value, onChange, label, clearable, bare }: DateFieldProps) {
  const { t } = useTranslation()
  const { c, r, resolved } = useTheme()
  const [draft, setDraft] = useState<Date | null>(null)

  const current = mode === 'date' ? toLocalDate(value ?? today()) : toLocalDate(today(), value ?? nowTime())
  const commit = (picked: Date) => onChange(mode === 'date' ? today(picked) : nowTime(picked))

  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: current, mode, is24Hour: true, onValueChange: (_event, picked) => commit(picked) })
    } else {
      setDraft(current)
    }
  }

  const Icon = mode === 'date' ? Calendar : Clock
  const named = bare && mode === 'date' && value !== null ? (value === today() ? t('date.today') : value === addDays(today(), -1) ? t('date.yesterday') : undefined) : undefined
  const text = value === null ? t(mode === 'date' ? 'm.form.pickDate' : 'm.form.pickTime') : mode === 'date' ? (named ?? formatDate(value)) : value
  return (
    <View style={bare ? styles.bare : [styles.field, { backgroundColor: c.field, borderColor: c.fieldLine, borderRadius: r.control }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${text}`}
        onPress={open}
        style={bare ? styles.bareValue : styles.value}
      >
        {!bare && <Icon size={18} color={c.muted} />}
        <T tabular weight={bare ? '600' : '400'} color={value === null ? 'muted' : 'fg'} numberOfLines={1}>
          {text}
        </T>
      </Pressable>
      {clearable && value !== null && (
        <IconButton label={`${t('m.common.clear')}: ${label}`} onPress={() => onChange(null)}>
          <X size={18} color={c.muted} />
        </IconButton>
      )}

      <Sheet
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={label}
        footer={
          <Button
            variant="primary"
            style={styles.grow}
            onPress={() => {
              if (draft) commit(draft)
              setDraft(null)
            }}
          >
            {t('m.common.done')}
          </Button>
        }
      >
        {draft && (
          <DateTimePicker
            value={draft}
            mode={mode}
            display="spinner"
            is24Hour
            themeVariant={resolved}
            onValueChange={(_event, picked) => setDraft(picked)}
          />
        )}
      </Sheet>
    </View>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  field: { minHeight: CONTROL_HEIGHT, flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  value: { flex: 1, minHeight: CONTROL_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  bare: { flexDirection: 'row', alignItems: 'center' },
  bareValue: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
})
