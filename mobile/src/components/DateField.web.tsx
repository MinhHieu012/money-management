import { createElement } from 'react'
import { useTheme } from '../lib/theme'
import type { DateFieldProps } from './DateField'
import { CONTROL_HEIGHT } from './ui'

/** The browser's own date and time inputs; they already use the same "YYYY-MM-DD" / "HH:mm" strings. */
export function DateField({ mode, value, onChange, label }: DateFieldProps) {
  const { c, r, resolved } = useTheme()
  return createElement('input', {
    type: mode,
    value: value ?? '',
    'aria-label': label,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value || null),
    style: {
      minHeight: CONTROL_HEIGHT,
      boxSizing: 'border-box',
      width: '100%',
      padding: '0 14px',
      fontSize: 16,
      color: c.fg,
      colorScheme: resolved,
      backgroundColor: c.field,
      border: `1px solid ${c.fieldLine}`,
      borderRadius: r.control,
    },
  })
}
