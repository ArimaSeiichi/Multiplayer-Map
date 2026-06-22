const test = require('node:test')
const assert = require('node:assert')
const { GameRoom } = require('../src/game-room')
const { MSG } = require('../src/protocol')

test('first player sets room grid size; later players cannot change it', () => {
  const room = new GameRoom({ rows: 10, cols: 10 })
  // First join with custom rows/cols
  const first = room.join({ name: 'A', color: '#f00', rows: 15, cols: 20 }, 1000)
  assert.strictEqual(first.messages.find(m => m.type === MSG.JOINED).payload.config.rows, 15)
  assert.strictEqual(first.messages.find(m => m.type === MSG.JOINED).payload.config.cols, 20)
  assert.strictEqual(room._snapshot().config.rows, 15)
  assert.strictEqual(room._snapshot().config.cols, 20)
  // Second join with different rows/cols — should be ignored, room keeps 15x20
  const second = room.join({ name: 'B', color: '#00f', rows: 5, cols: 5 }, 2000)
  assert.strictEqual(second.messages.find(m => m.type === MSG.JOINED).payload.config.rows, 15)
  assert.strictEqual(second.messages.find(m => m.type === MSG.JOINED).payload.config.cols, 20)
  assert.strictEqual(room._snapshot().config.rows, 15)
  assert.strictEqual(room._snapshot().config.cols, 20)
})

test('first player without rows/cols uses default config', () => {
  const room = new GameRoom({ rows: 10, cols: 10 })
  const res = room.join({ name: 'A', color: '#f00' }, 1000)
  assert.strictEqual(res.messages.find(m => m.type === MSG.JOINED).payload.config.rows, 10)
  assert.strictEqual(res.messages.find(m => m.type === MSG.JOINED).payload.config.cols, 10)
})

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

test('movePiece: owner can move own piece', () => {
  const room = new GameRoom({ rows: 5, cols: 5 })
  const { playerId: a } = room.join({ name: 'A', color: '#f00' })
  room.handle(a, { type: MSG.ADD_PIECE, payload: { x: 0, y: 0 } })
  const pieceId = room._snapshot().pieces[0].id
  const msgs = room.handle(a, { type: MSG.MOVE_PIECE, payload: { pieceId, x: 4, y: 4 } })
  assert.strictEqual(msgs.length, 1)
  assert.strictEqual(msgs[0].type, MSG.PIECE_MOVED)
  assert.ok(!msgs[0].to)
  assert.strictEqual(msgs[0].payload.pieceId, pieceId)
  assert.strictEqual(msgs[0].payload.x, 4)
  assert.strictEqual(msgs[0].payload.y, 4)
  assert.strictEqual(msgs[0].payload.ownerId, a)
  assert.strictEqual(room._snapshot().pieces[0].x, 4)
  assert.strictEqual(room._snapshot().pieces[0].y, 4)
})

test('movePiece: non-owner gets FORBIDDEN error, piece unchanged (权限核心)', () => {
  const room = new GameRoom({ rows: 5, cols: 5 })
  const { playerId: a } = room.join({ name: 'A', color: '#f00' })
  const { playerId: b } = room.join({ name: 'B', color: '#00f' })
  room.handle(a, { type: MSG.ADD_PIECE, payload: { x: 0, y: 0 } })
  const pieceId = room._snapshot().pieces[0].id
  // B tries to move A's piece
  const msgs = room.handle(b, { type: MSG.MOVE_PIECE, payload: { pieceId, x: 4, y: 4 } })
  assert.strictEqual(msgs.length, 1)
  assert.strictEqual(msgs[0].type, MSG.ERROR)
  assert.strictEqual(msgs[0].to, b)
  assert.strictEqual(msgs[0].payload.code, 'FORBIDDEN')
  // piece unchanged
  assert.strictEqual(room._snapshot().pieces[0].x, 0)
  assert.strictEqual(room._snapshot().pieces[0].y, 0)
})

test('movePiece: non-existent piece returns error', () => {
  const room = new GameRoom({ rows: 5, cols: 5 })
  const { playerId: a } = room.join({ name: 'A', color: '#f00' })
  const msgs = room.handle(a, { type: MSG.MOVE_PIECE, payload: { pieceId: 'nonexistent', x: 0, y: 0 } })
  assert.strictEqual(msgs[0].type, MSG.ERROR)
})

test('movePiece: out of bounds returns error and does not move', () => {
  const room = new GameRoom({ rows: 5, cols: 5 })
  const { playerId: a } = room.join({ name: 'A', color: '#f00' })
  room.handle(a, { type: MSG.ADD_PIECE, payload: { x: 0, y: 0 } })
  const pieceId = room._snapshot().pieces[0].id
  const msgs = room.handle(a, { type: MSG.MOVE_PIECE, payload: { pieceId, x: 99, y: 0 } })
  assert.strictEqual(msgs[0].type, MSG.ERROR)
  assert.strictEqual(msgs[0].payload.code, 'OUT_OF_BOUNDS')
  assert.strictEqual(room._snapshot().pieces[0].x, 0)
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

test('removePiece: owner can remove own piece', () => {
  const room = new GameRoom({ rows: 5, cols: 5 })
  const { playerId: a } = room.join({ name: 'A', color: '#f00' })
  room.handle(a, { type: MSG.ADD_PIECE, payload: { x: 0, y: 0 } })
  const pieceId = room._snapshot().pieces[0].id
  const msgs = room.handle(a, { type: MSG.REMOVE_PIECE, payload: { pieceId } })
  assert.strictEqual(msgs.length, 1)
  assert.strictEqual(msgs[0].type, MSG.PIECE_REMOVED)
  assert.strictEqual(msgs[0].payload.pieceId, pieceId)
  assert.strictEqual(room._snapshot().pieces.length, 0)
})

test('removePiece: non-owner gets FORBIDDEN error (权限核心)', () => {
  const room = new GameRoom({ rows: 5, cols: 5 })
  const { playerId: a } = room.join({ name: 'A', color: '#f00' })
  const { playerId: b } = room.join({ name: 'B', color: '#00f' })
  room.handle(a, { type: MSG.ADD_PIECE, payload: { x: 0, y: 0 } })
  const pieceId = room._snapshot().pieces[0].id
  const msgs = room.handle(b, { type: MSG.REMOVE_PIECE, payload: { pieceId } })
  assert.strictEqual(msgs[0].type, MSG.ERROR)
  assert.strictEqual(msgs[0].payload.code, 'FORBIDDEN')
  assert.strictEqual(room._snapshot().pieces.length, 1, 'piece should still exist')
})

test('removePiece: non-existent piece returns error', () => {
  const room = new GameRoom({ rows: 5, cols: 5 })
  const { playerId: a } = room.join({ name: 'A', color: '#f00' })
  const msgs = room.handle(a, { type: MSG.REMOVE_PIECE, payload: { pieceId: 'nope' } })
  assert.strictEqual(msgs[0].type, MSG.ERROR)
  assert.strictEqual(msgs[0].payload.code, 'NO_PIECE')
})

test('setGrid changes map config and broadcasts gridChanged', () => {
  const room = new GameRoom({ rows: 8, cols: 8 })
  const { playerId: a } = room.join({ name: 'A', color: '#f00' })
  const msgs = room.handle(a, { type: MSG.SET_GRID, payload: { rows: 5, cols: 10 } })
  const gridMsg = msgs.find(m => m.type === MSG.GRID_CHANGED)
  assert.ok(gridMsg)
  assert.deepStrictEqual(gridMsg.payload, { rows: 5, cols: 10 })
  assert.strictEqual(room._snapshot().config.rows, 5)
  assert.strictEqual(room._snapshot().config.cols, 10)
})

test('setGrid clamps pieces that are now out of range', () => {
  const room = new GameRoom({ rows: 10, cols: 10 })
  const { playerId: a } = room.join({ name: 'A', color: '#f00' })
  room.handle(a, { type: MSG.ADD_PIECE, payload: { x: 8, y: 9 } })
  const pieceId = room._snapshot().pieces[0].id
  const msgs = room.handle(a, { type: MSG.SET_GRID, payload: { rows: 5, cols: 5 } })
  // should broadcast gridChanged + pieceMoved for clamped piece
  const movedMsg = msgs.find(m => m.type === MSG.PIECE_MOVED && m.payload.pieceId === pieceId)
  assert.ok(movedMsg, 'expected pieceMoved for clamped piece')
  // clamped to cols-1=4, rows-1=4
  assert.strictEqual(movedMsg.payload.x, 4)
  assert.strictEqual(movedMsg.payload.y, 4)
})

test('setGrid: pieces in bounds are not moved', () => {
  const room = new GameRoom({ rows: 5, cols: 5 })
  const { playerId: a } = room.join({ name: 'A', color: '#f00' })
  room.handle(a, { type: MSG.ADD_PIECE, payload: { x: 2, y: 3 } })
  const msgs = room.handle(a, { type: MSG.SET_GRID, payload: { rows: 6, cols: 6 } })
  const movedMsgs = msgs.filter(m => m.type === MSG.PIECE_MOVED)
  assert.strictEqual(movedMsgs.length, 0, 'piece in bounds should not generate move')
})

test('changeColor updates player color and all their piece colors', () => {
  const room = new GameRoom({ rows: 5, cols: 5 })
  const { playerId: a } = room.join({ name: 'A', color: '#ff0000' })
  room.handle(a, { type: MSG.ADD_PIECE, payload: { x: 0, y: 0 } })
  room.handle(a, { type: MSG.ADD_PIECE, payload: { x: 1, y: 1 } })
  const msgs = room.handle(a, { type: MSG.CHANGE_COLOR, payload: { color: '#00ff00' } })
  assert.strictEqual(msgs.length, 1)
  assert.strictEqual(msgs[0].type, MSG.COLOR_CHANGED)
  assert.strictEqual(msgs[0].payload.color, '#00ff00')
  assert.strictEqual(msgs[0].payload.playerId, a)
  assert.strictEqual(msgs[0].payload.pieceIds.length, 2, 'both pieces listed')
  // pieces updated
  for (const p of room._snapshot().pieces) assert.strictEqual(p.color, '#00ff00')
  assert.strictEqual(room._snapshot().players[0].color, '#00ff00')
})

test('changeColor only affects own pieces', () => {
  const room = new GameRoom({ rows: 5, cols: 5 })
  const { playerId: a } = room.join({ name: 'A', color: '#f00' })
  const { playerId: b } = room.join({ name: 'B', color: '#00f' })
  room.handle(a, { type: MSG.ADD_PIECE, payload: { x: 0, y: 0 } })
  room.handle(b, { type: MSG.ADD_PIECE, payload: { x: 1, y: 1 } })
  room.handle(a, { type: MSG.CHANGE_COLOR, payload: { color: '#0f0' } })
  // B's piece color unchanged
  assert.ok(room._snapshot().pieces.find(p => p.ownerId === b && p.color === '#00f'))
})

test('markOffline sets player offline and broadcasts playerLeft', () => {
  const room = new GameRoom({ rows: 5, cols: 5 })
  const { playerId: a } = room.join({ name: 'A', color: '#f00' }, 1000)
  const msgs = room.markOffline(a, 2000)
  assert.strictEqual(msgs.length, 1)
  assert.strictEqual(msgs[0].type, MSG.PLAYER_LEFT)
  assert.strictEqual(msgs[0].payload.playerId, a)
  assert.strictEqual(room._snapshot().players[0].isOnline, false)
})

test('sweepOffline removes pieces of players offline beyond timeout', () => {
  const room = new GameRoom({ rows: 5, cols: 5, reconnectTimeoutMs: 1000 })
  const { playerId: a } = room.join({ name: 'A', color: '#f00' }, 1000)
  room.handle(a, { type: MSG.ADD_PIECE, payload: { x: 1, y: 1 } }, 1000)
  room.markOffline(a, 2000)
  // within window: pieces stay
  let msgs = room.sweepOffline(2500)
  assert.strictEqual(msgs.length, 0, 'no sweep within window')
  assert.strictEqual(room._snapshot().pieces.length, 1)
  // after window: pieces removed
  msgs = room.sweepOffline(3500)
  assert.strictEqual(msgs.length, 1, 'one pieceRemoved broadcast')
  assert.strictEqual(msgs[0].type, MSG.PIECE_REMOVED)
  assert.strictEqual(room._snapshot().pieces.length, 0)
  assert.strictEqual(room._snapshot().players.length, 0)
})

test('sweepOffline keeps player if still online', () => {
  const room = new GameRoom({ rows: 5, cols: 5, reconnectTimeoutMs: 1000 })
  room.join({ name: 'A', color: '#f00' }, 1000)
  const msgs = room.sweepOffline(99999)
  assert.strictEqual(msgs.length, 0)
  assert.strictEqual(room._snapshot().players.length, 1)
})
