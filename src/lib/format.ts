export function asNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

export function formatPeso(value: unknown): string {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
  }).format(asNumber(value))
}

export function formatPercent(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  return `${asNumber(value).toFixed(2)}%`
}
