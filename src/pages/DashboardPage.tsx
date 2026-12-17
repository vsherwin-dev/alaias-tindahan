import { useQuery } from '@tanstack/react-query'
import { useBranch } from '../auth/BranchProvider'
import { rangeForPreset } from '../lib/dates'
import { formatPeso, formatPercent } from '../lib/format'
import { supabase } from '../lib/supabase'
import { staffName, type Product, type SaleRow } from '../lib/types'
import { ProfitChart } from '../reports/ProfitChart'
import { useDaily, useSalesPage, useSummary } from '../reports/queries'
import { Banner, Loading, RefundedTag, Stat } from '../ui/primitives'

export function DashboardPage() {
  const { branchId, branchName } = useBranch()
  const today = rangeForPreset('today', '', '')
  const week = rangeForPreset('7d', '', '')
  const summary = useSummary(today, branchId)
  const daily = useDaily(week, branchId)
  const recent = useSalesPage(week, 0, 5, undefined, branchId)
  const lowStock = useQuery({
    queryKey: ['low-stock', branchId],
    enabled: Boolean(branchId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('products')
        .select('id, name, stock_quantity, low_stock_threshold')
        .eq('is_active', true)
        .eq('is_low_stock', true)
        .eq('branch_id', branchId!)
        .order('stock_quantity')
        .limit(8)
      if (error) throw error
      return (data ?? []) as Pick<Product, 'id' | 'name' | 'stock_quantity' | 'low_stock_threshold'>[]
    },
  })

  const error = summary.error ?? daily.error ?? recent.error ?? lowStock.error

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted">{branchName}. Today in Asia/Manila. Figures come from completed sales.</p>
      </header>
      {error ? <Banner>{error.message}</Banner> : null}
      {summary.isLoading ? <Loading label="Loading today's numbers" /> : null}
      {summary.data ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Sales today" value={formatPeso(summary.data.total_sales)} />
          <Stat label="Transactions" value={String(summary.data.transaction_count)} />
          <Stat label="Items sold" value={String(summary.data.items_sold)} />
          <Stat
            label="Gross profit"
            value={formatPeso(summary.data.gross_profit)}
            hint={formatPercent(summary.data.profit_margin)}
          />
        </div>
      ) : null}
      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="font-semibold">Last 7 days</h2>
        <p className="mb-4 text-sm text-muted">Sales, item cost, and profit by day.</p>
        {daily.isLoading ? <Loading /> : null}
        {daily.data ? <ProfitChart rows={daily.data} /> : null}
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="font-semibold">Recent sales</h2>
          {recent.isLoading ? <Loading /> : null}
          {recent.data && recent.data.rows.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No sales in the last 7 days.</p>
          ) : null}
          <ul className="mt-3 divide-y divide-line">
            {(recent.data?.rows as SaleRow[] | undefined)?.map((sale) => (
              <li key={sale.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <div>
                  <p className="font-semibold">
                    {sale.transaction_number} {sale.status === 'refunded' ? <RefundedTag /> : null}
                  </p>
                  <p className="text-muted">{staffName(sale.profiles)}</p>
                </div>
                <p className={`font-semibold ${sale.status === 'refunded' ? 'text-muted line-through' : ''}`}>{formatPeso(sale.total_amount)}</p>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="font-semibold">Low stock</h2>
          {lowStock.isLoading ? <Loading /> : null}
          {lowStock.data && lowStock.data.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Nothing is at or below its threshold.</p>
          ) : null}
          <ul className="mt-3 divide-y divide-line">
            {lowStock.data?.map((product) => (
              <li key={product.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <p className="font-medium">{product.name}</p>
                <p className="text-clay">{product.stock_quantity} left</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
