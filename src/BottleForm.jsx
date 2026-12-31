import { useEffect, useRef, useState } from 'react'
import { supabase, rpc } from './supabase'
import { TYPES, FOODS } from './lib'

// shrink before upload: faster on mobile data, small in the database
async function toJpeg(file, max = 1200, quality = 0.75) {
  const img = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = img.width * scale
  canvas.height = img.height * scale
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  const data = canvas.toDataURL('image/jpeg', quality).split(',')[1]
  // very detailed photos can exceed the database limit
  return data.length > 600000 ? toJpeg(file, max * 0.75, quality) : data
}

export default function BottleForm({ bottle, cellar, auth, onDone }) {
  const [f, setF] = useState(() => ({
    name: '', producer: '', type: 'wine', style: '', vintage: '', volume_ml: '750',
    quantity: '1', price: '', best_before: '', currency: 'EUR', comment: '', recommended_for: [],
    ...Object.fromEntries(Object.entries(bottle).map(([k, v]) => [k, v ?? ''])),
    ...(bottle.id && !bottle.currency ? { currency: 'EUR' } : {}),
  }))
  const [lines, setLines] = useState([])
  const [custom, setCustom] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // undefined = unchanged, null = remove, string = new JPEG
  const [photo, setPhoto] = useState(undefined)
  const [stored, setStored] = useState(null)
  // keeps the id if the photo upload fails, so a retry does not add the bottle twice
  const savedId = useRef(bottle.id)
  const shownPhoto = photo === undefined ? stored : photo

  useEffect(() => {
    if (!bottle.has_photo) return
    rpc('get_photo', { ...auth, p_bottle: bottle.id }).then(setStored).catch((err) => setError(err.message))
  }, [bottle.id])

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

  async function pickPhoto(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    setError(''); setLines([])
    try { setPhoto(await toJpeg(file)) } catch { setError('This picture could not be opened.') }
  }

  async function readLabel() {
    setBusy(true); setError(''); setLines([])
    try {
      const { data, error } = await supabase.functions.invoke('ocr', {
        body: { id: auth.p_id, password: auth.p_password, image: shownPhoto },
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
      savedId.current = await rpc('save_bottle', { ...auth, p_bottle: {
        id: savedId.current, best_before: f.best_before || null, name: f.name.trim(), producer: f.producer.trim() || null, type: f.type,
        style: f.style.trim() || null, vintage: num(f.vintage), volume_ml: num(f.volume_ml),
        quantity: Number(f.quantity), price: num(f.price), currency: hasPrice ? f.currency : null,
        comment: f.comment.trim() || null, recommended_for: picked,
      } })
      if (photo !== undefined) await rpc('set_photo', { ...auth, p_bottle: savedId.current, p_data: photo })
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
      <fieldset>
        <legend>Photo (optional)</legend>
        {shownPhoto && <img className="photo" alt="Bottle" src={`data:image/jpeg;base64,${shownPhoto}`} />}
        <div className="row">
          <label className="filebutton">Take photo<input type="file" accept="image/*" capture="environment" disabled={busy} onChange={pickPhoto} /></label>
          <label className="filebutton">From gallery<input type="file" accept="image/*" disabled={busy} onChange={pickPhoto} /></label>
        </div>
        {shownPhoto && <div className="row">
          <button type="button" className="quiet" disabled={busy} onClick={readLabel}>Read the label</button>
          <button type="button" className="quiet" disabled={busy} onClick={() => { setPhoto(null); setLines([]) }}>Remove photo</button>
        </div>}
      </fieldset>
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
      <label>Best before<input type="date" value={f.best_before} onChange={set('best_before')} /></label>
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
