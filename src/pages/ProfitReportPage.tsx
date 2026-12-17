import { useBranch } from '../auth/BranchProvider'
import { formatPercent, formatPeso } from '../lib/format'
import { ExportButton } from '../reports/ExportButton'
import { DateRangeFilter, rangeLabel, useDateRange } from '../reports/DateRangeFilter'
import { ProfitChart } from '../reports/ProfitChart'
import { useDaily, useSummary } from '../reports/queries'
import { Banner, Loading, Stat } from '../ui/primitives'

export function ProfitReportPage() {
  const { branchId, branchName } = useBranch()
  const { preset, setPreset, customStart, setCustomStart, customEnd, setCustomEnd, range } = useDateRange()
  const summary = useSummary(range, branchId)
  const daily = useDaily(range, branchId)

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">Profit</h1>
        <p className="text-sm text-muted">
          {branchName}. {rangeLabel(range)}. Gross profit is sales minus the cost recorded on those sales.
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
      {daily.error ? <Banner>{daily.error.message}</Banner> : null}
      {summary.isLoading ? <Loading label="Loading profit" /> : null}
      {summary.data ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Total sales" value={formatPeso(summary.data.total_sales)} />
          <Stat label="Total cost" value={formatPeso(summary.data.total_cost)} />
          <Stat label="Gross profit" value={formatPeso(summary.data.gross_profit)} />
          <Stat label="Profit margin" value={formatPercent(summary.data.profit_margin)} />
        </div>
      ) : null}
      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="mb-4 font-semibold">Sales, cost, and profit</h2>
        {daily.isLoading ? <Loading /> : null}
        {daily.data ? <ProfitChart rows={daily.data} /> : null}
      </section>
    </div>
  )
}
