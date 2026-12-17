import { useEffect, useState } from 'react'
import { useBranch } from '../auth/BranchProvider'
import { formatWhen } from '../lib/dates'
import { formatPeso } from '../lib/format'
import { staffName, type SaleRow } from '../lib/types'
import { ExportButton } from '../reports/ExportButton'
import { DateRangeFilter, rangeLabel, useDateRange } from '../reports/DateRangeFilter'
import { useSalesPage, useSummary } from '../reports/queries'
import { SaleDetail } from '../sales/SaleDetail'
import { Banner, Button, EmptyState, Loading, Pager, RefundedTag, Stat } from '../ui/primitives'

const PAGE_SIZE = 15

export function SalesReportPage() {
  const { branchId, branchName } = useBranch()
  const { preset, setPreset, customStart, setCustomStart, customEnd, setCustomEnd, range } = useDateRange()
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<SaleRow | null>(null)
  const summary = useSummary(range, branchId)
  const sales = useSalesPage(range, page, PAGE_SIZE, undefined, branchId)

  useEffect(() => {
    setPage(0)
  }, [range?.from, range?.to, branchId])

  const rows = (sales.data?.rows ?? []) as SaleRow[]

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">Sales reports</h1>
        <p className="text-sm text-muted">{branchName} · {rangeLabel(range)} · Asia/Manila · totals exclude refunded sales</p>
      </header>
      <DateRangeFilter
        preset={preset}
        setPreset={setPreset}
        customStart={customStart}
        setCustomStart={setCustomStart}
        customEnd={customEnd}
        setCustomEnd={setCustomEnd}
      />
      <ExportButton range={range} branchId={branchId} branchName={branchName} />
      {!range ? <Banner>Choose a start date and an end date.</Banner> : null}
      {summary.error ? <Banner>{summary.error.message}</Banner> : null}
      {summary.isLoading ? <Loading label="Loading sales" /> : null}
      {summary.data ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Total sales" value={formatPeso(summary.data.total_sales)} />
          <Stat label="Transactions" value={String(summary.data.transaction_count)} />
          <Stat label="Items sold" value={String(summary.data.items_sold)} />
          <Stat label="Average sale" value={formatPeso(summary.data.average_sale)} />
        </div>
      ) : null}
      {sales.error ? <Banner>{sales.error.message}</Banner> : null}
      {sales.isLoading ? <Loading /> : null}
      {sales.data && rows.length === 0 ? <EmptyState title="No sales in this period" body="Completed checkouts will show up here." /> : null}
      {rows.length > 0 ? (
        <div className="overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Transaction</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 text-right font-medium">Items</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
                <th className="px-4 py-3 font-medium">Staff</th>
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
                  <td className="px-4 py-3">{staffName(sale.profiles)}</td>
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
      <SaleDetail sale={selected} showCost onClose={() => setSelected(null)} />
    </div>
  )
}
