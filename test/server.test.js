const { test } = require('node:test')
const assert = require('node:assert')
const { WebSocket } = require('ws')
const { createServer } = require('../server')
const { MSG } = require('../src/protocol')

function connect(url) {
  const ws = new WebSocket(url)
  return new Promise((resolve, reject) => {
    ws.once('open', () => resolve(ws))
    ws.once('error', reject)
    setTimeout(() => reject(new Error('connect timeout')), 3000)
  })
}

// Per-WebSocket message buffer so no messages are lost when multiple
// WebSocket frames arrive in one TCP segment (common on localhost).
const _buf = new WeakMap()
function _ensureBuf(ws) {
  if (!_buf.has(ws)) {
    _buf.set(ws, [])
    ws.on('message', (raw) => {
      try { _buf.get(ws).push(JSON.parse(raw.toString())) }
      catch (_) { /* ignore parse errors */ }
    })
  }
  return _buf.get(ws)
}

function recv(ws, type) {
  const buf = _ensureBuf(ws)
  const idx = buf.findIndex(m => m.type === type)
  if (idx !== -1) return Promise.resolve(buf.splice(idx, 1)[0])
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${type}`)), 3000)
    function poll() {
      const idx = buf.findIndex(m => m.type === type)
      if (idx !== -1) { clearTimeout(timer); resolve(buf.splice(idx, 1)[0]); return }
      setImmediate(poll)
    }
    poll()
  })
}

function send(ws, type, payload) {
  ws.send(JSON.stringify({ type, payload }))
}

test('two clients sync; B cannot move A piece (核心集成测试)', async () => {
  const srv = createServer({ roomOptions: { rows: 5, cols: 5 }, reconnectTimeoutMs: 1000 })
  await new Promise(r => srv.server.listen(0, r))
  const port = srv.server.address().port

  const a = await connect(`ws://localhost:${port}`)
  const b = await connect(`ws://localhost:${port}`)

  // Ensure recv buffers are set up before sending any messages
  _ensureBuf(a)
  _ensureBuf(b)

  send(a, MSG.JOIN, { name: 'Alice', color: '#ff0000' })
  send(b, MSG.JOIN, { name: 'Bob', color: '#0000ff' })
  const aJoined = await recv(a, MSG.JOINED)
  await recv(b, MSG.JOINED)
  await recv(a, MSG.PLAYER_JOINED) // A sees B
  await recv(b, MSG.PLAYER_JOINED) // B sees A

  // A adds a piece → B sees it
  send(a, MSG.ADD_PIECE, { x: 1, y: 1 })
  const added = await recv(b, MSG.PIECE_ADDED)
  assert.strictEqual(added.payload.piece.ownerId, aJoined.payload.playerId)
  const pieceId = added.payload.piece.id

  // B tries to move A's piece → error to B
  send(b, MSG.MOVE_PIECE, { pieceId, x: 3, y: 3 })
  const err = await recv(b, MSG.ERROR)
  assert.strictEqual(err.payload.code, 'FORBIDDEN')

  // A moves own piece → B sees move
  send(a, MSG.MOVE_PIECE, { pieceId, x: 3, y: 3 })
  const moved = await recv(b, MSG.PIECE_MOVED)
  assert.strictEqual(moved.payload.x, 3)
  assert.strictEqual(moved.payload.pieceId, pieceId)

  a.close(); b.close(); srv.close()
})

test('reconnect by name restores previous playerId', async () => {
  const srv = createServer({ roomOptions: { rows: 5, cols: 5 }, reconnectTimeoutMs: 600000 })
  await new Promise(r => srv.server.listen(0, r))
  const port = srv.server.address().port

  const a = await connect(`ws://localhost:${port}`)
  _ensureBuf(a)
  send(a, MSG.JOIN, { name: 'Alice', color: '#f00' })
  const a1 = await recv(a, MSG.JOINED)
  const pid1 = a1.payload.playerId
  a.close()

  // reconnect with same name
  const a2 = await connect(`ws://localhost:${port}`)
  _ensureBuf(a2)
  send(a2, MSG.JOIN, { name: 'Alice', color: '#0f0' })
  const a3 = await recv(a2, MSG.JOINED)
  assert.strictEqual(a3.payload.playerId, pid1)

  a2.close(); srv.close()
})
