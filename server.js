const http = require('http')
const fs = require('fs')
const path = require('path')
const { WebSocketServer } = require('ws')
const { MSG, parseMessage, validateJoin } = require('./src/protocol')
const { GameRoom } = require('./src/game-room')

const PUBLIC = path.join(__dirname, 'public')
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
}

function createServer({ roomOptions = {}, reconnectTimeoutMs } = {}) {
  const room = new GameRoom({ ...roomOptions, ...(reconnectTimeoutMs != null ? { reconnectTimeoutMs } : {}) })
  const sessions = new Map() // playerId -> ws

  const server = http.createServer((req, res) => {
    let urlPath = (req.url === '/' ? '/index.html' : req.url).split('?')[0]
    const filePath = path.join(PUBLIC, urlPath)
    if (!filePath.startsWith(PUBLIC)) { res.writeHead(403); res.end(); return }
    fs.readFile(filePath, (err, data) => {
      if (err) { res.writeHead(404); res.end('Not found'); return }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' })
      res.end(data)
    })
  })

  const wss = new WebSocketServer({ server })

  function send(ws, type, payload) {
    if (ws.readyState === 1) ws.send(JSON.stringify({ type, payload }))
  }

  function dispatch(messages) {
    for (const m of messages) {
      if (m.to) {
        const ws = sessions.get(m.to)
        if (ws) send(ws, m.type, m.payload)
      } else {
        for (const ws of sessions.values()) send(ws, m.type, m.payload)
      }
    }
  }

  const sweepTimer = setInterval(() => dispatch(room.sweepOffline(Date.now())), 5000)

  wss.on('connection', (socket) => {
    let playerId = null
    socket.on('message', (raw) => {
      const msg = parseMessage(raw)
      if (!msg) { send(socket, MSG.ERROR, { code: 'BAD_MSG', message: '消息格式错误' }); return }
      if (msg.type === MSG.JOIN) {
        const v = validateJoin(msg.payload)
        if (!v.ok) { send(socket, MSG.ERROR, { code: 'BAD_ARGS', message: v.error }); return }
        const res = room.join(v.value, Date.now())
        playerId = res.playerId
        sessions.set(playerId, socket)
        dispatch(res.messages)
        return
      }
      if (!playerId || !sessions.get(playerId)) { send(socket, MSG.ERROR, { code: 'NO_PLAYER', message: '请先加入' }); return }
      dispatch(room.handle(playerId, msg, Date.now()))
    })
    socket.on('close', () => {
      if (playerId && sessions.get(playerId) === socket) {
        sessions.delete(playerId)
        dispatch(room.markOffline(playerId, Date.now()))
      }
    })
    socket.on('error', () => {})
  })

  function close() {
    clearInterval(sweepTimer)
    wss.close()
    server.close()
  }

  return { server, room, close }
}

// Run directly
if (require.main === module) {
  const PORT = process.env.PORT || 3000
  const srv = createServer()
  srv.server.listen(PORT, () => console.log(`Server: http://localhost:${PORT}`))
}

module.exports = { createServer }
