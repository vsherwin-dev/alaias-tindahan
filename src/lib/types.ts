export type Role = 'superadmin' | 'staff'

export type Profile = {
  id: string
  full_name: string
  role: Role
  is_active: boolean
  branch_id: string | null
}

export type Branch = {
  id: string
  name: string
}

export type Product = {
  id: string
  name: string
  sku: string | null
  category: string
  stock_quantity: number
  cost_price: number
  retail_price: number
  low_stock_threshold: number
  is_active: boolean
  image_url: string | null
  branch_id: string
  created_at: string
  updated_at: string
}

export type PosProduct = {
  id: string
  name: string
  sku: string | null
  category: string
  stock_quantity: number
  retail_price: number
  low_stock_threshold: number
  is_active: boolean
  image_url: string | null
  branch_id: string
}

export type SaleRow = {
  id: string
  transaction_number: string
  created_at: string
  item_count: number
  total_amount: number
  amount_received: number
  change_amount: number
  staff_id: string
  status: 'completed' | 'voided' | 'refunded'
  refunded_at: string | null
  profiles: { full_name: string } | { full_name: string }[] | null
}

export type Summary = {
  total_sales: number
  transaction_count: number
  items_sold: number
  total_cost: number
  gross_profit: number
  average_sale: number
  profit_margin: number | null
}

export type DailyPoint = {
  sale_date: string
  total_sales: number
  total_cost: number
  gross_profit: number
  transaction_count: number
}

export type CostRow = {
  product_name: string
  cost_price: number
  quantity_sold: number
  total_cost: number
}

export type CheckoutResult = {
  sale_id: string
  transaction_number: string
  total_amount: number
  amount_received: number
  change_amount: number
  duplicate: boolean
  items: {
    product_name: string
    quantity: number
    retail_price: number
    subtotal: number
  }[]
}

export function staffName(profiles: SaleRow['profiles']): string {
  if (!profiles) return 'Staff'
  if (Array.isArray(profiles)) return profiles[0]?.full_name ?? 'Staff'
  return profiles.full_name
}

export function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message: unknown }).message
    if (typeof message === 'string' && message.trim()) return message
  }
  return 'Something went wrong. Try again.'
}
