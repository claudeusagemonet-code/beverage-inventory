export const TYPES = ['wine', 'juice', 'whiskey', 'beer', 'spirit', 'other']
export const FOODS = ['Red meat', 'Poultry', 'Pork', 'Fish', 'Seafood', 'Pasta', 'Pizza', 'Cheese',
  'Charcuterie', 'Vegetarian', 'Salad', 'Spicy food', 'Dessert', 'Chocolate', 'Aperitif', 'Sipping alone']
export const URGENCY = {
  past_peak: 'Past peak', open_now: 'Open now', open_soon: 'Open soon',
  keep: 'Keep', stable: 'No rush', unknown: 'Unknown',
}

// [type, style, peak from, peak to] in years; starting values to adjust to taste
const AGING = [
  ['wine', 'red', 3, 10], ['wine', 'white', 1, 4], ['wine', 'rosé', 0, 2], ['wine', 'sparkling', 1, 5],
  ['wine', 'dessert', 5, 25], ['wine', null, 2, 8], ['juice', null, 0, 1], ['beer', null, 0, 1],
  ['whiskey', null, null, null], ['spirit', null, null, null],
]

// Warmer storage ages drinks faster: factor 1.0 at 13 °C, limited to 0.7–1.6
export const agingFactor = (temp) => Math.min(1.6, Math.max(0.7, 1 + 0.03 * (temp - 13)))

export function urgency(b, temp, year = new Date().getFullYear(), today = new Date()) {
  // a printed or chosen date wins over the age estimate
  if (b.best_before) {
    const days = (Date.parse(b.best_before) - Date.parse(today.toLocaleDateString('en-CA'))) / 864e5
    return days < 0 ? 'past_peak' : days <= 30 ? 'open_now' : days <= 180 ? 'open_soon' : 'keep'
  }
  const style = (b.style || '').trim().toLowerCase()
  const row = AGING.find((r) => r[0] === b.type && r[1] === style) || AGING.find((r) => r[0] === b.type && !r[1])
  if (!row) return 'unknown'
  const [, , from, to] = row
  if (from === null) return 'stable'
  if (!b.vintage) return 'unknown'
  const age = (year - b.vintage) * agingFactor(temp)
  if (age < from - 2) return 'keep'
  if (age < from) return 'open_soon'
  return age <= to ? 'open_now' : 'past_peak'
}

// price of a bottle in the wanted currency; rate is USD per EUR
export function priceIn(b, currency, rate) {
  if (b.price === null || b.price === undefined) return null
  if (b.currency === currency) return b.price
  return Math.round((currency === 'USD' ? b.price * rate : b.price / rate) * 100) / 100
}

const plain = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

export function filterBottles(bottles, q, cellar) {
  return bottles.filter((b) => {
    if (!q.finished && b.quantity === 0) return false
    if (q.type && b.type !== q.type) return false
    if (q.year && b.vintage !== Number(q.year)) return false
    if (q.food && !b.recommended_for.includes(q.food)) return false
    if (q.urgency && urgency(b, cellar.storage_temp_c) !== q.urgency) return false
    if (q.min || q.max) {
      const p = priceIn(b, q.currency, cellar.usd_per_eur)
      if (p === null || (q.min && p < Number(q.min)) || (q.max && p > Number(q.max))) return false
    }
    const haystack = plain([b.name, b.producer, b.style, b.comment].filter(Boolean).join(' '))
    return plain(q.text || '').split(/\s+/).every((word) => haystack.includes(word))
  })
}
