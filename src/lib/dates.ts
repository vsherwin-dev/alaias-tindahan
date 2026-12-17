import { format } from 'date-fns'
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz'

export const BUSINESS_TZ = 'Asia/Manila'

export type Preset = 'today' | 'yesterday' | '7d' | '30d' | 'month' | 'lastMonth' | 'custom'

export type DateRange = {
  from: string
  to: string
  startDate: string
  endDate: string
}

export const PRESETS: { id: Preset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'month', label: 'This month' },
  { id: 'lastMonth', label: 'Last month' },
  { id: 'custom', label: 'Custom' },
]

export function manilaToday(): string {
  return formatInTimeZone(new Date(), BUSINESS_TZ, 'yyyy-MM-dd')
}

export function isManilaToday(value: string): boolean {
  return formatInTimeZone(value, BUSINESS_TZ, 'yyyy-MM-dd') === manilaToday()
}

export function addIsoDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1, day))
  next.setUTCDate(next.getUTCDate() + days)
  return next.toISOString().slice(0, 10)
}

function monthStart(isoDate: string): string {
  return `${isoDate.slice(0, 7)}-01`
}

export function rangeForPreset(preset: Preset, customStart: string, customEnd: string): DateRange | null {
  const today = manilaToday()

  if (preset === 'custom') {
    if (!customStart || !customEnd || customStart > customEnd) return null
    return toRange(customStart, customEnd)
  }

  if (preset === 'today') return toRange(today, today)
  if (preset === 'yesterday') {
    const day = addIsoDays(today, -1)
    return toRange(day, day)
  }
  if (preset === '7d') return toRange(addIsoDays(today, -6), today)
  if (preset === '30d') return toRange(addIsoDays(today, -29), today)
  if (preset === 'month') return toRange(monthStart(today), today)

  const previous = addIsoDays(monthStart(today), -1)
  return toRange(monthStart(previous), previous)
}

function toRange(startDate: string, endDate: string): DateRange {
  const endExclusive = addIsoDays(endDate, 1)
  return {
    startDate,
    endDate,
    from: fromZonedTime(`${startDate}T00:00:00`, BUSINESS_TZ).toISOString(),
    to: fromZonedTime(`${endExclusive}T00:00:00`, BUSINESS_TZ).toISOString(),
  }
}

export function formatWhen(value: string): string {
  return formatInTimeZone(value, BUSINESS_TZ, 'MMM d, yyyy h:mm a')
}

export function formatDayLabel(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return format(new Date(year, month - 1, day), 'MMM d')
}

export function eachDate(startDate: string, endDate: string): string[] {
  const dates: string[] = []
  let cursor = startDate
  while (cursor <= endDate && dates.length < 400) {
    dates.push(cursor)
    cursor = addIsoDays(cursor, 1)
  }
  return dates
}
