import { useEffect, useState } from 'react'
import { supabase } from './supabase'

const TYPES = ['wine', 'juice', 'whiskey', 'beer', 'spirit', 'other']
const empty = {
  name: '', producer: '', type: 'wine', style: '', vintage: '', volume_ml: '750',
  quantity: '1', price: '', currency: 'USD', comment: '',
}

export default function AddBottleForm({ cellar }) {
  const [f, setF] = useState(empty)
  const [foods, setFoods] = useState([])
  const [picked, setPicked] = useState([])
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    supabase.from('food_categories').select('name').order('name')
      .then(({ data }) => setFoods([...new Set((data || []).map((r) => r.name))]))
  }, [cellar.id])

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const toggle = (n) => setPicked(picked.includes(n) ? picked.filter((x) => x !== n) : [...picked, n])
  const num = (v) => (v === '' ? null : Number(v))

  async function save(e) {
    e.preventDefault()
    setMsg(''); setError('')
    const hasPrice = f.price !== ''
    const { error } = await supabase.from('bottles').insert({
      cellar_id: cellar.id,
      name: f.name.trim(),
      producer: f.producer.trim() || null,
      type: f.type,
      style: f.style.trim() || null,
      vintage: num(f.vintage),
      volume_ml: num(f.volume_ml),
      quantity: Number(f.quantity),
      price: hasPrice ? Number(f.price) : null,
      currency: hasPrice ? f.currency : null,
      comment: f.comment.trim() || null,
      recommended_for: picked,
    })
    if (error) { setError(error.message); return }
    setMsg(`Added ${f.name.trim()}.`)
    setF({ ...empty, type: f.type, currency: f.currency })
    setPicked([])
  }

  return (
    <form onSubmit={save} className="stack">
      <h2>Add a bottle</h2>
      <label>Name<input required value={f.name} onChange={set('name')} /></label>
      <label>Producer or brand<input value={f.producer} onChange={set('producer')} /></label>
      <div className="row">
        <label>Type
          <select value={f.type} onChange={set('type')}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        </label>
        <label>Style<input value={f.style} onChange={set('style')} placeholder="red, white…" /></label>
      </div>
      <div className="row">
        <label>Year<input type="number" min="1800" max="2100" value={f.vintage} onChange={set('vintage')} /></label>
        <label>Volume (ml)<input type="number" min="1" value={f.volume_ml} onChange={set('volume_ml')} /></label>
        <label>Quantity<input type="number" min="0" required value={f.quantity} onChange={set('quantity')} /></label>
      </div>
      <div className="row">
        <label>Price<input type="number" min="0" step="0.01" value={f.price} onChange={set('price')} /></label>
        <label>Currency
          <select value={f.currency} onChange={set('currency')}><option>USD</option><option>EUR</option></select>
        </label>
      </div>
      <fieldset>
        <legend>Recommended for</legend>
        <div className="chips">
          {foods.map((n) => (
            <button type="button" key={n} className={picked.includes(n) ? 'chip on' : 'chip'} onClick={() => toggle(n)}>{n}</button>
          ))}
        </div>
      </fieldset>
      <label>Comment<textarea rows="2" value={f.comment} onChange={set('comment')} /></label>
      {error && <p className="error">{error}</p>}
      {msg && <p className="ok">{msg}</p>}
      <button>Save bottle</button>
    </form>
  )
}
