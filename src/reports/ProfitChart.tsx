import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatDayLabel } from '../lib/dates'
import { formatPeso } from '../lib/format'
import type { DailyPoint } from '../lib/types'

export function ProfitChart({ rows }: { rows: DailyPoint[] }) {
  const hasSales = rows.some((row) => row.total_sales > 0 || row.total_cost > 0)
  if (!hasSales) {
    return <p className="text-sm text-muted">No completed sales in this period yet.</p>
  }

  const data = rows.map((row) => ({
    label: formatDayLabel(row.sale_date),
    Sales: row.total_sales,
    Cost: row.total_cost,
    Profit: row.gross_profit,
  }))

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data}>
          <CartesianGrid stroke="#e3dcd0" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#6f675e' }} />
          <YAxis tick={{ fontSize: 12, fill: '#6f675e' }} width={72} />
          <Tooltip formatter={(value) => formatPeso(Number(value ?? 0))} />
          <Legend />
          <Bar dataKey="Sales" fill="#f68d10" radius={[4, 4, 0, 0]} />
          <Bar dataKey="Cost" fill="#f4b56a" radius={[4, 4, 0, 0]} />
          <Line dataKey="Profit" stroke="#c45a00" strokeWidth={2} dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
