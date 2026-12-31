import { useState } from 'react'
import { supabase, rpc } from './supabase'
import { TYPES, FOODS } from './lib'

// shrink the photo before upload: faster on mobile data
async function toBase64(file) {
  const img = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = img.width * scale
  canvas.height = img.height * scale
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1]
}

export default function BottleForm({ bottle, cellar, auth, onDone }) {
  const [f, setF] = useState(() => ({
    name: '', producer: '', type: 'wine', style: '', vintage: '', volume_ml: '750',
    quantity: '1', price: '', currency: 'EUR', comment: '', recommended_for: [],
    ...Object.fromEntries(Object.entries(bottle).map(([k, v]) => [k, v ?? ''])),
    ...(bottle.id && !bottle.currency ? { currency: 'EUR' } : {}),
  }))
  const [lines, setLines] = useState([])
  const [custom, setCustom] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const set = (k) => (e) => setF((old) => ({ ...old, [k]: e.target.value }))
  const picked = f.recommended_for
  const toggle = (n) => setF({ ...f, recommended_for: picked.includes(n) ? picked.filter((x) => x !== n) : [...picked, n] })
  const addCustom = () => {
    const n = custom.trim()
    if (n && !picked.includes(n)) toggle(n)
    setCustom('')
  }
  const foods = [...new Set([...FOODS, ...cellar.bottles.flatMap((b) => b.recommended_for), ...picked])]
  const num = (v) => (v === '' ? null : Number(v))

  async function readLabel(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    setBusy(true); setError(''); setLines([])
    try {
      const { data, error } = await supabase.functions.invoke('ocr', {
        body: { id: auth.p_id, password: auth.p_password, image: await toBase64(file) },
      })
      if (error) throw new Error((await error.context?.json?.().catch(() => null))?.error || 'Label reading is not available')
      const found = data.text.split('\n').map((l) => l.trim()).filter(Boolean)
      if (!found.length) throw new Error('No text found. Try a closer, brighter photo.')
      setLines(found)
      const year = data.text.match(/\b(19|20)\d{2}\b/)?.[0]
      if (year) setF((old) => ({ ...old, vintage: old.vintage || year }))
    } catch (err) { setError(err.message) }
    setBusy(false)
  }

  async function save(e) {
    e.preventDefault()
    setBusy(true); setError('')
    const hasPrice = f.price !== ''
    try {
      await rpc('save_bottle', { ...auth, p_bottle: {
        id: bottle.id, name: f.name.trim(), producer: f.producer.trim() || null, type: f.type,
        style: f.style.trim() || null, vintage: num(f.vintage), volume_ml: num(f.volume_ml),
        quantity: Number(f.quantity), price: num(f.price), currency: hasPrice ? f.currency : null,
        comment: f.comment.trim() || null, recommended_for: picked,
      } })
      onDone()
    } catch (err) { setError(err.message); setBusy(false) }
  }

  async function remove() {
    if (!window.confirm(`Delete "${bottle.name}" for good? For a drunk bottle, use − instead.`)) return
    try { await rpc('delete_bottle', { ...auth, p_bottle: bottle.id }); onDone() } catch (err) { setError(err.message) }
  }

  return (
    <form onSubmit={save} className="stack">
      <h2>{bottle.id ? 'Edit bottle' : 'Add a bottle'}</h2>
      <label>Photo of the label (optional)<input type="file" accept="image/*" capture="environment" disabled={busy} onChange={readLabel} /></label>
      {lines.map((l, i) => (
        <div key={i} className="ocr">
          <span>{l}</span>
          <button type="button" className="quiet" onClick={() => setF((old) => ({ ...old, name: `${old.name} ${l}`.trim() }))}>Name</button>
          <button type="button" className="quiet" onClick={() => setF((old) => ({ ...old, producer: l }))}>Producer</button>
        </div>
      ))}
      <label>Name<input required value={f.name} onChange={set('name')} /></label>
      <label>Producer or brand<input value={f.producer} onChange={set('producer')} /></label>
      <div className="row">
        <label>Type<select value={f.type} onChange={set('type')}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label>Style<input value={f.style} onChange={set('style')} list="styles" />
          <datalist id="styles">{['red', 'white', 'rosé', 'sparkling', 'dessert'].map((s) => <option key={s} value={s} />)}</datalist>
        </label>
      </div>
      <div className="row">
        <label>Year<input type="number" min="1800" max="2100" value={f.vintage} onChange={set('vintage')} /></label>
        <label>Volume (ml)<input type="number" min="1" value={f.volume_ml} onChange={set('volume_ml')} /></label>
        <label>Quantity<input type="number" min="0" required value={f.quantity} onChange={set('quantity')} /></label>
      </div>
      <div className="row">
        <label>Price<input type="number" min="0" step="0.01" value={f.price} onChange={set('price')} /></label>
        <label>Currency<select value={f.currency} onChange={set('currency')}><option>EUR</option><option>USD</option></select></label>
      </div>
      <fieldset>
        <legend>Recommended for</legend>
        <div className="chips">
          {foods.map((n) => <button type="button" key={n} aria-pressed={picked.includes(n)} className={picked.includes(n) ? 'chip on' : 'chip'} onClick={() => toggle(n)}>{n}</button>)}
        </div>
        <div className="ocr">
          <input aria-label="Other food" placeholder="Other…" value={custom} onChange={(e) => setCustom(e.target.value)} />
          <button type="button" className="quiet" onClick={addCustom}>Add</button>
        </div>
      </fieldset>
      <label>Comment<textarea rows="2" value={f.comment} onChange={set('comment')} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>Save bottle</button>
      <button type="button" className="quiet" onClick={onDone}>Cancel</button>
      {bottle.id && <button type="button" className="danger" onClick={remove}>Delete</button>}
    </form>
  )
}
