const MSG = {
  JOIN: 'join',
  ADD_PIECE: 'addPiece',
  MOVE_PIECE: 'movePiece',
  REMOVE_PIECE: 'removePiece',
  RENAME_PIECE: 'renamePiece',
  SET_GRID: 'setGrid',
  CHANGE_COLOR: 'changeColor',
  HEARTBEAT: 'heartbeat',
  JOINED: 'joined',
  PLAYER_JOINED: 'playerJoined',
  PLAYER_LEFT: 'playerLeft',
  PIECE_ADDED: 'pieceAdded',
  PIECE_MOVED: 'pieceMoved',
  PIECE_REMOVED: 'pieceRemoved',
  PIECE_RENAMED: 'pieceRenamed',
  GRID_CHANGED: 'gridChanged',
  COLOR_CHANGED: 'colorChanged',
  ERROR: 'error',
}

function parseMessage(raw) {
  let data
  try { data = JSON.parse(raw.toString()) } catch { return null }
  if (!data || typeof data.type !== 'string') return null
  return { type: data.type, payload: data.payload || {} }
}

function fail(message) { return { ok: false, error: message } }
function ok(value) { return { ok: true, value } }

function validateJoin(payload) {
  payload = (payload && typeof payload === 'object') ? payload : {}
  const DEFAULT_NAME = '玩家'
  const DEFAULT_COLOR = '#6366f1'
  let name = typeof payload.name === 'string' ? payload.name.trim() : ''
  if (!name) name = DEFAULT_NAME
  if (name.length > 20) name = name.slice(0, 20)
  let color = typeof payload.color === 'string' ? payload.color.trim() : ''
  if (!color) color = DEFAULT_COLOR
  if (color.length > 20) return fail('颜色无效')
  const result = { name, color }
  // Optional rows/cols — if present, validate with same 3-1000 rule
  if (payload.rows != null || payload.cols != null) {
    const rows = Number(payload.rows)
    const cols = Number(payload.cols)
    if (!Number.isInteger(rows) || !Number.isInteger(cols)) return fail('行列需为整数')
    if (rows < 3 || rows > 1000 || cols < 3 || cols > 1000) return fail('行列范围3-1000')
    result.rows = rows
    result.cols = cols
  }
  return ok(result)
}

function validateSetGrid(payload) {
  const rows = Number(payload && payload.rows), cols = Number(payload && payload.cols)
  if (!Number.isInteger(rows) || !Number.isInteger(cols)) return fail('行列需为整数')
  if (rows < 3 || rows > 1000 || cols < 3 || cols > 1000) return fail('行列范围3-1000')
  return ok({ rows, cols })
}

function validateColor(payload) {
  const color = typeof (payload && payload.color) === 'string' ? payload.color : ''
  if (!color || color.length > 20) return fail('颜色无效')
  return ok({ color })
}

function validateCoords(payload) {
  const x = Number(payload && payload.x), y = Number(payload && payload.y)
  if (!Number.isInteger(x) || !Number.isInteger(y)) return fail('坐标需为整数')
  if (x < 0 || y < 0) return fail('坐标需为非负')
  return ok({ x, y })
}

function validateMovePiece(payload) {
  const pieceId = typeof (payload && payload.pieceId) === 'string' ? payload.pieceId : ''
  if (!pieceId) return fail('棋子ID无效')
  const c = validateCoords(payload)
  if (!c.ok) return c
  return ok({ pieceId, x: c.value.x, y: c.value.y })
}

function validateRemovePiece(payload) {
  const pieceId = typeof (payload && payload.pieceId) === 'string' ? payload.pieceId : ''
  if (!pieceId) return fail('棋子ID无效')
  return ok({ pieceId })
}

function validateRenamePiece(payload) {
  const pieceId = typeof (payload && payload.pieceId) === 'string' ? payload.pieceId : ''
  if (!pieceId) return fail('棋子ID无效')
  const name = typeof (payload && payload.name) === 'string' ? payload.name.trim() : ''
  if (!name || name.length > 12) return fail('名称需为1-12字符')
  return ok({ pieceId, name })
}

module.exports = {
  MSG,
  parseMessage,
  validateJoin, validateSetGrid, validateColor,
  validateCoords, validateMovePiece, validateRemovePiece, validateRenamePiece,
}
