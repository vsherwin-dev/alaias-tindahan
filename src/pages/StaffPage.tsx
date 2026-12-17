import { createClient } from '@supabase/supabase-js'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { z } from 'zod'
import { useAuth } from '../auth/AuthProvider'
import { useBranch } from '../auth/BranchProvider'
import { formatWhen } from '../lib/dates'
import { formatPeso } from '../lib/format'
import { supabase, supabaseKey, supabaseUrl } from '../lib/supabase'
import { errorText, staffName, type Profile, type SaleRow } from '../lib/types'
import { useToast } from '../ui/toast'
import { Banner, Button, Dialog, EmptyState, Loading, RefundedTag, TextField } from '../ui/primitives'

const schema = z.object({
  fullName: z.string().trim().min(1, 'Name is required'),
  email: z.string().trim().email('Enter a valid email'),
  password: z.string().min(8, 'Use at least 8 characters'),
})

export function StaffPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const { profile: me } = useAuth()
  const { branches, branchId } = useBranch()
  const [staffBranch, setStaffBranch] = useState('')
  const [editing, setEditing] = useState<Profile | null>(null)
  const [editName, setEditName] = useState('')
  const [editBranch, setEditBranch] = useState('')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [watching, setWatching] = useState<Profile | null>(null)

  const staff = useQuery({
    queryKey: ['staff'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('id, full_name, role, is_active, branch_id').order('full_name')
      if (error) throw error
      return (data ?? []) as Profile[]
    },
  })

  const sales = useQuery({
    queryKey: ['staff-sales', watching?.id],
    enabled: Boolean(watching),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('sales')
        .select('id, transaction_number, created_at, item_count, total_amount, amount_received, change_amount, staff_id, status, refunded_at, profiles(full_name)')
        .eq('staff_id', watching!.id)
        .order('created_at', { ascending: false })
        .limit(20)
      if (error) throw error
      return (data ?? []) as SaleRow[]
    },
  })

  const createStaff = useMutation({
    mutationFn: async () => {
      const parsed = schema.safeParse({ fullName, email, password })
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Check the form')
      const chosenBranch = staffBranch || branchId
      if (!chosenBranch) throw new Error('Pick a branch')

      const invoked = await supabase.functions.invoke('create-staff', {
        body: {
          full_name: parsed.data.fullName,
          email: parsed.data.email,
          password: parsed.data.password,
          branch_id: chosenBranch,
        },
      })

      if (!invoked.error) return 'created'

      const signup = createClient(supabaseUrl, supabaseKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
      const { error } = await signup.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: { data: { full_name: parsed.data.fullName, branch_id: chosenBranch } },
      })
      if (error) throw error
      return 'signup'
    },
    onSuccess: async (mode) => {
      setFullName('')
      setEmail('')
      setPassword('')
      setFormError(null)
      toast(mode === 'created' ? 'Staff account created' : 'Staff account created. They can sign in after email confirmation if that is turned on.')
      await queryClient.invalidateQueries({ queryKey: ['staff'] })
    },
    onError: (error) => setFormError(errorText(error)),
  })

  const saveEdit = useMutation({
    mutationFn: async () => {
      if (!editing) throw new Error('Pick a staff account')
      const name = editName.trim()
      if (!name) throw new Error('Name is required')
      if (editing.role === 'staff' && !editBranch) throw new Error('Pick a branch')
      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: name,
          branch_id: editing.role === 'staff' ? editBranch : null,
        })
        .eq('id', editing.id)
      if (error) throw error
    },
    onSuccess: async () => {
      setEditing(null)
      toast('Staff updated')
      await queryClient.invalidateQueries({ queryKey: ['staff'] })
    },
    onError: (error) => setFormError(errorText(error)),
  })

  const toggle = useMutation({
    mutationFn: async (member: Profile) => {
      const { error } = await supabase.from('profiles').update({ is_active: !member.is_active }).eq('id', member.id)
      if (error) throw error
    },
    onSuccess: async () => {
      toast('Staff updated')
      await queryClient.invalidateQueries({ queryKey: ['staff'] })
    },
    onError: (error) => toast(errorText(error)),
  })

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Staff</h1>
        <p className="text-sm text-muted">New accounts are staff. They can use the POS and see their own sales.</p>
      </header>

      <form
        className="grid gap-3 rounded-2xl border border-line bg-card p-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          createStaff.mutate()
        }}
      >
        <h2 className="font-semibold sm:col-span-2">Create a staff login</h2>
        {formError ? <div className="sm:col-span-2"><Banner>{formError}</Banner></div> : null}
        <TextField label="Full name" name="fullName" value={fullName} onChange={(event) => setFullName(event.target.value)} />
        <TextField label="Email" name="email" type="email" autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} />
        <TextField label="Password" name="password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
        <label className="text-sm font-medium">
          Branch
          <select
            className="field mt-1.5 block min-h-11 w-full rounded-xl border border-line bg-card px-3 text-base"
            value={staffBranch || branchId || ''}
            onChange={(event) => setStaffBranch(event.target.value)}
          >
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end">
          <Button type="submit" disabled={createStaff.isPending}>
            {createStaff.isPending ? 'Creating…' : 'Create staff'}
          </Button>
        </div>
      </form>

      {staff.error ? <Banner>{errorText(staff.error)}</Banner> : null}
      {staff.isLoading ? <Loading label="Loading staff" /> : null}
      {staff.data && staff.data.length === 0 ? <EmptyState title="No profiles yet" body="Create the first staff login above." /> : null}
      {staff.data && staff.data.length > 0 ? (
        <div className="overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Branch</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {staff.data.map((member) => (
                <tr key={member.id} className="border-t border-line">
                  <td className="px-4 py-3 font-semibold">{member.full_name}</td>
                  <td className="px-4 py-3 capitalize">{member.role}</td>
                  <td className="px-4 py-3">{branches.find((branch) => branch.id === member.branch_id)?.name ?? 'All branches'}</td>
                  <td className="px-4 py-3">{member.is_active ? 'Active' : 'Inactive'}</td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      tone="quiet"
                      onClick={() => {
                        setFormError(null)
                        setEditing(member)
                        setEditName(member.full_name)
                        setEditBranch(member.branch_id ?? branchId ?? '')
                      }}
                    >
                      Edit
                    </Button>
                    <Button tone="quiet" className="ml-1" onClick={() => setWatching(member)}>
                      Sales
                    </Button>
                    {member.id !== me?.id ? (
                      <Button tone="ghost" className="ml-1" onClick={() => toggle.mutate(member)}>
                        {member.is_active ? 'Deactivate' : 'Activate'}
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <Dialog open={Boolean(editing)} title="Edit staff" onClose={() => setEditing(null)}>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            saveEdit.mutate()
          }}
        >
          {formError ? <Banner>{formError}</Banner> : null}
          <TextField label="Full name" name="editName" value={editName} onChange={(event) => setEditName(event.target.value)} />
          {editing?.role === 'staff' ? (
            <label className="block text-sm font-medium">
              Branch
              <select
                className="field mt-1.5 block min-h-11 w-full rounded-xl border border-line bg-card px-3 text-base"
                value={editBranch}
                onChange={(event) => setEditBranch(event.target.value)}
              >
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-sm text-muted">This owner can open every branch from the menu.</p>
          )}
          <Button type="submit" disabled={saveEdit.isPending}>
            {saveEdit.isPending ? 'Saving…' : 'Save'}
          </Button>
        </form>
      </Dialog>

      <Dialog open={Boolean(watching)} title={watching ? `${watching.full_name}'s sales` : 'Sales'} onClose={() => setWatching(null)}>
        {sales.isLoading ? <Loading /> : null}
        {sales.error ? <Banner>{errorText(sales.error)}</Banner> : null}
        {sales.data && sales.data.length === 0 ? <p className="text-sm text-muted">No sales yet.</p> : null}
        <ul className="divide-y divide-line">
          {sales.data?.map((sale) => (
            <li key={sale.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <div>
                <p className="font-semibold">
                  {sale.transaction_number} {sale.status === 'refunded' ? <RefundedTag /> : null}
                </p>
                <p className="text-muted">
                  {formatWhen(sale.created_at)} · {staffName(sale.profiles)}
                </p>
              </div>
              <p className={`font-semibold ${sale.status === 'refunded' ? 'text-muted line-through' : ''}`}>{formatPeso(sale.total_amount)}</p>
            </li>
          ))}
        </ul>
      </Dialog>
    </div>
  )
}
