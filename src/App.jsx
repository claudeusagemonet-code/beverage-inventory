import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import AddBottleForm from './AddBottleForm'

function SignIn() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState('idle')
  const [error, setError] = useState('')

  async function send(e) {
    e.preventDefault()
    setState('sending')
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    })
    if (error) { setError(error.message); setState('error') } else setState('sent')
  }

  if (state === 'sent')
    return <p className="note">Check your inbox for {email}. Open the link on this device to sign in.</p>

  return (
    <form onSubmit={send} className="stack">
      <h1>Cellar</h1>
      <p className="note">Sign in with your email. We send you a link, no password needed.</p>
      <label>Email
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      {state === 'error' && <p className="error">{error}</p>}
      <button disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send sign-in link'}</button>
    </form>
  )
}

// Starting rule: warmer storage ages wine faster (factor 1.0 at 13 °C). Review with real data.
function agingFactor(temp) {
  const f = 1 + 0.03 * (temp - 13)
  return Math.round(Math.min(1.6, Math.max(0.7, f)) * 100) / 100
}

function NewCellar({ onCreated }) {
  const [name, setName] = useState('')
  const [temp, setTemp] = useState('13')
  const [humidity, setHumidity] = useState('')
  const [light, setLight] = useState('dark')
  const [error, setError] = useState('')

  async function create(e) {
    e.preventDefault()
    const t = Number(temp)
    const { data, error } = await supabase.from('cellars').insert({
      name: name.trim(),
      storage_temp_c: t,
      humidity_pct: humidity === '' ? null : Number(humidity),
      light,
      aging_factor: agingFactor(t),
    }).select().single()
    if (error) setError(error.message); else onCreated(data)
  }

  return (
    <form onSubmit={create} className="stack">
      <h2>New cellar</h2>
      <label>Name<input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Basement rack" /></label>
      <label>Temperature (°C)<input type="number" step="0.5" required value={temp} onChange={(e) => setTemp(e.target.value)} /></label>
      <label>Humidity (%), optional<input type="number" min="0" max="100" value={humidity} onChange={(e) => setHumidity(e.target.value)} /></label>
      <label>Light
        <select value={light} onChange={(e) => setLight(e.target.value)}>
          <option value="dark">Dark</option><option value="dim">Dim</option><option value="bright">Bright</option>
        </select>
      </label>
      {error && <p className="error">{error}</p>}
      <button>Create cellar</button>
    </form>
  )
}

function Home({ session }) {
  const [cellars, setCellars] = useState(null)
  const [current, setCurrent] = useState(null)
  const [creating, setCreating] = useState(false)

  async function load() {
    const { data } = await supabase.from('cellars').select('*').order('created_at')
    setCellars(data || [])
    setCurrent((c) => c || (data && data[0]) || null)
  }
  useEffect(() => { load() }, [])

  if (cellars === null) return <p className="note">Loading…</p>

  return (
    <div className="stack">
      <header>
        <h1>Cellar</h1>
        <button className="quiet" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </header>
      {cellars.length === 0 || creating ? (
        <NewCellar onCreated={(c) => { setCreating(false); setCurrent(c); load() }} />
      ) : (
        <>
          <label>Cellar
            <select value={current?.id} onChange={(e) => setCurrent(cellars.find((c) => c.id === e.target.value))}>
              {cellars.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <button className="quiet" onClick={() => setCreating(true)}>New cellar</button>
          {current && <AddBottleForm cellar={current} />}
        </>
      )}
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState(undefined)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  return (
    <main>
      {session === undefined ? <p className="note">Loading…</p> : session ? <Home session={session} /> : <SignIn />}
    </main>
  )
}
