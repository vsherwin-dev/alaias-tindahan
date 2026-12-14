import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { z } from 'zod'
import { useAuth } from '../auth/AuthProvider'
import { errorText } from '../lib/types'
import { Banner, Button, TextField } from '../ui/primitives'

const schema = z.object({
  email: z.string().trim().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
})

export function LoginPage() {
  const { profile, loading, signIn, authError, clearAuthError } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({})
  const [pending, setPending] = useState(false)

  if (!loading && profile) {
    return <Navigate to={profile.role === 'superadmin' ? '/dashboard' : '/pos'} replace />
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    clearAuthError()
    const parsed = schema.safeParse({ email, password })
    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors
      setErrors({ email: fieldErrors.email?.[0], password: fieldErrors.password?.[0] })
      return
    }
    setErrors({})
    setPending(true)
    try {
      await signIn(parsed.data.email, parsed.data.password)
    } catch (error) {
      setErrors({ form: errorText(error) })
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <form onSubmit={onSubmit} className="w-full max-w-md rounded-3xl border border-line bg-card p-6 shadow-sm">
        <p className="text-xs font-semibold tracking-wide text-store uppercase">Sari-sari store</p>
        <h1 className="mt-1 text-2xl font-semibold">Alaia's Tindahan</h1>
        <p className="mt-1 text-sm text-muted">Sign in with the account the superadmin gave you.</p>
        <div className="mt-6 space-y-4">
          {authError ? <Banner>{authError}</Banner> : null}
          {errors.form ? <Banner>{errors.form}</Banner> : null}
          <TextField
            label="Email"
            name="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={errors.email}
          />
          <TextField
            label="Password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={errors.password}
          />
          <Button type="submit" className="w-full" disabled={pending || loading}>
            {pending ? 'Signing in…' : 'Sign in'}
          </Button>
        </div>
      </form>
    </div>
  )
}
