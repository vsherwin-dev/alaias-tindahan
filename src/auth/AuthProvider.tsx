import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { errorText, type Profile } from '../lib/types'

type AuthValue = {
  session: Session | null
  profile: Profile | null
  loading: boolean
  authError: string | null
  clearAuthError: () => void
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true

    async function loadProfile(userId: string) {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, role, is_active, branch_id')
        .eq('id', userId)
        .maybeSingle()

      if (!alive) return
      if (error) {
        setAuthError(errorText(error))
        setProfile(null)
        setLoading(false)
        return
      }
      if (!data) {
        setAuthError('This login has no profile yet. Run the database migration, then sign in again.')
        setProfile(null)
        setLoading(false)
        return
      }
      if (!data.is_active) {
        setAuthError('This account is deactivated. Ask the superadmin to turn it back on.')
        setProfile(null)
        setSession(null)
        setLoading(false)
        await supabase.auth.signOut()
        return
      }
      setProfile(data as Profile)
      setLoading(false)
    }

    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return
      setSession(data.session)
      if (!data.session) setLoading(false)
    })

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      if (!next) {
        setProfile(null)
        setLoading(false)
        return
      }
      setLoading(true)
      setTimeout(() => {
        void loadProfile(next.user.id)
      }, 0)
    })

    return () => {
      alive = false
      subscription.subscription.unsubscribe()
    }
  }, [])

  const value = useMemo<AuthValue>(
    () => ({
      session,
      profile,
      loading,
      authError,
      clearAuthError: () => setAuthError(null),
      signIn: async (email, password) => {
        setAuthError(null)
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (error) throw error
      },
      signOut: async () => {
        await supabase.auth.signOut()
      },
    }),
    [session, profile, loading, authError],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
