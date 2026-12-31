import { useCallback, useEffect, useState } from 'react'
import { rpc, forget } from './supabase'
import { TYPES, FOODS, URGENCY, urgency, priceIn, filterBottles } from './lib'
import BottleForm from './BottleForm'

const noFilters = { text: '', type: '', year: '', food: '', urgency: '', min: '', max: '', currency: 'EUR', finished: false }
function Photo({ bottle, auth }) {
  const [data, setData] = useState(null)
  const load = (e) => e.target.open && !data && rpc('get_photo', { ...auth, p_bottle: bottle.id }).then(setData).catch(() => {})
  return (
    <details onToggle={load}>
      <summary>Photo</summary>
      {data ? <img className="photo" alt={bottle.name} src={`data:image/jpeg;base64,${data}`} /> : <p className="note">Loading…</p>}
    </details>
  )
}

const money = (n, currency) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(n)

export default function Cellar({ id, password, onForget }) {
  const [cellar, setCellar] = useState(null)
  const [q, setQ] = useState(noFilters)
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const auth = { p_id: id, p_password: password }

  const load = useCallback(async () => {
    try { setCellar(await rpc('open_cellar', { p_id: id, p_password: password })); setError('') }
    catch (err) { setError(err.message) }
  }, [id, password])
  useEffect(() => {
    load()
    // show other people's changes when coming back to the app
    window.addEventListener('focus', load)
    return () => window.removeEventListener('focus', load)
  }, [load])

  async function run(fn, args) {
    try { await rpc(fn, { ...auth, ...args }); await load() } catch (err) { setError(err.message) }
  }
  const leave = () => { forget(id); window.location.hash = '/'; onForget() }

  async function share() {
    const url = `${window.location.origin}${window.location.pathname}#/c/${id}`
    try {
      if (navigator.share) return await navigator.share({ title: cellar.name, url })
      await navigator.clipboard.writeText(url)
      setNotice('Link copied. Send the password separately.')
    } catch (err) { if (err.name !== 'AbortError') setNotice(url) }
  }

  if (!cellar) return (
    <div className="stack">
      {error ? <><p className="error" role="alert">{error}</p><button onClick={load}>Try again</button><button className="quiet" onClick={leave}>Remove from this phone</button></>
        : <p className="note">Loading…</p>}
    </div>
  )
  if (editing) return <BottleForm bottle={editing} cellar={cellar} auth={auth} onDone={() => { setEditing(null); load() }} />

  const set = (k) => (e) => setQ({ ...q, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const foods = [...new Set([...FOODS, ...cellar.bottles.flatMap((b) => b.recommended_for)])]
  const shown = filterBottles(cellar.bottles, q, cellar)

  return (
    <div className="stack">
      <header>
        <a href="#/">← Cellars</a>
        <button className="quiet" onClick={share}>Share link</button>
      </header>
      <h1>{cellar.name}</h1>
      {notice && <p className="ok">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button onClick={() => setEditing({})}>+ Add bottle</button>
      <input type="search" aria-label="Search" placeholder="Search name, producer, style…" value={q.text} onChange={set('text')} />
      <details>
        <summary>Filters</summary>
        <div className="stack">
          <div className="row">
            <label>Type<select value={q.type} onChange={set('type')}><option value="">All</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label>Year<input type="number" value={q.year} onChange={set('year')} /></label>
          </div>
          <div className="row">
            <label>Recommended for<select value={q.food} onChange={set('food')}><option value="">Any</option>{foods.map((f) => <option key={f}>{f}</option>)}</select></label>
            <label>Urgency<select value={q.urgency} onChange={set('urgency')}><option value="">Any</option>{Object.entries(URGENCY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          </div>
          <div className="row">
            <label>Price from<input type="number" min="0" value={q.min} onChange={set('min')} /></label>
            <label>to<input type="number" min="0" value={q.max} onChange={set('max')} /></label>
            <label>Currency<select value={q.currency} onChange={set('currency')}><option>EUR</option><option>USD</option></select></label>
          </div>
          <label className="check"><input type="checkbox" checked={q.finished} onChange={set('finished')} /> Show finished bottles</label>
          <label>USD for 1 EUR
            <input type="number" step="0.01" min="0.01" key={cellar.usd_per_eur} defaultValue={cellar.usd_per_eur}
              onBlur={(e) => Number(e.target.value) > 0 && Number(e.target.value) !== cellar.usd_per_eur && run('set_rate', { p_rate: Number(e.target.value) })} />
          </label>
          <button className="quiet" onClick={() => setQ(noFilters)}>Clear filters</button>
          <button className="quiet" onClick={leave}>Remove cellar from this phone</button>
        </div>
      </details>
      <p className="note">{shown.length} {shown.length === 1 ? 'entry' : 'entries'}, {shown.reduce((n, b) => n + b.quantity, 0)} in stock</p>
      {shown.map((b) => {
        const u = urgency(b, cellar.storage_temp_c)
        const other = b.currency === 'EUR' ? 'USD' : 'EUR'
        return (
          <article key={b.id} className="card">
            <h3>{b.name} {b.vintage}</h3>
            <p className="note">{[b.producer, b.type, b.style, b.volume_ml && `${b.volume_ml} ml`].filter(Boolean).join(' · ')}</p>
            <p><span className={`badge ${u}`}>{URGENCY[u]}</span>
              {b.price !== null && ` ${money(b.price, b.currency)} (${money(priceIn(b, other, cellar.usd_per_eur), other)})`}</p>
            {b.recommended_for.length > 0 && <p className="note">With: {b.recommended_for.join(', ')}</p>}
            {b.best_before && <p className="note">Best before {new Date(`${b.best_before}T00:00`).toLocaleDateString()}</p>}
            {b.comment && <p>{b.comment}</p>}
            {b.has_photo && <Photo bottle={b} auth={auth} />}
            <div className="actions">
              <button aria-label={`One less ${b.name}`} disabled={b.quantity === 0} onClick={() => run('change_quantity', { p_bottle: b.id, p_delta: -1 })}>−</button>
              <strong>{b.quantity}</strong>
              <button aria-label={`One more ${b.name}`} onClick={() => run('change_quantity', { p_bottle: b.id, p_delta: 1 })}>+</button>
              <button className="quiet" onClick={() => setEditing(b)}>Edit</button>
              <a target="_blank" rel="noreferrer" href={`https://www.vivino.com/search/wines?q=${encodeURIComponent([b.producer, b.name, b.vintage].filter(Boolean).join(' '))}`}>Vivino</a>
            </div>
          </article>
        )
      })}
    </div>
  )
}
