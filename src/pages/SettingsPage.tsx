import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { BUSINESS_TZ } from '../lib/dates'
import { supabase } from '../lib/supabase'
import { errorText } from '../lib/types'
import { useToast } from '../ui/toast'
import { Banner, Button, Loading, TextField } from '../ui/primitives'

type Settings = {
  store_name: string
  timezone: string
}

export function SettingsPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [name, setName] = useState("Alaia's Tindahan")
  const [formError, setFormError] = useState<string | null>(null)

  const settings = useQuery({
    queryKey: ['settings'],
    queryFn: async () => {
      const { data, error } = await supabase.from('store_settings').select('store_name, timezone').eq('id', 1).single()
      if (error) throw error
      return data as Settings
    },
  })

  useEffect(() => {
    if (settings.data) setName(settings.data.store_name)
  }, [settings.data])

  const save = useMutation({
    mutationFn: async () => {
      const storeName = name.trim()
      if (!storeName) throw new Error('Store name is required')
      const { error } = await supabase.from('store_settings').update({ store_name: storeName, updated_at: new Date().toISOString() }).eq('id', 1)
      if (error) throw error
    },
    onSuccess: async () => {
      toast('Settings saved')
      await queryClient.invalidateQueries({ queryKey: ['settings'] })
      await queryClient.invalidateQueries({ queryKey: ['store-name'] })
    },
    onError: (error) => setFormError(errorText(error)),
  })

  return (
    <div className="max-w-lg space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-muted">Reports use {BUSINESS_TZ}. That timezone stays fixed so daily totals do not shift.</p>
      </header>
      {settings.error ? <Banner>{errorText(settings.error)}</Banner> : null}
      {settings.isLoading ? <Loading label="Loading settings" /> : null}
      <form
        className="space-y-3 rounded-2xl border border-line bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault()
          setFormError(null)
          save.mutate()
        }}
      >
        {formError ? <Banner>{formError}</Banner> : null}
        <TextField label="Store name" name="store_name" value={name} onChange={(event) => setName(event.target.value)} />
        <TextField label="Timezone" name="timezone" value={settings.data?.timezone ?? BUSINESS_TZ} readOnly />
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save'}
        </Button>
      </form>
    </div>
  )
}
