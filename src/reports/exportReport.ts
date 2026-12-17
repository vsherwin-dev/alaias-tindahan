import type { DateRange } from '../lib/dates'
import { supabase } from '../lib/supabase'
import { fetchCostRows, fetchDaily, fetchSummary } from './queries'
import { buildSheets, type ExportSale } from './reportWorkbook'

async function fetchAllSales(range: DateRange, branchId: string): Promise<ExportSale[]> {
  const rows: ExportSale[] = []
  for (;;) {
    const { data, error, count } = await supabase
      .from('sales')
      .select(
        'id, transaction_number, created_at, item_count, total_amount, amount_received, change_amount, staff_id, status, refunded_at, refunded_by, profiles(full_name)',
        { count: 'exact' },
      )
      .in('status', ['completed', 'refunded'])
      .eq('branch_id', branchId)
      .gte('created_at', range.from)
      .lt('created_at', range.to)
      .order('created_at')
      .order('id')
      .range(rows.length, rows.length + 999)
    if (error) throw error
    rows.push(...((data ?? []) as ExportSale[]))
    // Stop on the count, not on a short page: the API may cap pages below 1000 rows.
    if (!data?.length || rows.length >= (count ?? 0)) return rows
  }
}

async function fetchStaffNames(): Promise<Map<string, string>> {
  const { data, error } = await supabase.from('profiles').select('id, full_name')
  if (error) throw error
  return new Map((data ?? []).map((row) => [row.id as string, row.full_name as string]))
}

export async function exportReport(range: DateRange, branchId: string, branchName: string) {
  const [summary, daily, costs, sales, staffNames, writer] = await Promise.all([
    fetchSummary(range, branchId),
    fetchDaily(range, branchId),
    fetchCostRows(range, branchId),
    fetchAllSales(range, branchId),
    fetchStaffNames(),
    import('write-excel-file/browser'),
  ])

  const sheets = buildSheets({ range, branchName, summary, daily, costs, sales, staffNames })
  const branch = branchName.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  await writer.default(sheets).toFile(`tindahan-${branch}-${range.startDate}-to-${range.endDate}.xlsx`)
}
