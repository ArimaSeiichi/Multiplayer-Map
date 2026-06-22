const test = require('node:test')
const assert = require('node:assert')

test('clamp constrains value to range', () => {
  const { clamp } = require('../src/utils')
  assert.strictEqual(clamp(5, 0, 10), 5)
  assert.strictEqual(clamp(-1, 0, 10), 0)
  assert.strictEqual(clamp(11, 0, 10), 10)
  assert.strictEqual(clamp(0, 0, 10), 0)
  assert.strictEqual(clamp(10, 0, 10), 10)
})

test('inBounds checks column x in [0, cols) and row y in [0, rows)', () => {
  const { inBounds } = require('../src/utils')
  assert.strictEqual(inBounds(0, 0, 5, 5), true)
  assert.strictEqual(inBounds(4, 4, 5, 5), true)
  assert.strictEqual(inBounds(0, 5, 5, 5), false, 'y==rows out')
  assert.strictEqual(inBounds(5, 0, 5, 5), false, 'x==cols out')
  assert.strictEqual(inBounds(-1, 0, 5, 5), false)
  assert.strictEqual(inBounds(0, -1, 5, 5), false)
})

test('clampToGrid clamps coordinates to col in [0, cols-1] row in [0, rows-1]', () => {
  const { clampToGrid } = require('../src/utils')
  assert.deepStrictEqual(clampToGrid(2, 3, 5, 5), { x: 2, y: 3 })
  assert.deepStrictEqual(clampToGrid(100, 100, 5, 5), { x: 4, y: 4 })
  assert.deepStrictEqual(clampToGrid(-1, -1, 5, 5), { x: 0, y: 0 })
  assert.deepStrictEqual(clampToGrid(5, 5, 5, 5), { x: 4, y: 4 })
})
