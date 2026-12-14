import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Coins,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  TrendingUp,
  Users,
  Warehouse,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import { Button } from '../ui/primitives'

const adminLinks = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/products', label: 'Products', icon: Package },
  { to: '/inventory', label: 'Inventory', icon: Warehouse },
  { to: '/pos', label: 'POS', icon: ShoppingCart },
  { to: '/reports/sales', label: 'Sales reports', icon: Receipt },
  { to: '/reports/costs', label: 'Item cost', icon: Coins },
  { to: '/reports/profit', label: 'Profit', icon: TrendingUp },
  { to: '/staff', label: 'Staff', icon: Users },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const staffLinks = [
  { to: '/pos', label: 'POS', icon: ShoppingCart },
  { to: '/history', label: 'My sales', icon: Receipt },
]

export function AppShell() {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const links = profile?.role === 'superadmin' ? adminLinks : staffLinks

  const storeName = useQuery({
    queryKey: ['store-name'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('current_store_name')
      if (error) throw error
      return typeof data === 'string' && data.trim() ? data : "Alaia's Tindahan"
    },
  })

  async function logout() {
    await signOut()
    navigate('/login', { replace: true })
  }

  const nav = (
    <nav className="flex flex-1 flex-col gap-1">
      {links.map((link) => {
        const Icon = link.icon
        return (
          <NavLink
            key={link.to}
            to={link.to}
            onClick={() => setOpen(false)}
            className={({ isActive }) =>
              `flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold ${
                isActive ? 'bg-store text-ink' : 'text-ink hover:bg-store/10'
              }`
            }
          >
            <Icon size={18} aria-hidden />
            {link.label}
          </NavLink>
        )
      })}
    </nav>
  )

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="hidden border-r border-line bg-card lg:flex lg:min-h-screen lg:flex-col lg:p-4">
        <div className="mb-4 flex items-center gap-3 px-2">
          <img src="/store.png" alt="" className="size-12 shrink-0 rounded-xl" />
          <p className="text-lg leading-tight font-semibold">{storeName.data ?? "Alaia's Tindahan"}</p>
        </div>
        {nav}
        <AccountFooter name={profile?.full_name ?? ''} role={profile?.role ?? 'staff'} onLogout={logout} />
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-card/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2">
            <img src="/store.png" alt="" className="size-9 shrink-0 rounded-lg" />
            <div>
              <p className="text-sm font-semibold">{storeName.data ?? "Alaia's Tindahan"}</p>
              <p className="text-xs text-muted">{profile?.full_name}</p>
            </div>
          </div>
          <Button tone="quiet" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((value) => !value)}>
            {open ? <X size={18} /> : <Menu size={18} />}
          </Button>
        </header>
        {open ? (
          <div className="border-b border-line bg-card p-3 lg:hidden">
            {nav}
            <div className="mt-3">
              <Button tone="quiet" className="w-full" onClick={logout}>
                <LogOut size={16} />
                Log out
              </Button>
            </div>
          </div>
        ) : null}
        <main className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

function AccountFooter({
  name,
  role,
  onLogout,
}: {
  name: string
  role: string
  onLogout: () => void
}) {
  return (
    <div className="mt-4 border-t border-line pt-4">
      <p className="truncate px-2 text-sm font-semibold">{name}</p>
      <p className="px-2 text-xs text-muted capitalize">{role}</p>
      <Button tone="ghost" className="mt-2 w-full justify-start" onClick={onLogout}>
        <LogOut size={16} />
        Log out
      </Button>
    </div>
  )
}
