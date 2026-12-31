import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false } }
)

export async function rpc(fn, args) {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data
}

// Joined cellars and their passwords stay on this device
// shortcut: password kept in localStorage; replace with real accounts if strangers use the phone
const KEY = 'cellars'
export const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} } }
export const remember = (id, name, password) => localStorage.setItem(KEY, JSON.stringify({ ...saved(), [id]: { name, password } }))
export const forget = (id) => { const all = saved(); delete all[id]; localStorage.setItem(KEY, JSON.stringify(all)) }
