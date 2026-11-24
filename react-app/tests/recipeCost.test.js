import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateRecipeCost } from '../src/utils/recipeCost.js'

test('calculates total recipe cost from ingredient quantities', () => {
  const ingredients = new Map([
    ['flour', { costo_unitario: '2.50' }],
    ['cheese', { costo_unitario: 8 }],
  ])
  assert.equal(calculateRecipeCost([
    { insumo_id: 'flour', cantidad: '0.2' },
    { insumo_id: 'cheese', cantidad: 0.1 },
  ], ingredients), 1.3)
})

test('returns no estimate if an ingredient has no unit cost', () => {
  const ingredients = new Map([['tomato', { costo_unitario: null }]])
  assert.equal(calculateRecipeCost([{ insumo_id: 'tomato', cantidad: 1 }], ingredients), null)
})

test('rejects empty or invalid recipe lines', () => {
  const ingredients = new Map([['flour', { costo_unitario: 2 }]])
  assert.equal(calculateRecipeCost([], ingredients), null)
  assert.equal(calculateRecipeCost([{ insumo_id: 'flour', cantidad: 0 }], ingredients), null)
  assert.equal(calculateRecipeCost([{ insumo_id: 'missing', cantidad: 1 }], ingredients), null)
})
