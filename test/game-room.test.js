const test = require('node:test')
const assert = require('node:assert')
const { GameRoom } = require('../src/game-room')
const { MSG } = require('../src/protocol')

test('join creates new player and returns joined reply + playerJoined broadcast', () => {
  const room = new GameRoom({ rows: 8, cols: 12 })
  const res = room.join({ name: 'Alice', color: '#ff0000' })
  assert.ok(res.playerId)
  assert.strictEqual(typeof res.playerId, 'string')
  const msgs = res.messages
  // 'joined' reply to the new player
  const joined = msgs.find(m => m.type === MSG.JOINED && m.to === res.playerId)
  assert.ok(joined, 'missing joined reply')
  assert.strictEqual(joined.payload.playerId, res.playerId)
  assert.strictEqual(joined.payload.config.rows, 8)
  assert.strictEqual(joined.payload.config.cols, 12)
  assert.strictEqual(joined.payload.players.length, 1)
  assert.strictEqual(joined.payload.players[0].name, 'Alice')
  assert.strictEqual(joined.payload.pieces.length, 0)
  // 'playerJoined' broadcast to all (no 'to')
  const pj = msgs.find(m => m.type === MSG.PLAYER_JOINED && !m.to)
  assert.ok(pj, 'missing playerJoined broadcast')
  assert.strictEqual(pj.payload.player.name, 'Alice')
})

test('join with existing offline player name reconnects within window', () => {
  const room = new GameRoom({ rows: 5, cols: 5, reconnectTimeoutMs: 1000 })
  const first = room.join({ name: 'Bob', color: '#f00' }, 1000)
  const pid = first.playerId
  room.markOffline(pid, 2000)
  const second = room.join({ name: 'Bob', color: '#0f0' }, 2500)
  assert.strictEqual(second.playerId, pid, 'should reuse same playerId on reconnect')
  // Verify player is back online
  const joined = second.messages.find(m => m.type === MSG.JOINED)
  assert.ok(joined)
})

test('join with same name as still-online player creates separate player', () => {
  const room = new GameRoom({ rows: 5, cols: 5 })
  const first = room.join({ name: 'Bob', color: '#f00' })
  const second = room.join({ name: 'Bob', color: '#0f0' })
  assert.notStrictEqual(second.playerId, first.playerId)
})

test('addPiece creates piece owned by player and broadcasts pieceAdded', () => {
  const room = new GameRoom({ rows: 5, cols: 5 })
  const { playerId: a } = room.join({ name: 'A', color: '#ff0000' })
  const msgs = room.handle(a, { type: MSG.ADD_PIECE, payload: { x: 2, y: 3 } })
  assert.strictEqual(msgs.length, 1)
  assert.strictEqual(msgs[0].type, MSG.PIECE_ADDED)
  assert.ok(!msgs[0].to, 'should be broadcast')
  const piece = msgs[0].payload.piece
  assert.strictEqual(piece.ownerId, a)
  assert.strictEqual(piece.x, 2)
  assert.strictEqual(piece.y, 3)
  assert.strictEqual(piece.color, '#ff0000')
  assert.ok(piece.id)
})

test('addPiece out of bounds returns error', () => {
  const room = new GameRoom({ rows: 5, cols: 5 })
  const { playerId: a } = room.join({ name: 'A', color: '#f00' })
  const msgs = room.handle(a, { type: MSG.ADD_PIECE, payload: { x: 9, y: 9 } })
  assert.strictEqual(msgs.length, 1)
  assert.strictEqual(msgs[0].type, MSG.ERROR)
  assert.strictEqual(msgs[0].to, a)
  assert.strictEqual(room._snapshot().pieces.length, 0)
})
