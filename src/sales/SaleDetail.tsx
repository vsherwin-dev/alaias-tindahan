import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { formatWhen, isManilaToday } from '../lib/dates'
import { formatPeso } from '../lib/format'
import { errorText, staffName, type SaleRow } from '../lib/types'
import { Banner, Button, Dialog, Loading, RefundedTag } from '../ui/primitives'
import { useToast } from '../ui/toast'

type AdminItem = {
  id: string
  product_name: string
  quantity: number
  retail_price: number
  cost_price: number
  subtotal: number
  total_cost: number
}

type StaffItem = {
  id: string
  product_name: string
  quantity: number
  retail_price: number
  subtotal: number
}

export function SaleDetail({
  sale,
  showCost,
  onClose,
}: {
  sale: SaleRow | null
  showCost: boolean
  onClose: () => void
}) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)

  const refund = useMutation({
    mutationFn: async (target: SaleRow) => {
      const { error } = await supabase.rpc('refund_sale', { p_sale_id: target.id })
      if (error) throw error
    },
    onSuccess: (_data, target) => {
      toast(`${target.transaction_number} refunded`)
      onClose()
      // A refund changes stock, sales, and every report.
      void queryClient.invalidateQueries()
    },
  })
  const resetRefund = refund.reset

  useEffect(() => {
    setConfirming(false)
    resetRefund()
  }, [sale?.id, resetRefund])

  const detail = useQuery({
    queryKey: ['sale-items', sale?.id, showCost],
    enabled: Boolean(sale),
    queryFn: async () => {
      if (showCost) {
        const { data, error } = await supabase
          .from('sale_items')
          .select('id, product_name, quantity, retail_price, cost_price, subtotal, total_cost')
          .eq('sale_id', sale!.id)
          .order('product_name')
        if (error) throw error
        return { kind: 'admin' as const, items: (data ?? []) as AdminItem[] }
      }
      const { data, error } = await supabase
        .from('my_sale_items')
        .select('id, product_name, quantity, retail_price, subtotal')
        .eq('sale_id', sale!.id)
        .order('product_name')
      if (error) throw error
      return { kind: 'staff' as const, items: (data ?? []) as StaffItem[] }
    },
  })

  return (
    <Dialog open={Boolean(sale)} title={sale?.transaction_number ?? 'Sale'} onClose={onClose}>
      {sale ? (
        <div className="space-y-3 text-sm">
          <p className="text-muted">
            {formatWhen(sale.created_at)}
            {showCost ? ` · ${staffName(sale.profiles)}` : ''}
          </p>
          {sale.status === 'refunded' ? (
            <p className="text-muted">
              <RefundedTag /> {sale.refunded_at ? formatWhen(sale.refunded_at) : null}
            </p>
          ) : null}
          {detail.isLoading ? <Loading label="Loading items" /> : null}
          {detail.error ? <Banner>{detail.error.message}</Banner> : null}
          {detail.data ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="text-muted">
                  <tr>
                    <th className="py-2 font-medium">Product</th>
                    <th className="py-2 text-right font-medium">Qty</th>
                    <th className="py-2 text-right font-medium">Price</th>
                    {showCost ? <th className="py-2 text-right font-medium">cost</th> : null}
                    <th className="py-2 text-right font-medium">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.data.items.map((item) => (
                    <tr key={item.id} className="border-t border-line">
                      <td className="py-2 pr-3">{item.product_name}</td>
                      <td className="py-2 text-right">{item.quantity}</td>
                      <td className="py-2 text-right">{formatPeso(item.retail_price)}</td>
                      {showCost && detail.data.kind === 'admin' ? (
                        <td className="py-2 text-right">{formatPeso((item as AdminItem).cost_price)}</td>
                      ) : null}
                      <td className="py-2 text-right">{formatPeso(item.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <div className="flex items-center justify-between border-t border-line pt-3">
            <span className="text-muted">Total</span>
            <span className="text-lg font-semibold">{formatPeso(sale.total_amount)}</span>
          </div>
          {showCost ? (
            <p className="text-muted">
              Cash {formatPeso(sale.amount_received)} · Change {formatPeso(sale.change_amount)}
            </p>
          ) : (
            <p className="text-muted">Change {formatPeso(sale.change_amount)}</p>
          )}
          {refund.error ? <Banner>{errorText(refund.error)}</Banner> : null}
          {confirming ? (
            <div className="space-y-3 rounded-xl border border-line p-3">
              <p>
                Give back {formatPeso(sale.total_amount)} and return all {sale.item_count} item(s) to stock? This cannot
                be undone.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button tone="danger" disabled={refund.isPending} onClick={() => refund.mutate(sale)}>
                  {refund.isPending ? 'Refunding…' : 'Confirm refund'}
                </Button>
                <Button tone="quiet" disabled={refund.isPending} onClick={() => setConfirming(false)}>
                  Keep sale
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button tone="quiet" onClick={onClose}>
                Close
              </Button>
              {sale.status === 'completed' && isManilaToday(sale.created_at) ? (
                <Button tone="danger" onClick={() => setConfirming(true)}>
                  Refund sale
                </Button>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </Dialog>
  )
}

export function useSaleSelection() {
  const [sale, setSale] = useState<SaleRow | null>(null)
  return { sale, setSale }
}
