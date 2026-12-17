import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { formatWhen } from '../lib/dates'
import { formatPeso } from '../lib/format'
import { type SaleRow } from '../lib/types'
import { DateRangeFilter, rangeLabel, useDateRange } from '../reports/DateRangeFilter'
import { useSalesPage } from '../reports/queries'
import { SaleDetail } from '../sales/SaleDetail'
import { Banner, Button, EmptyState, Loading, Pager, RefundedTag } from '../ui/primitives'

const PAGE_SIZE = 15

export function HistoryPage() {
  const { profile } = useAuth()
  const { preset, setPreset, customStart, setCustomStart, customEnd, setCustomEnd, range } = useDateRange()
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<SaleRow | null>(null)
  const sales = useSalesPage(range, page, PAGE_SIZE, profile?.id)
  const rows = (sales.data?.rows ?? []) as SaleRow[]

  useEffect(() => {
    setPage(0)
  }, [range?.from, range?.to])

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">My sales</h1>
        <p className="text-sm text-muted">{rangeLabel(range)}. These are your checkouts only. Open Details to refund a sale made today.</p>
      </header>
      <DateRangeFilter
        preset={preset}
        setPreset={setPreset}
        customStart={customStart}
        setCustomStart={setCustomStart}
        customEnd={customEnd}
        setCustomEnd={setCustomEnd}
      />
      {sales.error ? <Banner>{sales.error.message}</Banner> : null}
      {sales.isLoading ? <Loading label="Loading your sales" /> : null}
      {sales.data && rows.length === 0 ? <EmptyState title="No sales yet" body="A completed checkout will show up here." /> : null}
      {rows.length > 0 ? (
        <div className="overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Transaction</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 text-right font-medium">Items</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((sale) => (
                <tr key={sale.id} className="border-t border-line">
                  <td className="px-4 py-3 font-semibold">
                    {sale.transaction_number} {sale.status === 'refunded' ? <RefundedTag /> : null}
                  </td>
                  <td className="px-4 py-3">{formatWhen(sale.created_at)}</td>
                  <td className="px-4 py-3 text-right">{sale.item_count}</td>
                  <td className={`px-4 py-3 text-right ${sale.status === 'refunded' ? 'text-muted line-through' : ''}`}>{formatPeso(sale.total_amount)}</td>
                  <td className="px-4 py-3 text-right">
                    <Button tone="quiet" onClick={() => setSelected(sale)}>
                      Details
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <Pager page={page} pageSize={PAGE_SIZE} total={sales.data?.count ?? 0} onPage={setPage} />
      <SaleDetail sale={selected} showCost={false} onClose={() => setSelected(null)} />
    </div>
  )
}
