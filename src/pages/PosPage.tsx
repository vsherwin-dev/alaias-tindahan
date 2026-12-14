import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Minus, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useBranch } from '../auth/BranchProvider'
import { formatPeso, asNumber } from '../lib/format'
import { supabase } from '../lib/supabase'
import { errorText, type CheckoutResult, type PosProduct } from '../lib/types'
import { useToast } from '../ui/toast'
import { ProductImage } from '../ui/ProductImage'
import { Banner, Button, Dialog, EmptyState, Loading, TextField } from '../ui/primitives'

type CartLine = {
  productId: string
  name: string
  retailPrice: number
  quantity: number
}

export function PosPage() {
  const { branchId, branchName } = useBranch()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [qty, setQty] = useState<Record<string, string>>({})
  const [cart, setCart] = useState<CartLine[]>([])
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [requestId, setRequestId] = useState<string | null>(null)
  const [received, setReceived] = useState('')
  const [result, setResult] = useState<CheckoutResult | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    setCart([])
    setRequestId(null)
  }, [branchId])

  const products = useQuery({
    queryKey: ['pos-products', branchId, search],
    enabled: Boolean(branchId),
    queryFn: async () => {
      let query = supabase.from('pos_products').select('*').eq('branch_id', branchId!).order('name').limit(60)
      if (search.trim()) query = query.ilike('name', `%${search.trim()}%`)
      const { data, error } = await query
      if (error) throw error
      return (data ?? []) as PosProduct[]
    },
  })

  const stockById = useMemo(() => {
    const map = new Map<string, number>()
    products.data?.forEach((product) => map.set(product.id, product.stock_quantity))
    return map
  }, [products.data])

  const total = cart.reduce((sum, line) => sum + line.retailPrice * line.quantity, 0)
  const receivedAmount = Number(received)
  const previewChange = Number.isFinite(receivedAmount) ? Math.max(0, receivedAmount - total) : 0
  const short = !Number.isFinite(receivedAmount) || receivedAmount < total

  function changeCart(next: CartLine[]) {
    setCart(next)
    setRequestId(null)
  }

  function addProduct(product: PosProduct) {
    const requested = Math.max(1, Math.floor(Number(qty[product.id] || '1')))
    const current = cart.find((line) => line.productId === product.id)?.quantity ?? 0
    const nextQty = Math.min(product.stock_quantity, current + requested)
    if (nextQty <= 0) return
    const rest = cart.filter((line) => line.productId !== product.id)
    changeCart([
      ...rest,
      {
        productId: product.id,
        name: product.name,
        retailPrice: asNumber(product.retail_price),
        quantity: nextQty,
      },
    ])
  }

  function setLineQty(productId: string, quantity: number) {
    const stock = stockById.get(productId) ?? quantity
    const next = Math.max(1, Math.min(stock, quantity))
    changeCart(cart.map((line) => (line.productId === productId ? { ...line, quantity: next } : line)))
  }

  const checkout = useMutation({
    mutationFn: async () => {
      const id = requestId ?? crypto.randomUUID()
      setRequestId(id)
      const { data, error } = await supabase.rpc('process_checkout', {
        p_items: cart.map((line) => ({ product_id: line.productId, quantity: line.quantity })),
        p_amount_received: Math.round(receivedAmount * 100) / 100,
        p_client_request_id: id,
      })
      if (error) throw error
      const row = data as CheckoutResult
      return {
        ...row,
        total_amount: asNumber(row.total_amount),
        amount_received: asNumber(row.amount_received),
        change_amount: asNumber(row.change_amount),
        items: (row.items ?? []).map((item) => ({
          ...item,
          quantity: asNumber(item.quantity),
          retail_price: asNumber(item.retail_price),
          subtotal: asNumber(item.subtotal),
        })),
      } satisfies CheckoutResult
    },
    onSuccess: async (sale) => {
      setCheckoutOpen(false)
      setResult(sale)
      setCart([])
      setRequestId(null)
      setReceived('')
      toast(sale.duplicate ? 'This checkout was already saved' : 'Sale completed')
      await queryClient.invalidateQueries({ queryKey: ['pos-products'] })
      await queryClient.invalidateQueries({ queryKey: ['products'] })
    },
    onError: (error) => setFormError(errorText(error)),
  })

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
      <section>
        <header className="mb-4">
          <img src="/store.png" alt="" className="mx-auto mb-4 h-56 w-full object-contain" />
          <h1 className="text-2xl font-semibold">POS</h1>
          <p className="text-sm text-muted">{branchName}. Search, set a quantity, and add it to the cart.</p>
        </header>
        <TextField label="Search products" name="pos-search" value={search} onChange={(event) => setSearch(event.target.value)} />
        {products.error ? <div className="mt-3"><Banner>{errorText(products.error)}</Banner></div> : null}
        {products.isLoading ? <div className="mt-4"><Loading label="Loading products" /></div> : null}
        {products.data && products.data.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="Nothing to sell yet" body="The superadmin needs to add products before checkout." />
          </div>
        ) : null}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {products.data?.map((product) => (
            <article key={product.id} className="rounded-2xl border border-line bg-card p-4">
              <ProductImage name={product.name} url={product.image_url} fit="contain" className="mb-3 h-32 w-full overflow-hidden rounded-xl bg-paper text-2xl" />
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-semibold">{product.name}</h2>
                <p className="text-lg font-semibold text-store">{formatPeso(product.retail_price)}</p>
              </div>
              <p className={`mt-1 text-sm ${product.stock_quantity <= product.low_stock_threshold ? 'text-clay' : 'text-muted'}`}>
                {product.stock_quantity} in stock
              </p>
              <div className="mt-3 flex gap-2">
                <input
                  aria-label={`Quantity for ${product.name}`}
                  type="number"
                  min={1}
                  max={product.stock_quantity}
                  value={qty[product.id] ?? '1'}
                  disabled={product.stock_quantity === 0}
                  onChange={(event) => setQty({ ...qty, [product.id]: event.target.value })}
                  className="min-h-11 w-20 rounded-xl border border-line bg-paper px-3 text-base"
                />
                <Button className="flex-1" disabled={product.stock_quantity === 0} onClick={() => addProduct(product)}>
                  Add
                </Button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <aside className="h-fit rounded-2xl border border-line bg-card p-4 lg:sticky lg:top-4">
        <h2 className="text-lg font-semibold">Cart</h2>
        {cart.length === 0 ? <p className="mt-3 text-sm text-muted">No items yet.</p> : null}
        <ul className="mt-3 space-y-3">
          {cart.map((line) => (
            <li key={line.productId} className="border-b border-line pb-3">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium">{line.name}</p>
                <button type="button" aria-label={`Remove ${line.name}`} onClick={() => changeCart(cart.filter((item) => item.productId !== line.productId))}>
                  <Trash2 size={16} />
                </button>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button type="button" className="grid size-10 place-items-center rounded-lg border border-line" aria-label="Decrease quantity" onClick={() => setLineQty(line.productId, line.quantity - 1)}>
                    <Minus size={16} />
                  </button>
                  <span className="w-8 text-center font-semibold">{line.quantity}</span>
                  <button type="button" className="grid size-10 place-items-center rounded-lg border border-line" aria-label="Increase quantity" onClick={() => setLineQty(line.productId, line.quantity + 1)}>
                    <Plus size={16} />
                  </button>
                </div>
                <p className="font-semibold">{formatPeso(line.retailPrice * line.quantity)}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex items-center justify-between">
          <span className="text-sm text-muted">Total</span>
          <span className="text-2xl font-semibold">{formatPeso(total)}</span>
        </div>
        <Button
          className="mt-4 w-full"
          disabled={cart.length === 0}
          onClick={() => {
            setFormError(null)
            setReceived('')
            setRequestId((current) => current ?? crypto.randomUUID())
            setCheckoutOpen(true)
          }}
        >
          Proceed to checkout
        </Button>
      </aside>

      <Dialog open={checkoutOpen} title="Checkout" onClose={() => setCheckoutOpen(false)}>
        <div className="space-y-3 text-sm">
          {cart.map((line) => (
            <div key={line.productId} className="flex justify-between gap-3">
              <span>
                {line.name} × {line.quantity}
              </span>
              <span>{formatPeso(line.retailPrice * line.quantity)}</span>
            </div>
          ))}
          <div className="flex justify-between border-t border-line pt-3 text-base font-semibold">
            <span>Total</span>
            <span>{formatPeso(total)}</span>
          </div>
          {formError ? <Banner>{formError}</Banner> : null}
          <TextField
            label="Amount received"
            name="received"
            type="number"
            min={0}
            step="0.01"
            value={received}
            onChange={(event) => setReceived(event.target.value)}
          />
          <p className="text-muted">{short ? 'Enter enough cash to cover the total.' : `Change ${formatPeso(previewChange)}`}</p>
          <Button className="w-full" disabled={short || checkout.isPending} onClick={() => checkout.mutate()}>
            {checkout.isPending ? 'Saving…' : 'Confirm purchase'}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(result)}
        title="Sale completed"
        onClose={() => setResult(null)}
      >
        {result ? (
          <div className="space-y-3 text-sm">
            <p className="text-lg font-semibold">{result.transaction_number}</p>
            {result.items.map((item) => (
              <div key={`${item.product_name}-${item.quantity}`} className="flex justify-between gap-3">
                <span>
                  {item.product_name} × {item.quantity}
                </span>
                <span>{formatPeso(item.subtotal)}</span>
              </div>
            ))}
            <div className="border-t border-line pt-3">
              <p>Total {formatPeso(result.total_amount)}</p>
              <p>Cash {formatPeso(result.amount_received)}</p>
              <p className="text-xl font-semibold">Change {formatPeso(result.change_amount)}</p>
            </div>
            <Button onClick={() => setResult(null)}>New sale</Button>
          </div>
        ) : null}
      </Dialog>
    </div>
  )
}
