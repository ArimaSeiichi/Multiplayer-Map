const { MSG, validateCoords, validateMovePiece, validateRemovePiece, validateRenamePiece, validateSetGrid, validateColor } = require('./protocol')
const { clamp, inBounds, clampToGrid } = require('./utils')

class GameRoom {
  constructor({ rows = 10, cols = 10, reconnectTimeoutMs = 30000 } = {}) {
    this.config = { rows, cols }
    this.reconnectTimeoutMs = reconnectTimeoutMs
    this.players = new Map()
    this.pieces = new Map()
    this._nextPlayerId = 1
    this._nextPieceId = 1
  }

  _err(playerId, message) {
    return [{ to: playerId, type: MSG.ERROR, payload: { code: 'BAD_ARGS', message } }]
  }

  _reply(to, type, payload) { return [{ to, type, payload }] }
  _broadcast(type, payload) { return [{ type, payload }] }

  _snapshot() {
    return {
      players: Array.from(this.players.values()),
      pieces: Array.from(this.pieces.values()),
      config: { ...this.config },
    }
  }

  join({ name, color, rows, cols }, now = Date.now()) {
    // First joiner can set the room config
    if (this.players.size === 0 && rows != null && cols != null) {
      this.config = { rows, cols }
    }
    // Reconnect: if an offline player with this name is within window, reuse playerId
    for (const p of this.players.values()) {
      if (p.name === name && !p.isOnline && p.offlineSince != null
          && (now - p.offlineSince) <= this.reconnectTimeoutMs) {
        p.isOnline = true
        p.offlineSince = null
        p.color = color
        const snap = this._snapshot()
        return {
          playerId: p.id,
          messages: [
            ...this._reply(p.id, MSG.JOINED, { playerId: p.id, ...snap }),
            ...this._broadcast(MSG.PLAYER_JOINED, { player: { ...p } }),
          ],
        }
      }
    }
    // New player
    const id = `p${this._nextPlayerId++}`
    const player = { id, name, color, isOnline: true, offlineSince: null }
    this.players.set(id, player)
    const snap = this._snapshot()
    return {
      playerId: id,
      messages: [
        ...this._reply(id, MSG.JOINED, { playerId: id, ...snap }),
        ...this._broadcast(MSG.PLAYER_JOINED, { player: { ...player } }),
      ],
    }
  }

  handle(playerId, message, now = Date.now()) {
    const player = this.players.get(playerId)
    if (!player || !player.isOnline) return this._reply(playerId, MSG.ERROR, { code: 'NO_PLAYER', message: '请先加入' })
    const p = message.payload || {}
    switch (message.type) {
      case MSG.ADD_PIECE: {
        const v = validateCoords(p); if (!v.ok) return this._err(playerId, v.error)
        return this._addPiece(playerId, v.value)
      }
      case MSG.MOVE_PIECE: {
        const v = validateMovePiece(p); if (!v.ok) return this._err(playerId, v.error)
        return this._movePiece(playerId, v.value)
      }
      case MSG.REMOVE_PIECE: {
        const v = validateRemovePiece(p); if (!v.ok) return this._err(playerId, v.error)
        return this._removePiece(playerId, v.value)
      }
      case MSG.RENAME_PIECE: {
        const v = validateRenamePiece(p); if (!v.ok) return this._err(playerId, v.error)
        return this._renamePiece(playerId, v.value)
      }
      case MSG.SET_GRID: {
        const v = validateSetGrid(p); if (!v.ok) return this._err(playerId, v.error)
        return this._setGrid(v.value)
      }
      case MSG.CHANGE_COLOR: {
        const v = validateColor(p); if (!v.ok) return this._err(playerId, v.error)
        return this._changeColor(playerId, v.value.color)
      }
      case MSG.HEARTBEAT: return []
      default: return this._err(playerId, '未知消息类型')
    }
  }

  // --- piece ops stubs (filled in Tasks 5-8) ---
  _addPiece(playerId, { x, y }) {
    if (!inBounds(x, y, this.config.rows, this.config.cols)) {
      return this._reply(playerId, MSG.ERROR, { code: 'OUT_OF_BOUNDS', message: '坐标越界' })
    }
    const player = this.players.get(playerId)
    const id = `c${this._nextPieceId++}`
    const name = `P${id.slice(1)}`
    const piece = { id, ownerId: playerId, x, y, color: player.color, name }
    this.pieces.set(id, piece)
    return this._broadcast(MSG.PIECE_ADDED, { piece })
  }
  _renamePiece(playerId, { pieceId, name }) {
    const piece = this.pieces.get(pieceId)
    if (!piece) return this._reply(playerId, MSG.ERROR, { code: 'NO_PIECE', message: '棋子不存在' })
    if (piece.ownerId !== playerId) return this._reply(playerId, MSG.ERROR, { code: 'FORBIDDEN', message: '无权操作他人棋子' })
    piece.name = name
    return this._broadcast(MSG.PIECE_RENAMED, { pieceId, name })
  }
  _movePiece(playerId, { pieceId, x, y }) {
    const piece = this.pieces.get(pieceId)
    if (!piece) {
      return this._reply(playerId, MSG.ERROR, { code: 'NO_PIECE', message: '棋子不存在' })
    }
    if (piece.ownerId !== playerId) {
      return this._reply(playerId, MSG.ERROR, { code: 'FORBIDDEN', message: '无权操作他人棋子' })
    }
    if (!inBounds(x, y, this.config.rows, this.config.cols)) {
      return this._reply(playerId, MSG.ERROR, { code: 'OUT_OF_BOUNDS', message: '坐标越界' })
    }
    piece.x = x
    piece.y = y
    return this._broadcast(MSG.PIECE_MOVED, { pieceId, x, y, ownerId: piece.ownerId })
  }
  _removePiece(playerId, { pieceId }) {
    const piece = this.pieces.get(pieceId)
    if (!piece) {
      return this._reply(playerId, MSG.ERROR, { code: 'NO_PIECE', message: '棋子不存在' })
    }
    if (piece.ownerId !== playerId) {
      return this._reply(playerId, MSG.ERROR, { code: 'FORBIDDEN', message: '无权操作他人棋子' })
    }
    this.pieces.delete(pieceId)
    return this._broadcast(MSG.PIECE_REMOVED, { pieceId })
  }
  _setGrid({ rows, cols }) {
    this.config = { rows, cols }
    const messages = [...this._broadcast(MSG.GRID_CHANGED, { rows, cols })]
    for (const piece of this.pieces.values()) {
      const clamped = clampToGrid(piece.x, piece.y, rows, cols)
      if (clamped.x !== piece.x || clamped.y !== piece.y) {
        piece.x = clamped.x
        piece.y = clamped.y
        messages.push({ type: MSG.PIECE_MOVED, payload: { pieceId: piece.id, x: piece.x, y: piece.y, ownerId: piece.ownerId } })
      }
    }
    return messages
  }
  _changeColor(playerId, color) {
    const player = this.players.get(playerId)
    player.color = color
    const pieceIds = []
    for (const piece of this.pieces.values()) {
      if (piece.ownerId === playerId) {
        piece.color = color
        pieceIds.push(piece.id)
      }
    }
    return this._broadcast(MSG.COLOR_CHANGED, { playerId, color, pieceIds })
  }

  // --- disconnect (filled in Task 10) ---
  markOffline(playerId, now = Date.now()) {
    const player = this.players.get(playerId)
    if (!player || !player.isOnline) return []
    player.isOnline = false
    player.offlineSince = now
    return this._broadcast(MSG.PLAYER_LEFT, { playerId })
  }

  sweepOffline(now = Date.now()) {
    const messages = []
    for (const [pid, player] of this.players) {
      if (player.isOnline) continue
      if (player.offlineSince != null && (now - player.offlineSince) > this.reconnectTimeoutMs) {
        for (const [pieceId, piece] of this.pieces) {
          if (piece.ownerId === pid) {
            this.pieces.delete(pieceId)
            messages.push({ type: MSG.PIECE_REMOVED, payload: { pieceId } })
          }
        }
        this.players.delete(pid)
      }
    }
    return messages
  }
}

module.exports = { GameRoom }
