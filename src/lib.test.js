import { test } from 'node:test'
import assert from 'node:assert/strict'
import { urgency, priceIn, filterBottles } from './lib.js'

const b = { name: 'Château Test', type: 'wine', style: 'Red', vintage: 2020, price: 10, currency: 'EUR',
  quantity: 1, recommended_for: ['Cheese'] }

test('urgency follows age, style and storage', () => {
  assert.equal(urgency(b, 13, 2020), 'keep')
  assert.equal(urgency(b, 13, 2022), 'open_soon')
  assert.equal(urgency(b, 13, 2026), 'open_now')
  assert.equal(urgency(b, 13, 2031), 'past_peak')
  assert.equal(urgency(b, 25, 2028), 'past_peak')
  assert.equal(urgency({ type: 'whiskey' }, 13), 'stable')
  assert.equal(urgency({ type: 'wine' }, 13), 'unknown')
})

test('price conversion', () => {
  assert.equal(priceIn(b, 'USD', 1.12), 11.2)
  assert.equal(priceIn(b, 'EUR', 1.12), 10)
  assert.equal(priceIn({ price: null }, 'EUR', 1.12), null)
})

test('search ignores accents, hides finished bottles, filters price', () => {
  const cellar = { storage_temp_c: 13, usd_per_eur: 1.12 }
  const find = (q, list = [b]) => filterBottles(list, { currency: 'USD', ...q }, cellar).length
  assert.equal(find({ text: 'chateau' }), 1)
  assert.equal(find({ min: '11', max: '12' }), 1)
  assert.equal(find({ max: '11' }), 0)
  assert.equal(find({ food: 'Fish' }), 0)
  assert.equal(find({}, [{ ...b, quantity: 0 }]), 0)
  assert.equal(find({ finished: true }, [{ ...b, quantity: 0 }]), 1)
})

test('best before date wins over the age estimate', () => {
  const on = (best_before) => urgency({ ...b, best_before }, 13, 2027, new Date(2027, 0, 10))
  assert.equal(on('2027-01-09'), 'past_peak')
  assert.equal(on('2027-01-10'), 'open_now')
  assert.equal(on('2027-05-01'), 'open_soon')
  assert.equal(on('2028-01-01'), 'keep')
})
