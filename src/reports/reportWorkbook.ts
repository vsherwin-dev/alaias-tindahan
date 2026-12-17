import type { DateRange } from '../lib/dates'
import { asNumber } from '../lib/format'
import { staffName, type CostRow, type DailyPoint, type SaleRow, type Summary } from '../lib/types'

export type ExportSale = SaleRow & { refunded_by: string | null }

export type ReportData = {
  range: DateRange
  branchName: string
  summary: Summary
  daily: DailyPoint[]
  costs: CostRow[]
  sales: ExportSale[]
  staffNames: Map<string, string>
}

const MONEY = '#,##0.00'
const DATE = 'yyyy-mm-dd'
const DATE_TIME = 'yyyy-mm-dd hh:mm'
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000

const head = (value: string) => ({ value, fontWeight: 'bold' as const })
const money = (value: unknown) => ({ value: asNumber(value), format: MONEY })
const day = (isoDate: string) => ({ value: new Date(`${isoDate}T00:00:00Z`), format: DATE })
// Excel dates have no timezone and the writer uses the UTC clock, so shift to Manila time.
const when = (value: string) => ({ value: new Date(Date.parse(value) + MANILA_OFFSET_MS), format: DATE_TIME })
const widths = (...values: number[]) => values.map((width) => ({ width }))

export function buildSheets({ range, branchName, summary, daily, costs, sales, staffNames }: ReportData) {
  const completed = sales.filter((sale) => sale.status === 'completed')
  const refunded = sales.filter((sale) => sale.status === 'refunded')
  const refundTotal = refunded.reduce((sum, sale) => sum + asNumber(sale.total_amount), 0)

  return [
    {
      sheet: 'Summary',
      columns: widths(26, 18),
      data: [
        [head('Branch'), branchName],
        [head('From'), day(range.startDate)],
        [head('To'), day(range.endDate)],
        [],
        [head('Total sales'), money(summary.total_sales)],
        [head('Total item cost'), money(summary.total_cost)],
        [head('Gross profit'), money(summary.gross_profit)],
        [
          head('Profit margin'),
          summary.profit_margin === null ? '—' : { value: summary.profit_margin / 100, format: '0.00%' },
        ],
        [head('Transactions'), summary.transaction_count],
        [head('Items sold'), summary.items_sold],
        [head('Average sale'), money(summary.average_sale)],
        [],
        [head('Refunded sales'), refunded.length],
        [head('Refunded amount'), money(refundTotal)],
        ['Refunded sales are not part of the totals above.'],
      ],
    },
    {
      sheet: 'Daily',
      columns: widths(14, 14, 16, 16, 16),
      stickyRowsCount: 1,
      data: [
        ['Date', 'Transactions', 'Sales', 'Item cost', 'Gross profit'].map(head),
        ...daily.map((row) => [
          day(row.sale_date),
          row.transaction_count,
          money(row.total_sales),
          money(row.total_cost),
          money(row.gross_profit),
        ]),
      ],
    },
    {
      sheet: 'Sales',
      columns: widths(16, 18, 24, 10, 14, 14, 14),
      stickyRowsCount: 1,
      data: [
        ['Transaction', 'Date', 'Staff', 'Items', 'Total', 'Cash', 'Change'].map(head),
        ...completed.map((sale) => [
          sale.transaction_number,
          when(sale.created_at),
          staffName(sale.profiles),
          sale.item_count,
          money(sale.total_amount),
          money(sale.amount_received),
          money(sale.change_amount),
        ]),
      ],
    },
    {
      sheet: 'Item cost',
      columns: widths(32, 12, 16, 16),
      stickyRowsCount: 1,
      data: [
        ['Product', 'Qty sold', 'Cost per piece', 'Total cost'].map(head),
        ...costs.map((row) => [row.product_name, row.quantity_sold, money(row.cost_price), money(row.total_cost)]),
      ],
    },
    {
      sheet: 'Refunds',
      columns: widths(16, 18, 24, 10, 14, 18, 24),
      stickyRowsCount: 1,
      data: [
        ['Transaction', 'Sale date', 'Staff', 'Items', 'Refunded', 'Refund date', 'Refunded by'].map(head),
        ...refunded.map((sale) => [
          sale.transaction_number,
          when(sale.created_at),
          staffName(sale.profiles),
          sale.item_count,
          money(sale.total_amount),
          sale.refunded_at ? when(sale.refunded_at) : null,
          (sale.refunded_by && staffNames.get(sale.refunded_by)) || '—',
        ]),
      ],
    },
  ]
}
