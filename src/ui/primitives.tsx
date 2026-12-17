import { useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'primary' | 'quiet' | 'danger' | 'ghost'
}

const tones: Record<NonNullable<ButtonProps['tone']>, string> = {
  primary: 'bg-store text-ink hover:bg-store-dark',
  quiet: 'border border-line bg-card text-ink hover:bg-paper',
  danger: 'bg-clay text-white hover:brightness-95',
  ghost: 'text-ink hover:bg-paper',
}

export function Button({ tone = 'primary', className = '', type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${tones[tone]} ${className}`}
      {...props}
    />
  )
}

export function TextField({
  label,
  hint,
  error,
  ...props
}: {
  label: string
  hint?: string
  error?: string
} & InputHTMLAttributes<HTMLInputElement>) {
  const id = props.id ?? props.name
  return (
    <label className="block text-sm font-medium text-ink" htmlFor={id}>
      {label}
      <input
        id={id}
        className="mt-1.5 min-h-11 w-full rounded-xl border border-line bg-card px-3 text-base outline-none focus:border-store"
        {...props}
      />
      {error ? <span className="mt-1 block text-sm font-normal text-clay">{error}</span> : null}
      {hint && !error ? <span className="mt-1 block text-sm font-normal text-muted">{hint}</span> : null}
    </label>
  )
}

export function Dialog({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-3 sm:items-center"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-2xl bg-card p-5 shadow-xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="dialog-title" className="text-lg font-semibold">
          {title}
        </h2>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  )
}

export function Banner({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-clay/30 bg-clay/10 px-3 py-2 text-sm text-clay" role="alert">
      {children}
    </div>
  )
}

export function RefundedTag() {
  return (
    <span className="inline-block rounded-full bg-clay/10 px-2 py-0.5 text-xs font-semibold text-clay">Refunded</span>
  )
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-card px-6 py-12 text-center">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted">{body}</p>
    </div>
  )
}

export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-store">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  )
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <p className="text-sm text-muted" role="status">
      {label}…
    </p>
  )
}

export function Pager({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number
  pageSize: number
  total: number
  onPage: (page: number) => void
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (total <= pageSize) return null
  const start = page * pageSize + 1
  const end = Math.min(total, (page + 1) * pageSize)
  return (
    <div className="flex items-center justify-between gap-3 text-sm text-muted">
      <span>
        {start}–{end} of {total}
      </span>
      <div className="flex gap-2">
        <Button tone="quiet" disabled={page === 0} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button tone="quiet" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  )
}
