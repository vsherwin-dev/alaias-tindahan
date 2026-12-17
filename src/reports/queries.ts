import { useQuery } from '@tanstack/react-query'
import { eachDate, type DateRange } from '../lib/dates'
import { asNumber } from '../lib/format'
import { supabase } from '../lib/supabase'
import type { CostRow, DailyPoint, Summary } from '../lib/types'

export async function fetchSummary(range: DateRange, branchId: string): Promise<Summary> {
  const { data, error } = await supabase.rpc('report_summary', {
    p_from: range.from,
    p_to: range.to,
    p_branch_id: branchId,
  })
  if (error) throw error
  const row = (data ?? {}) as Partial<Summary>
  return {
    total_sales: asNumber(row.total_sales),
    transaction_count: asNumber(row.transaction_count),
    items_sold: asNumber(row.items_sold),
    total_cost: asNumber(row.total_cost),
    gross_profit: asNumber(row.gross_profit),
    average_sale: asNumber(row.average_sale),
    profit_margin: row.profit_margin === null || row.profit_margin === undefined ? null : asNumber(row.profit_margin),
  }
}

export function useSummary(range: DateRange | null, branchId: string | null) {
  return useQuery({
    queryKey: ['report-summary', range?.from, range?.to, branchId],
    enabled: Boolean(range && branchId),
    queryFn: () => fetchSummary(range!, branchId!),
  })
}

export async function fetchDaily(range: DateRange, branchId: string): Promise<DailyPoint[]> {
  const { data, error } = await supabase.rpc('report_daily', {
    p_from: range.from,
    p_to: range.to,
    p_branch_id: branchId,
  })
  if (error) throw error
  const rows = ((data ?? []) as DailyPoint[]).map((row) => ({
    sale_date: String(row.sale_date).slice(0, 10),
    total_sales: asNumber(row.total_sales),
    total_cost: asNumber(row.total_cost),
    gross_profit: asNumber(row.gross_profit),
    transaction_count: asNumber(row.transaction_count),
  }))
  const byDate = new Map(rows.map((row) => [row.sale_date, row]))
  const span = eachDate(range.startDate, range.endDate)
  if (span.length > 62) return rows
  return span.map(
    (sale_date) =>
      byDate.get(sale_date) ?? {
        sale_date,
        total_sales: 0,
        total_cost: 0,
        gross_profit: 0,
        transaction_count: 0,
      },
  )
}

export function useDaily(range: DateRange | null, branchId: string | null) {
  return useQuery({
    queryKey: ['report-daily', range?.from, range?.to, branchId],
    enabled: Boolean(range && branchId),
    queryFn: () => fetchDaily(range!, branchId!),
  })
}

export async function fetchCostRows(range: DateRange, branchId: string): Promise<CostRow[]> {
  const { data, error } = await supabase.rpc('report_cogs_by_product', {
    p_from: range.from,
    p_to: range.to,
    p_branch_id: branchId,
  })
  if (error) throw error
  return ((data ?? []) as CostRow[]).map((row) => ({
    product_name: row.product_name,
    cost_price: asNumber(row.cost_price),
    quantity_sold: asNumber(row.quantity_sold),
    total_cost: asNumber(row.total_cost),
  }))
}

export function useCostRows(range: DateRange | null, branchId: string | null) {
  return useQuery({
    queryKey: ['report-cogs', range?.from, range?.to, branchId],
    enabled: Boolean(range && branchId),
    queryFn: () => fetchCostRows(range!, branchId!),
  })
}

export function useSalesPage(range: DateRange | null, page: number, pageSize: number, staffId?: string, branchId?: string | null) {
  return useQuery({
    queryKey: ['sales', range?.from, range?.to, page, staffId ?? 'all', branchId ?? 'any'],
    enabled: Boolean(range) && branchId !== null,
    queryFn: async () => {
      const start = page * pageSize
      let query = supabase
        .from('sales')
        .select(
          'id, transaction_number, created_at, item_count, total_amount, amount_received, change_amount, staff_id, status, refunded_at, profiles(full_name)',
          { count: 'exact' },
        )
        .in('status', ['completed', 'refunded'])
        .gte('created_at', range!.from)
        .lt('created_at', range!.to)
        .order('created_at', { ascending: false })
        .range(start, start + pageSize - 1)

      if (staffId) query = query.eq('staff_id', staffId)
      if (branchId) query = query.eq('branch_id', branchId)
      const { data, error, count } = await query
      if (error) throw error
      return { rows: data ?? [], count: count ?? 0 }
    },
  })
}
