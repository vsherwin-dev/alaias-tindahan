import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { BranchProvider } from './auth/BranchProvider'
import { AppShell } from './layout/AppShell'
import { supabaseConfigured } from './lib/supabase'
import { CostReportPage } from './pages/CostReportPage'
import { DashboardPage } from './pages/DashboardPage'
import { HistoryPage } from './pages/HistoryPage'
import { InventoryPage } from './pages/InventoryPage'
import { LoginPage } from './pages/LoginPage'
import { PosPage } from './pages/PosPage'
import { ProductsPage } from './pages/ProductsPage'
import { ProfitReportPage } from './pages/ProfitReportPage'
import { SalesReportPage } from './pages/SalesReportPage'
import { SettingsPage } from './pages/SettingsPage'
import { StaffPage } from './pages/StaffPage'
import { ToastProvider } from './ui/toast'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
})

function SetupScreen() {
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <h1 className="text-2xl font-semibold">Alaia's Tindahan</h1>
      <p className="mt-2 text-sm text-muted">
        Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to <code>.env.local</code>, then
        restart the dev server.
      </p>
    </main>
  )
}

function RequireAuth() {
  const { session, profile, loading } = useAuth()
  if (loading) return <p className="p-6 text-sm text-muted">Loading…</p>
  if (!session || !profile) return <Navigate to="/login" replace />
  return <Outlet />
}

function RequireAdmin() {
  const { profile } = useAuth()
  if (profile?.role !== 'superadmin') return <Navigate to="/pos" replace />
  return <Outlet />
}

function HomeRedirect() {
  const { profile, loading } = useAuth()
  if (loading) return <p className="p-6 text-sm text-muted">Loading…</p>
  if (!profile) return <Navigate to="/login" replace />
  return <Navigate to={profile.role === 'superadmin' ? '/dashboard' : '/pos'} replace />
}

export default function App() {
  if (!supabaseConfigured) return <SetupScreen />

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BranchProvider>
        <ToastProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route element={<RequireAuth />}>
                <Route element={<AppShell />}>
                  <Route path="/pos" element={<PosPage />} />
                  <Route path="/history" element={<HistoryPage />} />
                  <Route element={<RequireAdmin />}>
                    <Route path="/dashboard" element={<DashboardPage />} />
                    <Route path="/products" element={<ProductsPage />} />
                    <Route path="/inventory" element={<InventoryPage />} />
                    <Route path="/reports/sales" element={<SalesReportPage />} />
                    <Route path="/reports/costs" element={<CostReportPage />} />
                    <Route path="/reports/profit" element={<ProfitReportPage />} />
                    <Route path="/staff" element={<StaffPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                  </Route>
                </Route>
              </Route>
              <Route path="*" element={<HomeRedirect />} />
            </Routes>
          </BrowserRouter>
        </ToastProvider>
        </BranchProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}
