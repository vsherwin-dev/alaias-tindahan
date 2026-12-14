import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const supabaseUrl = url
export const supabaseKey = anonKey

export const supabaseConfigured = Boolean(url && anonKey)

export const supabase: SupabaseClient = supabaseConfigured
  ? createClient(url, anonKey)
  : (null as unknown as SupabaseClient)
