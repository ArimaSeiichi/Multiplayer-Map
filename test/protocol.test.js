// test/protocol.test.js
const test = require('node:test')
const assert = require('node:assert')
const {
  MSG, parseMessage,
  validateJoin, validateSetGrid, validateColor,
  validateCoords, validateMovePiece, validateRemovePiece
} = require('../src/protocol')

test('MSG constants are string values', () => {
  const clientMsgs = [MSG.JOIN, MSG.ADD_PIECE, MSG.MOVE_PIECE, MSG.REMOVE_PIECE,
    MSG.SET_GRID, MSG.CHANGE_COLOR, MSG.HEARTBEAT]
  const serverMsgs = [MSG.JOINED, MSG.PLAYER_JOINED, MSG.PLAYER_LEFT,
    MSG.PIECE_ADDED, MSG.PIECE_MOVED, MSG.PIECE_REMOVED,
    MSG.GRID_CHANGED, MSG.COLOR_CHANGED, MSG.ERROR]
  for (const m of [...clientMsgs, ...serverMsgs]) assert.strictEqual(typeof m, 'string')
})

test('parseMessage parses valid JSON', () => {
  const buf = Buffer.from(JSON.stringify({ type: 'join', payload: { name: 'X' } }))
  const res = parseMessage(buf)
  assert.deepStrictEqual(res, { type: 'join', payload: { name: 'X' } })
})

test('parseMessage returns null for invalid JSON', () => {
  assert.strictEqual(parseMessage(Buffer.from('bad')), null)
  assert.strictEqual(parseMessage(Buffer.from('{"noType":1}')), null)
})

test('validateJoin falls back to defaults for empty name/color (规范§六 后端兜底)', () => {
  assert.strictEqual(validateJoin({ name: '', color: '' }).ok, true)
  assert.strictEqual(validateJoin({ name: '', color: '' }).value.name, '玩家')
  assert.strictEqual(validateJoin({ name: '', color: '' }).value.color, '#6366f1')
  assert.strictEqual(validateJoin({ name: 'A', color: '#f00' }).ok, true)
  assert.strictEqual(validateJoin({ name: '  Test  ', color: '#f00' }).value.name, 'Test')
  assert.strictEqual(validateJoin({ name: 'A', color: '#f00' }).value.color, '#f00')
})

test('validateJoin accepts optional rows/cols within range', () => {
  const r1 = validateJoin({ name: 'A', color: '#f00', rows: 15, cols: 20 })
  assert.strictEqual(r1.ok, true)
  assert.strictEqual(r1.value.name, 'A')
  assert.strictEqual(r1.value.rows, 15)
  assert.strictEqual(r1.value.cols, 20)
})

test('validateJoin rejects rows/cols out of range', () => {
  assert.strictEqual(validateJoin({ name: 'A', color: '#f00', rows: 2, cols: 5 }).ok, false)
  assert.strictEqual(validateJoin({ name: 'A', color: '#f00', rows: 1001, cols: 5 }).ok, false)
  assert.strictEqual(validateJoin({ name: 'A', color: '#f00', rows: 5, cols: 1001 }).ok, false)
  assert.strictEqual(validateJoin({ name: 'A', color: '#f00', rows: 'a', cols: 5 }).ok, false)
  assert.strictEqual(validateJoin({ name: 'A', color: '#f00', rows: 1000, cols: 1000 }).ok, true)
})

test('validateJoin leaves rows/cols undefined when absent', () => {
  const r = validateJoin({ name: 'A', color: '#f00' })
  assert.strictEqual(r.ok, true)
  assert.strictEqual(r.value.rows, undefined)
  assert.strictEqual(r.value.cols, undefined)
})
test('validateSetGrid rejects out of range', () => {
  assert.strictEqual(validateSetGrid({ rows: 2, cols: 5 }).ok, false)
  assert.strictEqual(validateSetGrid({ rows: 1001, cols: 5 }).ok, false)
  assert.strictEqual(validateSetGrid({ rows: 5, cols: 1001 }).ok, false)
  assert.strictEqual(validateSetGrid({ rows: 'a', cols: 5 }).ok, false)
  assert.strictEqual(validateSetGrid({ rows: 10, cols: 20 }).ok, true)
  assert.strictEqual(validateSetGrid({ rows: 1000, cols: 1000 }).ok, true)
  assert.deepStrictEqual(validateSetGrid({ rows: 10, cols: 20 }).value, { rows: 10, cols: 20 })
})

test('validateColor rejects empty or overlong', () => {
  assert.strictEqual(validateColor({ color: '' }).ok, false)
  assert.strictEqual(validateColor({ color: 'x'.repeat(21) }).ok, false)
  assert.strictEqual(validateColor({ color: '#aabbcc' }).ok, true)
})

test('validateCoords rejects non-numeric or negative', () => {
  assert.strictEqual(validateCoords({ x: -1, y: 0 }).ok, false)
  assert.strictEqual(validateCoords({ x: 'a', y: 0 }).ok, false)
  assert.strictEqual(validateCoords({ x: 5, y: 10 }).ok, true)
  assert.deepStrictEqual(validateCoords({ x: 5, y: 10 }).value, { x: 5, y: 10 })
})

test('validateMovePiece rejects missing pieceId or bad coords', () => {
  assert.strictEqual(validateMovePiece({ pieceId: '', x: 1, y: 1 }).ok, false)
  assert.strictEqual(validateMovePiece({ pieceId: 'c1', x: -1, y: 1 }).ok, false)
  assert.strictEqual(validateMovePiece({ pieceId: 'c1', x: 2, y: 3 }).ok, true)
  assert.deepStrictEqual(
    validateMovePiece({ pieceId: 'c1', x: 2, y: 3 }).value,
    { pieceId: 'c1', x: 2, y: 3 }
  )
})

test('validateRemovePiece rejects missing pieceId', () => {
  assert.strictEqual(validateRemovePiece({ pieceId: '' }).ok, false)
  assert.strictEqual(validateRemovePiece({ pieceId: 'c1' }).ok, true)
  assert.deepStrictEqual(validateRemovePiece({ pieceId: 'c1' }).value, { pieceId: 'c1' })
})
