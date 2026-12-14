import { useState } from 'react'
import { PRESETS, rangeForPreset, type DateRange, type Preset } from '../lib/dates'

export function useDateRange() {
  const [preset, setPreset] = useState<Preset>('today')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const range = rangeForPreset(preset, customStart, customEnd)
  return { preset, setPreset, customStart, setCustomStart, customEnd, setCustomEnd, range }
}

export function DateRangeFilter({
  preset,
  setPreset,
  customStart,
  setCustomStart,
  customEnd,
  setCustomEnd,
}: {
  preset: Preset
  setPreset: (preset: Preset) => void
  customStart: string
  setCustomStart: (value: string) => void
  customEnd: string
  setCustomEnd: (value: string) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setPreset(item.id)}
            className={`min-h-10 rounded-full px-3 text-sm font-semibold ${
              preset === item.id ? 'bg-ink text-paper' : 'bg-card text-ink ring-1 ring-line'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {preset === 'custom' ? (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm font-medium">
            From
            <input
              type="date"
              value={customStart}
              onChange={(event) => setCustomStart(event.target.value)}
              className="mt-1 block min-h-11 rounded-xl border border-line bg-card px-3"
            />
          </label>
          <label className="text-sm font-medium">
            To
            <input
              type="date"
              value={customEnd}
              onChange={(event) => setCustomEnd(event.target.value)}
              className="mt-1 block min-h-11 rounded-xl border border-line bg-card px-3"
            />
          </label>
        </div>
      ) : null}
    </div>
  )
}

export function rangeLabel(range: DateRange | null) {
  if (!range) return 'Choose a start and end date'
  if (range.startDate === range.endDate) return range.startDate
  return `${range.startDate} to ${range.endDate}`
}
