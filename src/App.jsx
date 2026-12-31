import { useEffect, useState } from 'react'
import { rpc, saved, remember } from './supabase'
import Cellar from './Cellar'

const idFromHash = () => window.location.hash.match(/^#\/c\/([0-9a-f-]{36})$/i)?.[1] || null

function NewCellar() {
  const [f, setF] = useState({ name: '', password: '', temp: '13', humidity: '', light: 'dark' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function create(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const id = await rpc('create_cellar', {
        p_name: f.name, p_password: f.password, p_temp: Number(f.temp),
        p_humidity: f.humidity === '' ? null : Number(f.humidity), p_light: f.light,
      })
      remember(id, f.name.trim(), f.password)
      window.location.hash = `/c/${id}`
    } catch (err) { setError(err.message); setBusy(false) }
  }

  return (
    <form onSubmit={create} className="stack">
      <h2>New cellar</h2>
      <label>Name<input required value={f.name} onChange={set('name')} placeholder="Basement rack" /></label>
      <label>Password (at least 8 characters)<input required minLength="8" maxLength="72" autoComplete="new-password" type="password" value={f.password} onChange={set('password')} /></label>
      <div className="row">
        <label>Temperature (°C)<input type="number" step="0.5" min="-5" max="40" required value={f.temp} onChange={set('temp')} /></label>
        <label>Humidity (%)<input type="number" min="0" max="100" value={f.humidity} onChange={set('humidity')} /></label>
        <label>Light
          <select value={f.light} onChange={set('light')}>
            <option value="dark">Dark</option><option value="dim">Dim</option><option value="bright">Bright</option>
          </select>
        </label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>Create cellar</button>
    </form>
  )
}

function Join({ id, onJoined }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  async function join(e) {
    e.preventDefault()
    setError('')
    try {
      const data = await rpc('open_cellar', { p_id: id, p_password: password })
      remember(id, data.name, password)
      onJoined()
    } catch (err) { setError(err.message) }
  }

  return (
    <form onSubmit={join} className="stack">
      <h1>Join cellar</h1>
      <label>Password<input required autoFocus type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button>Open cellar</button>
      <a href="#/">Back</a>
    </form>
  )
}

export default function App() {
  const [id, setId] = useState(idFromHash)
  const [, refresh] = useState(0)
  useEffect(() => {
    const onHash = () => setId(idFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const cellars = saved()
  if (id && cellars[id]) return <main><Cellar key={id} id={id} password={cellars[id].password} onForget={() => refresh((n) => n + 1)} /></main>
  if (id) return <main><Join id={id} onJoined={() => refresh((n) => n + 1)} /></main>
  return (
    <main className="stack">
      <h1>Cellar</h1>
      {Object.entries(cellars).map(([cid, c]) => <a key={cid} className="card" href={`#/c/${cid}`}>{c.name}</a>)}
      <p className="note">To join someone’s cellar, open the link they sent you.</p>
      <NewCellar />
    </main>
  )
}
