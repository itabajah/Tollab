import type { ChangeEvent, FocusEvent, InputHTMLAttributes } from 'react'
import { DATE_LIMITS, fullYear } from '@/lib/dates'
import { Input } from './Field'

/**
 * A date to pick or to type. While a year is typed the date is already one, of
 * the year 2 or 20; a year left at two digits, such as 27, becomes 2027.
 */
export function DateInput({
  onChange,
  bare = false,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'type' | 'value'> & {
  value: string
  onChange: (value: string, input: HTMLInputElement) => void
  /** Without the look of a field, for inside a chip. */
  bare?: boolean
}) {
  const field = {
    ...DATE_LIMITS,
    ...props,
    type: 'date',
    onChange: (e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value, e.target),
    onBlur: (e: FocusEvent<HTMLInputElement>) => {
      const full = fullYear(e.target.value)
      if (full !== e.target.value) onChange(full, e.target)
      props.onBlur?.(e)
    },
  }
  return bare ? <input {...field} /> : <Input {...field} />
}
