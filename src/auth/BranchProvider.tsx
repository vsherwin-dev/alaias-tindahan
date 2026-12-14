import { useQuery } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from './AuthProvider'
import { supabase } from '../lib/supabase'
import type { Branch } from '../lib/types'

const STORAGE_KEY = 'alaias-branch'

type BranchValue = {
  branches: Branch[]
  branchId: string | null
  branchName: string
  setBranchId: (id: string) => void
  loading: boolean
}

const BranchContext = createContext<BranchValue | null>(null)

export function BranchProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const [picked, setPicked] = useState(() => localStorage.getItem(STORAGE_KEY) ?? '')

  const list = useQuery({
    queryKey: ['branches'],
    enabled: Boolean(profile),
    queryFn: async () => {
      const { data, error } = await supabase.from('branches').select('id, name').eq('is_active', true).order('name')
      if (error) throw error
      return (data ?? []) as Branch[]
    },
  })

  const branches = list.data ?? []
  const branchId = useMemo(() => {
    if (!profile) return null
    if (profile.role !== 'superadmin') return profile.branch_id
    if (branches.some((branch) => branch.id === picked)) return picked
    return branches[0]?.id ?? null
  }, [profile, branches, picked])

  useEffect(() => {
    if (profile?.role === 'superadmin' && branchId) localStorage.setItem(STORAGE_KEY, branchId)
  }, [profile?.role, branchId])

  const value = useMemo<BranchValue>(
    () => ({
      branches,
      branchId,
      branchName: branches.find((branch) => branch.id === branchId)?.name ?? 'Branch',
      setBranchId: setPicked,
      loading: Boolean(profile) && list.isLoading,
    }),
    [branches, branchId, list.isLoading, profile],
  )

  return <BranchContext.Provider value={value}>{children}</BranchContext.Provider>
}

export function useBranch() {
  const value = useContext(BranchContext)
  if (!value) throw new Error('useBranch must be used inside BranchProvider')
  return value
}
