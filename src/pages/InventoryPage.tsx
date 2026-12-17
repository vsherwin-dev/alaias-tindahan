import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useBranch } from '../auth/BranchProvider'
import { useState } from 'react'
import { formatWhen } from '../lib/dates'
import { supabase } from '../lib/supabase'
import { errorText, type Product } from '../lib/types'
import { useToast } from '../ui/toast'
import { Banner, Button, Dialog, EmptyState, Loading, Pager, TextField } from '../ui/primitives'

const PAGE_SIZE = 15

type Movement = {
  id: string
  movement_type: string
  quantity_change: number
  previous_quantity: number
  new_quantity: number
  notes: string | null
  created_at: string
  products: { name: string } | { name: string }[] | null
  profiles: { full_name: string } | { full_name: string }[] | null
}

const labels: Record<string, string> = {
  initial: 'Opening',
  stock_in: 'Stock in',
  sale: 'Sale',
  adjustment: 'Adjustment',
  refund: 'Refund',
}

function relatedName(value: { name?: string; full_name?: string } | { name?: string; full_name?: string }[] | null) {
  if (!value) return '—'
  const row = Array.isArray(value) ? value[0] : value
  return row?.name || row?.full_name || '—'
}

export function InventoryPage() {
  const { branchId, branchName } = useBranch()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(0)
  const [target, setTarget] = useState<Product | null>(null)
  const [mode, setMode] = useState<'stock_in' | 'adjustment'>('stock_in')
  const [amount, setAmount] = useState('')
  const [notes, setNotes] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  const products = useQuery({
    queryKey: ['inventory-products', branchId],
    enabled: Boolean(branchId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('products')
        .select('id, name, category, stock_quantity, low_stock_threshold, is_active')
        .eq('is_active', true)
        .eq('branch_id', branchId!)
        .order('name')
      if (error) throw error
      return (data ?? []) as Pick<Product, 'id' | 'name' | 'category' | 'stock_quantity' | 'low_stock_threshold' | 'is_active'>[]
    },
  })

  const movements = useQuery({
    queryKey: ['movements', branchId, page],
    enabled: Boolean(branchId),
    queryFn: async () => {
      const start = page * PAGE_SIZE
      const { data, error, count } = await supabase
        .from('inventory_movements')
        .select('id, movement_type, quantity_change, previous_quantity, new_quantity, notes, created_at, products!inner(name, branch_id), profiles(full_name)', { count: 'exact' })
        .eq('products.branch_id', branchId!)
        .order('created_at', { ascending: false })
        .range(start, start + PAGE_SIZE - 1)
      if (error) throw error
      return { rows: (data ?? []) as Movement[], count: count ?? 0 }
    },
  })

  const adjust = useMutation({
    mutationFn: async () => {
      if (!target) throw new Error('Pick a product')
      const quantity = Math.trunc(Number(amount))
      if (!Number.isFinite(quantity) || quantity === 0) throw new Error('Enter a quantity other than zero')
      const change = mode === 'stock_in' ? Math.abs(quantity) : quantity
      const { error } = await supabase.rpc('adjust_inventory', {
        p_product_id: target.id,
        p_quantity_change: change,
        p_movement_type: mode,
        p_notes: notes,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setTarget(null)
      setAmount('')
      setNotes('')
      toast('Stock updated')
      await queryClient.invalidateQueries({ queryKey: ['inventory-products'] })
      await queryClient.invalidateQueries({ queryKey: ['movements'] })
      await queryClient.invalidateQueries({ queryKey: ['products'] })
      await queryClient.invalidateQueries({ queryKey: ['low-stock'] })
    },
    onError: (error) => setFormError(errorText(error)),
  })

  function open(product: Product, nextMode: 'stock_in' | 'adjustment') {
    setTarget(product)
    setMode(nextMode)
    setAmount('')
    setNotes('')
    setFormError(null)
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Inventory</h1>
        <p className="text-sm text-muted">{branchName} only. Stock here does not change the other branch.</p>
      </header>
      {products.error ? <Banner>{errorText(products.error)}</Banner> : null}
      {products.isLoading ? <Loading label="Loading stock" /> : null}
      {products.data && products.data.length === 0 ? (
        <EmptyState title="No products yet" body="Add a product first. Its opening stock shows up here." />
      ) : null}
      {products.data && products.data.length > 0 ? (
        <div className="overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 text-right font-medium">Stock</th>
                <th className="px-4 py-3 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {products.data.map((product) => (
                <tr key={product.id} className="border-t border-line">
                  <td className="px-4 py-3">
                    <p className="font-semibold">{product.name}</p>
                    <p className="text-muted">{product.category}</p>
                  </td>
                  <td className={`px-4 py-3 text-right font-semibold ${product.stock_quantity <= product.low_stock_threshold ? 'text-clay' : ''}`}>
                    {product.stock_quantity}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button tone="quiet" onClick={() => open(product as Product, 'stock_in')}>
                      Stock in
                    </Button>
                    <Button tone="ghost" className="ml-1" onClick={() => open(product as Product, 'adjustment')}>
                      Adjust
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Movement history</h2>
        {movements.error ? <Banner>{errorText(movements.error)}</Banner> : null}
        {movements.isLoading ? <Loading /> : null}
        {movements.data && movements.data.rows.length === 0 ? (
          <p className="text-sm text-muted">No movements yet.</p>
        ) : null}
        {movements.data && movements.data.rows.length > 0 ? (
          <div className="overflow-x-auto rounded-2xl border border-line bg-card">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">When</th>
                  <th className="px-4 py-3 font-medium">Product</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 text-right font-medium">Change</th>
                  <th className="px-4 py-3 text-right font-medium">After</th>
                  <th className="px-4 py-3 font-medium">By</th>
                </tr>
              </thead>
              <tbody>
                {movements.data.rows.map((row) => (
                  <tr key={row.id} className="border-t border-line">
                    <td className="px-4 py-3">{formatWhen(row.created_at)}</td>
                    <td className="px-4 py-3">{relatedName(row.products)}</td>
                    <td className="px-4 py-3">
                      {labels[row.movement_type] ?? row.movement_type}
                      {row.notes ? <p className="text-muted">{row.notes}</p> : null}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {row.quantity_change > 0 ? `+${row.quantity_change}` : row.quantity_change}
                    </td>
                    <td className="px-4 py-3 text-right">{row.new_quantity}</td>
                    <td className="px-4 py-3">{relatedName(row.profiles)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <Pager page={page} pageSize={PAGE_SIZE} total={movements.data?.count ?? 0} onPage={setPage} />
      </section>

      <Dialog open={Boolean(target)} title={mode === 'stock_in' ? 'Stock in' : 'Adjust stock'} onClose={() => setTarget(null)}>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            adjust.mutate()
          }}
        >
          <p className="text-sm text-muted">
            {target?.name} has {target?.stock_quantity} in stock.
          </p>
          {formError ? <Banner>{formError}</Banner> : null}
          <TextField
            label={mode === 'stock_in' ? 'Pieces to add' : 'Change (use a minus to remove)'}
            name="amount"
            type="number"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
          <TextField
            label="Note"
            name="notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            hint={mode === 'adjustment' ? 'Required for an adjustment.' : 'Optional.'}
          />
          <Button type="submit" disabled={adjust.isPending}>
            {adjust.isPending ? 'Saving…' : 'Save movement'}
          </Button>
        </form>
      </Dialog>
    </div>
  )
}
