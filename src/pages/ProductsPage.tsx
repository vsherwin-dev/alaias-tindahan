import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useBranch } from '../auth/BranchProvider'
import { useEffect, useState } from 'react'
import { z } from 'zod'
import { formatPeso } from '../lib/format'
import { checkProductImage, uploadProductImage } from '../lib/images'
import { supabase } from '../lib/supabase'
import { errorText, type Product } from '../lib/types'
import { ProductImage } from '../ui/ProductImage'
import { useToast } from '../ui/toast'
import { Banner, Button, Dialog, EmptyState, Loading, Pager, TextField } from '../ui/primitives'

const PAGE_SIZE = 12

const schema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  sku: z.string().trim(),
  category: z.string().trim().min(1, 'Category is required'),
  stock: z.coerce.number().int().min(0, 'Stock cannot be negative'),
  cost: z.coerce.number().min(0, 'Puhunan cannot be negative'),
  retail: z.coerce.number().min(0, 'Retail price cannot be negative'),
  threshold: z.coerce.number().int().min(0, 'Threshold cannot be negative'),
})

type Draft = {
  name: string
  sku: string
  category: string
  stock: string
  cost: string
  retail: string
  threshold: string
}

const blank: Draft = {
  name: '',
  sku: '',
  category: 'General',
  stock: '0',
  cost: '',
  retail: '',
  threshold: '5',
}

function money(value: number) {
  return Math.round(value * 100) / 100
}

export function ProductsPage() {
  const { branchId, branchName } = useBranch()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [lowOnly, setLowOnly] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState<Product | null>(null)
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState<Draft>(blank)
  const [formError, setFormError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<Product | null>(null)
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [removePhoto, setRemovePhoto] = useState(false)

  useEffect(() => {
    setPage(0)
  }, [search, category, lowOnly, showArchived])

  const categories = useQuery({
    queryKey: ['categories', branchId],
    enabled: Boolean(branchId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('product_categories', { p_branch_id: branchId })
      if (error) throw error
      return ((data ?? []) as { category: string }[]).map((row) => row.category)
    },
  })

  const products = useQuery({
    queryKey: ['products', branchId, search, category, lowOnly, showArchived, page],
    enabled: Boolean(branchId),
    queryFn: async () => {
      const start = page * PAGE_SIZE
      let query = supabase.from('products').select('*', { count: 'exact' }).eq('branch_id', branchId!).order('name')
      if (search.trim()) query = query.ilike('name', `%${search.trim()}%`)
      if (category) query = query.eq('category', category)
      if (lowOnly) query = query.eq('is_low_stock', true)
      query = query.eq('is_active', !showArchived)
      const { data, error, count } = await query.range(start, start + PAGE_SIZE - 1)
      if (error) throw error
      return { rows: (data ?? []) as Product[], count: count ?? 0 }
    },
  })

  function showPreview(next: string | null) {
    setPreview((current) => {
      if (current?.startsWith('blob:')) URL.revokeObjectURL(current)
      return next
    })
  }

  function openCreate() {
    setEditing(null)
    setDraft(blank)
    setFormError(null)
    setPhoto(null)
    showPreview(null)
    setRemovePhoto(false)
    setCreating(true)
  }

  function openEdit(product: Product) {
    setCreating(false)
    setEditing(product)
    setFormError(null)
    setPhoto(null)
    showPreview(product.image_url)
    setRemovePhoto(false)
    setDraft({
      name: product.name,
      sku: product.sku ?? '',
      category: product.category,
      stock: String(product.stock_quantity),
      cost: String(product.cost_price),
      retail: String(product.retail_price),
      threshold: String(product.low_stock_threshold),
    })
  }

  const save = useMutation({
    mutationFn: async () => {
      const parsed = schema.safeParse(draft)
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Check the form')
      if (!branchId) throw new Error('Choose a branch')
      const payload = {
        name: parsed.data.name,
        sku: parsed.data.sku || null,
        category: parsed.data.category,
        cost_price: money(parsed.data.cost),
        retail_price: money(parsed.data.retail),
        low_stock_threshold: parsed.data.threshold,
      }
      let productId = editing?.id
      if (editing) {
        const { error } = await supabase.from('products').update(payload).eq('id', editing.id)
        if (error) throw error
      } else {
        const { data, error } = await supabase
          .from('products')
          .insert({ ...payload, stock_quantity: parsed.data.stock, branch_id: branchId })
          .select('id')
          .single()
        if (error) throw error
        productId = data.id
      }
      if (!productId) throw new Error('Product was not saved')
      if (removePhoto) {
        const { error } = await supabase.from('products').update({ image_url: null }).eq('id', productId)
        if (error) throw error
      } else if (photo) {
        const imageUrl = await uploadProductImage(productId, photo)
        const { error } = await supabase.from('products').update({ image_url: imageUrl }).eq('id', productId)
        if (error) throw error
      }
    },
    onSuccess: async () => {
      setCreating(false)
      setEditing(null)
      toast(editing ? 'Product updated' : 'Product added')
      await queryClient.invalidateQueries({ queryKey: ['products'] })
      await queryClient.invalidateQueries({ queryKey: ['categories'] })
      await queryClient.invalidateQueries({ queryKey: ['low-stock'] })
    },
    onError: (error) => setFormError(errorText(error)),
  })

  const archive = useMutation({
    mutationFn: async (product: Product) => {
      const { error } = await supabase.from('products').update({ is_active: false }).eq('id', product.id)
      if (error) throw error
    },
    onSuccess: async () => {
      setRemoving(null)
      toast('Product removed from the catalog')
      await queryClient.invalidateQueries({ queryKey: ['products'] })
    },
    onError: (error) => toast(errorText(error)),
  })

  const formOpen = creating || Boolean(editing)

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">Products</h1>
          <p className="text-sm text-muted">{branchName} stock and prices. Changes here do not rewrite old sales.</p>
        </div>
        <Button className="shrink-0" onClick={openCreate}>Add product</Button>
      </header>

      <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,16rem)_14rem_auto]">
        <TextField label="Search" name="search" value={search} onChange={(event) => setSearch(event.target.value)} />
        <label className="text-sm font-medium">
          Category
          <select
            className="field mt-1.5 block min-h-11 w-full rounded-xl border border-line bg-card px-3 text-base outline-none focus:border-store"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">All</option>
            {categories.data?.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <div className="flex min-h-11 items-center gap-4">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={lowOnly} onChange={(event) => setLowOnly(event.target.checked)} />
            Low stock
          </label>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
            Removed
          </label>
        </div>
      </div>

      {products.error ? <Banner>{errorText(products.error)}</Banner> : null}
      {products.isLoading ? <Loading label="Loading products" /> : null}
      {products.data && products.data.rows.length === 0 ? (
        <EmptyState title="No products yet" body="Add an item with its puhunan, retail price, and opening stock." />
      ) : null}

      {products.data && products.data.rows.length > 0 ? (
        <div className="overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="w-full text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-3 py-3 font-medium">Category</th>
                <th className="px-3 py-3 text-right font-medium">Stock</th>
                <th className="px-3 py-3 text-right font-medium">Puhunan</th>
                <th className="px-3 py-3 text-right font-medium">Retail</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {products.data.rows.map((product) => {
                const low = product.stock_quantity <= product.low_stock_threshold
                return (
                  <tr key={product.id} className="border-t border-line">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <ProductImage name={product.name} url={product.image_url} className="size-10 shrink-0 overflow-hidden rounded-lg" />
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{product.name}</p>
                          <p className="truncate text-muted">{product.sku || 'No SKU'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3">{product.category}</td>
                    <td className={`px-3 py-3 text-right font-semibold ${low ? 'text-clay' : ''}`}>
                      {product.stock_quantity}
                    </td>
                    <td className="px-3 py-3 text-right">{formatPeso(product.cost_price)}</td>
                    <td className="px-3 py-3 text-right">{formatPeso(product.retail_price)}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Button tone="quiet" className="min-h-9 px-3" onClick={() => openEdit(product)}>
                        Edit
                      </Button>
                      {product.is_active ? (
                        <Button tone="ghost" className="ml-1 min-h-9 px-3" onClick={() => setRemoving(product)}>
                          Remove
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      <Pager page={page} pageSize={PAGE_SIZE} total={products.data?.count ?? 0} onPage={setPage} />

      <Dialog
        open={formOpen}
        title={editing ? 'Edit product' : 'Add product'}
        onClose={() => {
          setCreating(false)
          setEditing(null)
        }}
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            save.mutate()
          }}
        >
          {formError ? <Banner>{formError}</Banner> : null}
          <div>
            <p className="text-sm font-medium">Photo</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <ProductImage
                name={draft.name || 'Item'}
                url={removePhoto ? null : preview}
                className="size-16 shrink-0 overflow-hidden rounded-xl text-lg"
              />
              <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-line px-4 text-sm font-semibold">
                Choose photo
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (!file) return
                    try {
                      checkProductImage(file)
                    } catch (error) {
                      setFormError(errorText(error))
                      return
                    }
                    setFormError(null)
                    setPhoto(file)
                    setRemovePhoto(false)
                    showPreview(URL.createObjectURL(file))
                  }}
                />
              </label>
              {preview && !removePhoto ? (
                <Button
                  tone="ghost"
                  onClick={() => {
                    setPhoto(null)
                    showPreview(null)
                    setRemovePhoto(true)
                  }}
                >
                  Remove photo
                </Button>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-muted">JPG, PNG, or WebP. 2 MB max.</p>
          </div>
          <TextField label="Name" name="name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          <TextField label="SKU / barcode" name="sku" value={draft.sku} onChange={(event) => setDraft({ ...draft, sku: event.target.value })} />
          <TextField
            label="Category"
            name="category"
            list="category-options"
            value={draft.category}
            onChange={(event) => setDraft({ ...draft, category: event.target.value })}
          />
          <datalist id="category-options">
            {categories.data?.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
          {editing ? null : (
            <TextField
              label="Opening stock"
              name="stock"
              type="number"
              min={0}
              value={draft.stock}
              onChange={(event) => setDraft({ ...draft, stock: event.target.value })}
              hint="Later stock changes are recorded in Inventory."
            />
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Puhunan per piece" name="cost" type="number" min={0} step="0.01" value={draft.cost} onChange={(event) => setDraft({ ...draft, cost: event.target.value })} />
            <TextField label="Retail price" name="retail" type="number" min={0} step="0.01" value={draft.retail} onChange={(event) => setDraft({ ...draft, retail: event.target.value })} />
          </div>
          <TextField label="Low-stock threshold" name="threshold" type="number" min={0} value={draft.threshold} onChange={(event) => setDraft({ ...draft, threshold: event.target.value })} />
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save'}
          </Button>
        </form>
      </Dialog>

      <Dialog open={Boolean(removing)} title="Remove product" onClose={() => setRemoving(null)}>
        <p className="text-sm text-muted">
          {removing?.name} leaves the catalog. Past sales keep the name and prices from the day they were sold.
        </p>
        <div className="mt-4 flex gap-2">
          <Button tone="danger" disabled={archive.isPending} onClick={() => removing && archive.mutate(removing)}>
            Remove
          </Button>
          <Button tone="quiet" onClick={() => setRemoving(null)}>
            Cancel
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
