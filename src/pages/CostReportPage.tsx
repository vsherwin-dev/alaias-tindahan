import { useBranch } from '../auth/BranchProvider'
import { formatPeso } from '../lib/format'
import { ExportButton } from '../reports/ExportButton'
import { DateRangeFilter, rangeLabel, useDateRange } from '../reports/DateRangeFilter'
import { useCostRows, useSummary } from '../reports/queries'
import { Banner, EmptyState, Loading, Stat } from '../ui/primitives'

export function CostReportPage() {
  const { branchId, branchName } = useBranch()
  const { preset, setPreset, customStart, setCustomStart, customEnd, setCustomEnd, range } = useDateRange()
  const summary = useSummary(range, branchId)
  const rows = useCostRows(range, branchId)

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">Item cost</h1>
        <p className="text-sm text-muted">
          {branchName}. {rangeLabel(range)}. This uses the cost saved on each sale, not today's product cost.
        </p>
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
      {rows.error ? <Banner>{rows.error.message}</Banner> : null}
      {summary.isLoading || rows.isLoading ? <Loading label="Loading item cost" /> : null}
      {summary.data ? <Stat label="Total item cost" value={formatPeso(summary.data.total_cost)} /> : null}
      {rows.data && rows.data.length === 0 ? (
        <EmptyState title="No items sold in this period" body="Cost appears after a completed sale." />
      ) : null}
      {rows.data && rows.data.length > 0 ? (
        <div className="overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 text-right font-medium">Qty sold</th>
                <th className="px-4 py-3 text-right font-medium">Cost per piece</th>
                <th className="px-4 py-3 text-right font-medium">Total cost</th>
              </tr>
            </thead>
            <tbody>
              {rows.data.map((row) => (
                <tr key={`${row.product_name}-${row.cost_price}`} className="border-t border-line">
                  <td className="px-4 py-3 font-medium">{row.product_name}</td>
                  <td className="px-4 py-3 text-right">{row.quantity_sold}</td>
                  <td className="px-4 py-3 text-right">{formatPeso(row.cost_price)}</td>
                  <td className="px-4 py-3 text-right">{formatPeso(row.total_cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  )
}
