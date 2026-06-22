# 多人方格地图实时沙盒 — 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建基于 Node.js + WebSocket 的原生栈多人方格地图实时沙盒，服务端权威防越权。

**Architecture:** 单一 Node 进程提供 HTTP 静态文件服务 + WebSocket 长连接。服务端 GameRoom 类持有权威状态，所有棋子增删移操作由客户端发往服务端、服务端校验 ownerId 归属后广播同步。客户端仅用服务端消息更新本地渲染缓存。

**Tech Stack:** Node.js 原生 `http` + `ws`(v8.21) + 原生 HTML/CSS/JS，零构建步骤。测试用 `node:test` + `node:assert`，零额外依赖。

## Global Constraints

- 运行时依赖仅 `ws` 一个 npm 包
- 前端零构建，直接引用 `public/` 下的 js/css 文件
- 服务端权威：客户端不得本地擅改棋子状态；服务端应仅信任从 WebSocket 连接建立的 `playerId`（而非客户端声称值）
- 行列范围 3–50（服务端校验拒绝范围外值）
- 棋子无数量上限，可重叠（多棋子同格渲染偏移）
- 断开离线窗口 30 秒（可配置），超时清除该玩家全部棋子
- 图标全部使用内联 SVG（`fill="none" stroke="currentColor"`），禁止 emoji 或图标字体
- 双主题（浅/深）通过 `<html data-theme>` + CSS 变量实现，默认浅色
- 手机端友好：`viewport meta`，触摸目标 ≥44px，横竖屏自适应
- UI 实现阶段调用 `ui-ux-pro-max` skill 进行设计指导
- 坐标语义：`x` 为列索引 `[0, cols)`，`y` 为行索引 `[0, rows)`；消息 payload 使用 `{x, y}` 格式
- 测试文件放在 `test/` 目录，`npm test` 运行 `node --test`

---

### Task 1: 项目脚手架

**Files:**
- Create: `package.json`
- Create: `.gitignore`

**Produces:** `npm install` 成功的 Node 项目骨架

- [ ] **Step 1: 写入 package.json**

```json
{
  "name": "multiplayer-map",
  "version": "1.0.0",
  "description": "多人方格地图实时沙盒游戏",
  "main": "server.js",
  "scripts": {
    "start": "node server.js",
    "test": "node --test"
  },
  "dependencies": { "ws": "^8.21.0" }
}
```

- [ ] **Step 2: 写入 .gitignore**

```
node_modules/
.env
*.log
```

- [ ] **Step 3: npm install + 验证目录**

Run: `cd d:/Multiplayer-Map && npm install`

Expected: 无错误，`node_modules/ws` 存在

- [ ] **Step 4: Commit**

```bash
git add package.json .gitignore package-lock.json
git commit -m "chore: scaffold project with ws dependency"
```

---

### Task 2: utils.js 纯函数 (TDD)

**Files:**
- Create: `src/utils.js`
- Create: `test/utils.test.js`

**Produces:** `clamp`, `inBounds`, `clampToGrid` 三个纯函数

- [ ] **Step 1: 写失败测试**

```js
// test/utils.test.js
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test`

Expected: FAIL（找不到模块）

- [ ] **Step 3: 实现 src/utils.js**

```js
function clamp(value, min, max) {
  if (value < min) return min
  if (value > max) return max
  return value
}

function inBounds(x, y, rows, cols) {
  return Number.isInteger(x) && Number.isInteger(y)
    && x >= 0 && y >= 0
    && x < cols && y < rows
}

function clampToGrid(x, y, rows, cols) {
  return { x: clamp(x, 0, cols - 1), y: clamp(y, 0, rows - 1) }
}

module.exports = { clamp, inBounds, clampToGrid }
```

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test`

Expected: PASS（3 条全部通过）

- [ ] **Step 5: Commit**

```bash
git add src/utils.js test/utils.test.js
git commit -m "feat: add clamp, inBounds, clampToGrid pure functions"
```

---

### Task 3: protocol.js 消息常量和校验 (TDD)

**Files:**
- Create: `src/protocol.js`
- Create: `test/protocol.test.js`

**Produces:** `MSG` 常量、`parseMessage`、`validateJoin`、`validateSetGrid`、`validateColor`、`validateCoords`、`validateMovePiece`、`validateRemovePiece`

- [ ] **Step 1: 写失败测试**

```js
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

test('validateSetGrid rejects out of range', () => {
  assert.strictEqual(validateSetGrid({ rows: 2, cols: 5 }).ok, false)
  assert.strictEqual(validateSetGrid({ rows: 51, cols: 5 }).ok, false)
  assert.strictEqual(validateSetGrid({ rows: 5, cols: 51 }).ok, false)
  assert.strictEqual(validateSetGrid({ rows: 'a', cols: 5 }).ok, false)
  assert.strictEqual(validateSetGrid({ rows: 10, cols: 20 }).ok, true)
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test`

Expected: FAIL

- [ ] **Step 3: 实现 src/protocol.js**

```js
const MSG = {
  JOIN: 'join',
  ADD_PIECE: 'addPiece',
  MOVE_PIECE: 'movePiece',
  REMOVE_PIECE: 'removePiece',
  SET_GRID: 'setGrid',
  CHANGE_COLOR: 'changeColor',
  HEARTBEAT: 'heartbeat',
  JOINED: 'joined',
  PLAYER_JOINED: 'playerJoined',
  PLAYER_LEFT: 'playerLeft',
  PIECE_ADDED: 'pieceAdded',
  PIECE_MOVED: 'pieceMoved',
  PIECE_REMOVED: 'pieceRemoved',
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
  return ok({ name, color })
}

function validateSetGrid(payload) {
  const rows = Number(payload && payload.rows), cols = Number(payload && payload.cols)
  if (!Number.isInteger(rows) || !Number.isInteger(cols)) return fail('行列需为整数')
  if (rows < 3 || rows > 50 || cols < 3 || cols > 50) return fail('行列范围3-50')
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

module.exports = {
  MSG,
  parseMessage,
  validateJoin, validateSetGrid, validateColor,
  validateCoords, validateMovePiece, validateRemovePiece,
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test`

Expected: PASS（8 条全部通过）

- [ ] **Step 5: Commit**

```bash
git add src/protocol.js test/protocol.test.js
git commit -m "feat: add MSG constants and message validation functions"
```

---

### Task 4: GameRoom 核心 — join + 快照 (TDD)

**Files:**
- Create: `src/game-room.js`
- Create: `test/game-room.test.js`

**Interfaces:**
- Consumes: `src/utils.js` (clamp, inBounds, clampToGrid), `src/protocol.js` (MSG, validate*)
- Produces: `class GameRoom` — `constructor`, `join()`, `handle()`, `markOffline()`, `sweepOffline()`

- [ ] **Step 1: 写 join 测试**

```js
// test/game-room.test.js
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test`

Expected: FAIL（找不到 GameRoom）

- [ ] **Step 3: 实现 src/game-room.js（join + 基础骨架）**

```js
const { MSG, validateCoords, validateMovePiece, validateRemovePiece, validateSetGrid, validateColor } = require('./protocol')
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

  join({ name, color }, now = Date.now()) {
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
  _addPiece(playerId, { x, y }) { return this._err(playerId, 'not implemented') }
  _movePiece(playerId, { pieceId, x, y }) { return this._err(playerId, 'not implemented') }
  _removePiece(playerId, { pieceId }) { return this._err(playerId, 'not implemented') }
  _setGrid({ rows, cols }) { return this._err('', 'not implemented') }
  _changeColor(playerId, color) { return this._err(playerId, 'not implemented') }

  // --- disconnect (filled in Task 10) ---
  markOffline(playerId, now = Date.now()) {
    const player = this.players.get(playerId)
    if (!player || !player.isOnline) return []
    player.isOnline = false
    player.offlineSince = now
    return this._broadcast(MSG.PLAYER_LEFT, { playerId })
  }

  sweepOffline(now = Date.now()) { return [] }
}

module.exports = { GameRoom }
```

- [ ] **Step 4: 运行测试确认通过（仅 join 相关测试）**

Run: `node --test`

Expected: 3 条 GameRoom join 测试 PASS

- [ ] **Step 5: Commit**

```bash
git add src/game-room.js test/game-room.test.js
git commit -m "feat: add GameRoom with join, reconnect, and snapshot"
```

---

### Task 5: GameRoom addPiece (TDD)

**Files:**
- Modify: `src/game-room.js:_addPiece`
- Modify: `test/game-room.test.js` (追加测试)

**Note:** 追加测试到已有 test 文件，不创建新文件

- [ ] **Step 1: 追加 addPiece 测试到 test/game-room.test.js**

```js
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
```

- [ ] **Step 2: 运行测试确认新增测试失败**

Run: `node --test`

Expected: 2 条 addPiece 测试 FAIL（`not implemented` 错误）

- [ ] **Step 3: 替换 _addPiece 实现（src/game-room.js 对应行）**

将 `_addPiece(playerId, { x, y }) { return this._err(playerId, 'not implemented') }` 替换为:

```js
_addPiece(playerId, { x, y }) {
  if (!inBounds(x, y, this.config.rows, this.config.cols)) {
    return this._reply(playerId, MSG.ERROR, { code: 'OUT_OF_BOUNDS', message: '坐标越界' })
  }
  const player = this.players.get(playerId)
  const id = `c${this._nextPieceId++}`
  const piece = { id, ownerId: playerId, x, y, color: player.color }
  this.pieces.set(id, piece)
  return this._broadcast(MSG.PIECE_ADDED, { piece })
}
```

- [ ] **Step 4: 运行测试确认全部通过**

Run: `node --test`

Expected: 全部 PASS

- [ ] **Step 5: Commit**

```bash
git add src/game-room.js test/game-room.test.js
git commit -m "feat: add piece creation with bounds validation"
```

---

### Task 6: GameRoom movePiece + 权限 (TDD)

**Files:**
- Modify: `src/game-room.js:_movePiece`
- Modify: `test/game-room.test.js` (追加测试)

- [ ] **Step 1: 追加 movePiece 测试**

```js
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
```

- [ ] **Step 2: 运行测试确认新增测试失败**

Run: `node --test`

Expected: 4 条 movePiece 测试 FAIL

- [ ] **Step 3: 替换 _movePiece 实现**

```js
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
```

- [ ] **Step 4: 运行测试确认全部通过**

Run: `node --test`

Expected: 全部 PASS

- [ ] **Step 5: Commit**

```bash
git add src/game-room.js test/game-room.test.js
git commit -m "feat: add movePiece with owner-only authorization (核心权限)"
```

---

### Task 7: GameRoom removePiece + 权限 (TDD)

**Files:**
- Modify: `src/game-room.js:_removePiece`
- Modify: `test/game-room.test.js` (追加测试)

- [ ] **Step 1: 追加 removePiece 测试**

```js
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
```

- [ ] **Step 2: 运行测试确认新增测试失败**

Run: `node --test`

Expected: 3 条 removePiece 测试 FAIL

- [ ] **Step 3: 替换 _removePiece 实现**

```js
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
```

- [ ] **Step 4: 运行测试确认全部通过**

Run: `node --test`

Expected: 全部 PASS

- [ ] **Step 5: Commit**

```bash
git add src/game-room.js test/game-room.test.js
git commit -m "feat: add removePiece with owner-only authorization"
```

---

### Task 8: GameRoom setGrid 网格缩放 + clamp (TDD)

**Files:**
- Modify: `src/game-room.js:_setGrid`
- Modify: `test/game-room.test.js` (追加测试)

- [ ] **Step 1: 追加 setGrid 测试**

```js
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
```

- [ ] **Step 2: 运行测试确认新增测试失败**

Run: `node --test`

Expected: 3 条 setGrid 测试 FAIL

- [ ] **Step 3: 替换 _setGrid 实现**

```js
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
```

- [ ] **Step 4: 运行测试确认全部通过**

Run: `node --test`

Expected: 全部 PASS

- [ ] **Step 5: Commit**

```bash
git add src/game-room.js test/game-room.test.js
git commit -m "feat: add setGrid with piece clamping"
```

---

### Task 9: GameRoom changeColor (TDD)

**Files:**
- Modify: `src/game-room.js:_changeColor`
- Modify: `test/game-room.test.js` (追加测试)

- [ ] **Step 1: 追加 changeColor 测试**

```js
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
```

- [ ] **Step 2: 运行测试确认新增测试失败**

Run: `node --test`

Expected: 2 条 changeColor 测试 FAIL

- [ ] **Step 3: 替换 _changeColor 实现**

```js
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
```

- [ ] **Step 4: 运行测试确认全部通过**

Run: `node --test`

Expected: 全部 PASS

- [ ] **Step 5: Commit**

```bash
git add src/game-room.js test/game-room.test.js
git commit -m "feat: add changeColor to update player and piece colors"
```

---

### Task 10: GameRoom disconnect/reconnect/sweep (TDD)

**Files:**
- Modify: `src/game-room.js:sweepOffline`
- Modify: `test/game-room.test.js` (追加测试)

- [ ] **Step 1: 追加 disconnect/reconnect/sweep 测试**

```js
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
```

- [ ] **Step 2: 运行测试确认新增测试失败**

Run: `node --test`

Expected: sweep 测试 FAIL（sweepOffline 返回 `[]`）

- [ ] **Step 3: 替换 sweepOffline 实现**

```js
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
```

- [ ] **Step 4: 运行测试确认全部通过**

Run: `node --test`

Expected: 全部 PASS

- [ ] **Step 5: Commit**

```bash
git add src/game-room.js test/game-room.test.js
git commit -m "feat: add disconnect reconnect sweep with timeout cleanup"
```

---

### Task 11: server.js HTTP + WebSocket 集成 (含集成测试)

**Files:**
- Create: `server.js`
- Create: `test/server.test.js`

**Interfaces:**
- Consumes: `src/game-room.js` (GameRoom), `src/protocol.js` (MSG, parseMessage, validateJoin)
- Produces: `createServer(options)` → `{ server, room, close() }`

- [ ] **Step 1: 写集成测试（先写，Run时会先失败）**

```js
// test/server.test.js
const test = require('node:test')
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

function recv(ws, type) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${type}`)), 3000)
    function h(raw) {
      const m = JSON.parse(raw.toString())
      if (m.type === type) { clearTimeout(timer); ws.off('message', h); resolve(m) }
    }
    ws.on('message', h)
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
  send(a, MSG.JOIN, { name: 'Alice', color: '#f00' })
  const a1 = await recv(a, MSG.JOINED)
  const pid1 = a1.payload.playerId
  a.close()

  // reconnect with same name
  const a2 = await connect(`ws://localhost:${port}`)
  send(a2, MSG.JOIN, { name: 'Alice', color: '#0f0' })
  const a3 = await recv(a2, MSG.JOINED)
  assert.strictEqual(a3.payload.playerId, pid1)

  a2.close(); srv.close()
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test`

Expected: 集成测试 FAIL（`server.js` 不存在）

- [ ] **Step 3: 实现 server.js**

```js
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
      if (playerId) {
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
```

- [ ] **Step 4: 运行集成测试**

Run: `node --test`

Expected: 集成测试 PASS（2 条 WS 测试通过）

- [ ] **Step 5: Commit**

```bash
git add server.js test/server.test.js
git commit -m "feat: add HTTP + WebSocket server with GameRoom integration"
```

---

### Task 12: public/icons.js SVG 图标库

**Files:**
- Create: `public/icons.js`

**Produces:** `window.ICONS` 全局对象，所有按钮图标使用内联 SVG

- [ ] **Step 1: 实现 public/icons.js**

```js
// public/icons.js — 内联 SVG 图标（Feather 风格，stroke=currentColor）
// 在 index.html 中以 <script src="icons.js"></script> 引入

window.ICONS = {
  sun: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`,

  moon: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,

  plus: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,

  trash: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>`,

  grid: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>`,

  palette: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r="1.5" fill="currentColor" stroke="none"/><circle cx="17.5" cy="10.5" r="1.5" fill="currentColor" stroke="none"/><circle cx="8.5" cy="7.5" r="1.5" fill="currentColor" stroke="none"/><circle cx="6.5" cy="12.5" r="1.5" fill="currentColor" stroke="none"/><path d="M12 2C6.49 2 2 6.49 2 12s4.49 10 10 10c1.38 0 2.5-1.12 2.5-2.5 0-.61-.23-1.21-.64-1.67a2.12 2.12 0 0 1-.55-1.33c0-1.01.78-1.29 1.73-1.5H18c3.31 0 6-2.69 6-6 0-5.51-5.38-9-12-9z"/></svg>`,

  dice: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>`,

  minus: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>`,

  users: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,

  x: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,

  check: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,

  flag: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>`,

  // 使用方式：button.innerHTML = ICONS.plus + '<span>生成棋子</span>'
}
```

- [ ] **Step 2: Commit**

```bash
git add public/icons.js
git commit -m "feat: add inline SVG icon library"
```

---

### Task 13: public/index.html + style.css 双主题页面结构

**Files:**
- Create: `public/index.html`
- Create: `public/style.css`

**Produces:** 完整的进入页 + 地图页结构，浅/深双 CSS 主题，手机端响应式

**Pre-step:** Invoke `ui-ux-pro-max` skill for UI/UX design guidance before writing final CSS. The code below is the baseline; refine with skill output.

- [ ] **Step 1: 实现 public/style.css**

```css
/* public/style.css — 双主题方格地图沙盒 UI */

/* ====== CSS 变量：浅色主题 ====== */
:root, [data-theme="light"] {
  --bg: #f0f2f5;
  --surface: #ffffff;
  --text: #1a1a2e;
  --text-secondary: #6b7280;
  --border: #d1d5db;
  --cell-bg: #f9fafb;
  --cell-border: #e5e7eb;
  --cell-hover: #e0e7ff;
  --primary: #4f46e5;
  --primary-hover: #4338ca;
  --danger: #ef4444;
  --danger-hover: #dc2626;
  --piece-shadow: rgba(0, 0, 0, 0.2);
  --toolbar-bg: #ffffff;
  --input-bg: #ffffff;
  --selected-ring: #f59e0b;
}
/* ====== 深色主题 ====== */
[data-theme="dark"] {
  --bg: #0f172a;
  --surface: #1e293b;
  --text: #e2e8f0;
  --text-secondary: #94a3b8;
  --border: #334155;
  --cell-bg: #1e293b;
  --cell-border: #334155;
  --cell-hover: #312e81;
  --primary: #818cf8;
  --primary-hover: #6366f1;
  --danger: #f87171;
  --danger-hover: #ef4444;
  --piece-shadow: rgba(0, 0, 0, 0.5);
  --toolbar-bg: #1e293b;
  --input-bg: #0f172a;
  --selected-ring: #fbbf24;
}

* { margin: 0; padding: 0; box-sizing: border-box; }

html, body {
  width: 100%; height: 100%;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  background: var(--bg);
  color: var(--text);
  overflow: hidden;
  user-select: none;
  -webkit-user-select: none;
  touch-action: manipulation;
}

/* ====== Setup Screen ====== */
#setup-screen {
  display: flex; flex-direction: column; align-items: center;
  justify-content: center; height: 100%; padding: 24px; gap: 20px;
}
#setup-screen h1 { font-size: 1.5rem; font-weight: 700; }
#setup-screen label {
  display: flex; flex-direction: column; gap: 4px;
  width: 100%; max-width: 300px; font-size: 0.875rem;
  color: var(--text-secondary);
}
#setup-screen input, #setup-screen select {
  padding: 10px 12px; border: 1px solid var(--border);
  border-radius: 8px; background: var(--input-bg); color: var(--text);
  font-size: 1rem; min-height: 44px;
}
#setup-screen input:focus, #setup-screen select:focus {
  outline: 2px solid var(--primary); outline-offset: 2px;
}
.row-cols { display: flex; gap: 8px; width: 100%; max-width: 300px; }
.row-cols > div { flex: 1; }
.row-cols label { width: auto; }
.num-input { display: flex; align-items: center; gap: 4px; margin-top: 4px; }
.num-input button {
  min-width: 44px; min-height: 44px; border: 1px solid var(--border);
  border-radius: 8px; background: var(--surface); color: var(--text);
  font-size: 1.25rem; cursor: pointer; display: flex; align-items: center;
  justify-content: center;
}
.num-input input { text-align: center; width: 100%; }
.btn {
  min-height: 48px; padding: 0 24px; border: none; border-radius: 10px;
  font-size: 1rem; font-weight: 600; cursor: pointer; width: 100%;
  max-width: 300px;
}
.btn-primary { background: var(--primary); color: #fff; }
.btn-primary:active { background: var(--primary-hover); }
.theme-toggle {
  position: fixed; top: 12px; right: 12px; z-index: 100;
  min-width: 44px; min-height: 44px; border: none; border-radius: 50%;
  background: var(--surface); color: var(--text); cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 2px 8px rgba(0,0,0,0.15);
}

/* ====== Game Screen ====== */
#game-screen { display: none; flex-direction: column; height: 100%; }
#game-screen.active { display: flex; }
#setup-screen.hidden { display: none; }

/* 顶部状态条 */
#top-bar {
  display: flex; align-items: center; padding: 8px 12px; gap: 8px;
  background: var(--surface); border-bottom: 1px solid var(--border);
  flex-shrink: 0; min-height: 48px; flex-wrap: wrap;
}
#player-list { display: flex; gap: 6px; flex: 1; overflow-x: auto; }
.player-badge { display: flex; align-items: center; gap: 4px; white-space: nowrap; font-size: 0.8rem; }
.player-dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }

/* 地图区域 */
#map-wrap {
  flex: 1; display: flex; align-items: center; justify-content: center;
  padding: 8px; min-height: 0;
}
#map {
  position: relative; display: grid;
  aspect-ratio: var(--cols) / var(--rows);
  width: 100%; max-height: 100%; max-width: 100%;
  background: var(--surface); border: 1px solid var(--border);
  border-radius: 4px; overflow: hidden;
}
.cell {
  border: 1px solid var(--cell-border); background: var(--cell-bg);
  cursor: pointer;
}
.cell:hover { background: var(--cell-hover); }
.cell.placement-mode { cursor: crosshair; }

/* 棋子 */
.piece {
  position: absolute;
  width: calc(100% / var(--cols));
  height: calc(100% / var(--rows));
  left: calc((var(--x) + 0.5) * 100% / var(--cols));
  top: calc((var(--y) + 0.5) * 100% / var(--rows));
  transform: translate(-50%, -50%);
  transition: left 0.15s ease, top 0.15s ease;
  pointer-events: auto; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  z-index: 1;
}
.piece-inner {
  width: 70%; height: 70%; border-radius: 50%;
  box-shadow: 0 2px 6px var(--piece-shadow);
}
.piece.selected .piece-inner {
  box-shadow: 0 0 0 3px var(--selected-ring);
}
.piece.placement-hint { opacity: 0.5; pointer-events: none; }

/* 底部工具条 */
#toolbar {
  display: flex; align-items: center; padding: 8px 12px; gap: 8px;
  background: var(--toolbar-bg); border-top: 1px solid var(--border);
  flex-shrink: 0; flex-wrap: wrap; justify-content: center;
}
#toolbar button {
  display: flex; align-items: center; gap: 4px;
  min-height: 44px; min-width: 44px; padding: 6px 12px;
  border: 1px solid var(--border); border-radius: 8px;
  background: var(--surface); color: var(--text);
  font-size: 0.85rem; cursor: pointer;
}
#toolbar button:active { opacity: 0.7; }
#toolbar button.primary { background: var(--primary); color: #fff; border-color: var(--primary); }
#toolbar button.danger { color: var(--danger); }
#toolbar button .btn-icon { width: 20px; height: 20px; flex-shrink: 0; }

/* ====== Toast ====== */
#toast {
  position: fixed; bottom: 80px; left: 50%; transform: translateX(-50%);
  padding: 8px 16px; border-radius: 8px; background: var(--text);
  color: var(--bg); font-size: 0.85rem; z-index: 200;
  opacity: 0; transition: opacity 0.3s; pointer-events: none;
}
#toast.show { opacity: 1; }

/* ====== 响应式（手机） ====== */
@media (max-width: 600px) {
  #setup-screen h1 { font-size: 1.2rem; }
  #toolbar button { font-size: 0.75rem; padding: 4px 8px; }
  #toolbar button .btn-label { display: none; }  /* 只显示图标 */
}
@media (min-width: 601px) {
  #toolbar button .btn-label { display: inline; }
}

/* 横屏手机：地图用横向空间 */
@media (max-height: 500px) and (orientation: landscape) {
  #top-bar { padding: 4px 8px; min-height: 36px; font-size: 0.75rem; }
  #toolbar { padding: 4px 8px; }
  #toolbar button { min-height: 36px; }
}
```

- [ ] **Step 2: 实现 public/index.html**

```html
<!DOCTYPE html>
<html lang="zh-CN" data-theme="light">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no, viewport-fit=cover">
  <title>多人方格地图</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <!-- 主题切换（全局） -->
  <button id="theme-btn" class="theme-toggle"></button>

  <!-- ====== 进入页 ====== -->
  <div id="setup-screen">
    <h1>多人方格地图</h1>
    <label>
      昵称
      <input type="text" id="name-input" placeholder="输入昵称" maxlength="20" autocomplete="off">
    </label>
    <label>
      颜色
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;align-items:center" id="color-presets"></div>
    </label>
    <button type="button" id="random-color-btn" style="display:flex;align-items:center;gap:6px;min-height:44px;padding:0 16px;border:1px solid var(--border);border-radius:8px;background:var(--surface);color:var(--text);cursor:pointer;max-width:300px;width:100%">
      <span id="random-color-icon"></span><span>随机颜色</span>
    </button>
    <div class="row-cols">
      <div>
        <label>行数</label>
        <div class="num-input">
          <button id="rows-minus">-</button>
          <input type="number" id="rows-input" value="10" min="3" max="50">
          <button id="rows-plus">+</button>
        </div>
      </div>
      <div>
        <label>列数</label>
        <div class="num-input">
          <button id="cols-minus">-</button>
          <input type="number" id="cols-input" value="10" min="3" max="50">
          <button id="cols-plus">+</button>
        </div>
      </div>
    </div>
    <button class="btn btn-primary" id="join-btn">加入地图</button>
  </div>

  <!-- ====== 地图页 ====== -->
  <div id="game-screen">
    <div id="top-bar">
      <span style="font-weight:600;font-size:0.9rem">玩家</span>
      <div id="player-list"></div>
      <span id="online-count" style="font-size:0.8rem;color:var(--text-secondary)"></span>
    </div>
    <div id="map-wrap">
      <div id="map"></div>
    </div>
    <div id="toolbar">
      <button id="btn-add" class="primary"></button>
      <button id="btn-delete" class="danger"></button>
      <button id="btn-grid"></button>
      <button id="btn-color"></button>
      <span id="selected-info" style="font-size:0.8rem;color:var(--text-secondary)"></span>
    </div>
  </div>

  <div id="toast"></div>

  <script src="icons.js"></script>
  <script src="app.js"></script>
</body>
</html>
```

- [ ] **Step 3: 验证页面能正常加载**

Run: `node server.js` → 打开浏览器 `http://localhost:3000`

Expected: 看到进入页，浅色主题，主题切换按钮显示 SVG 太阳图标

- [ ] **Step 4: Commit**

```bash
git add public/index.html public/style.css
git commit -m "feat: add setup screen + game screen layout with dual theme CSS"
```

---

### Task 14: public/app.js 前端交互逻辑

**Files:**
- Create: `public/app.js`

**Produces:** 完整的前端 WebSocket 客户端、地图渲染、棋子交互、设置页逻辑

**Pre-step:** Consider invoking `ui-ux-pro-max` skill for interaction refinements (color presets, placement flow). Code below is baseline.

- [ ] **Step 1: 实现 public/app.js**

```js
// public/app.js — 多人方格地图沙盒前端

// ====== 常量 ======
const PRESET_COLORS = [
  '#ef4444','#f97316','#eab308','#22c55e','#06b6d4',
  '#3b82f6','#8b5cf6','#ec4899','#78716c','#84cc16',
  '#14b8a6','#6366f1',
]
const MSG = {
  JOIN: 'join', ADD_PIECE: 'addPiece', MOVE_PIECE: 'movePiece',
  REMOVE_PIECE: 'removePiece', SET_GRID: 'setGrid', CHANGE_COLOR: 'changeColor',
  HEARTBEAT: 'heartbeat', JOINED: 'joined', PLAYER_JOINED: 'playerJoined',
  PLAYER_LEFT: 'playerLeft', PIECE_ADDED: 'pieceAdded', PIECE_MOVED: 'pieceMoved',
  PIECE_REMOVED: 'pieceRemoved', GRID_CHANGED: 'gridChanged', COLOR_CHANGED: 'colorChanged',
  ERROR: 'error',
}

// ====== 状态 ======
let ws = null
let myPlayerId = null
let players = new Map()
let pieces = new Map()
let config = { rows: 10, cols: 10 }
let selectedPieceId = null
let selectedColor = PRESET_COLORS[0]
let placementMode = false
let placementHint = null  // { x, y } or null

// ====== DOM 引用 ======
const $setup = document.getElementById('setup-screen')
const $game = document.getElementById('game-screen')
const $map = document.getElementById('map')
const $mapWrap = document.getElementById('map-wrap')
const $players = document.getElementById('player-list')
const $onlineCount = document.getElementById('online-count')
const $toast = document.getElementById('toast')
const $themeBtn = document.getElementById('theme-btn')
const $selectedInfo = document.getElementById('selected-info')
const $colorPresets = document.getElementById('color-presets')
const $name = document.getElementById('name-input')
const $rows = document.getElementById('rows-input')
const $cols = document.getElementById('cols-input')

// ====== 初始化 ======
let theme = localStorage.getItem('theme') || 'light'
document.documentElement.setAttribute('data-theme', theme)
$themeBtn.innerHTML = theme === 'dark' ? ICONS.sun : ICONS.moon
$themeBtn.onclick = () => {
  theme = theme === 'dark' ? 'light' : 'dark'
  document.documentElement.setAttribute('data-theme', theme)
  localStorage.setItem('theme', theme)
  $themeBtn.innerHTML = theme === 'dark' ? ICONS.sun : ICONS.moon
}

// 工具栏图标
document.getElementById('btn-add').innerHTML = ICONS.plus + '<span class="btn-label">生成棋子</span>'
document.getElementById('btn-delete').innerHTML = ICONS.trash + '<span class="btn-label">删除选中</span>'
document.getElementById('btn-grid').innerHTML = ICONS.grid + '<span class="btn-label">修改地图</span>'
document.getElementById('btn-color').innerHTML = ICONS.palette + '<span class="btn-label">修改颜色</span>'
document.getElementById('random-color-icon').innerHTML = ICONS.dice

// 颜色预设
function renderColorPresets() {
  $colorPresets.innerHTML = ''
  PRESET_COLORS.forEach((c, i) => {
    const dot = document.createElement('button')
    dot.style.cssText = `width:32px;height:32px;border-radius:50%;background:${c};border:3px solid ${c===selectedColor?'var(--selected-ring)':'transparent'};cursor:pointer`
    dot.onclick = () => {
      selectedColor = c
      renderColorPresets()
    }
    $colorPresets.appendChild(dot)
  })
}
renderColorPresets()

// 随机颜色按钮 (规范§四 骰子图标)
document.getElementById('random-color-btn').onclick = () => {
  const hue = Math.floor(Math.random() * 360)
  const sat = 60 + Math.floor(Math.random() * 20)
  const light = 45 + Math.floor(Math.random() * 15)
  selectedColor = `hsl(${hue} ${sat}% ${light}%)`
  renderColorPresets()
}

// 行列步进按钮
document.getElementById('rows-minus').onclick = () => { $rows.value = Math.max(3, +$rows.value - 1) }
document.getElementById('rows-plus').onclick = () => { $rows.value = Math.min(50, +$rows.value + 1) }
document.getElementById('cols-minus').onclick = () => { $cols.value = Math.max(3, +$cols.value - 1) }
document.getElementById('cols-plus').onclick = () => { $cols.value = Math.min(50, +$cols.value + 1) }

// 加入按钮
document.getElementById('join-btn').onclick = () => {
  const name = $name.value.trim()
  if (!name) return toast('请输入昵称')
  const rows = Math.max(3, Math.min(50, +$rows.value || 10))
  const cols = Math.max(3, Math.min(50, +$cols.value || 10))
  config = { rows, cols }
  connect(name, selectedColor, rows, cols)
}

// ====== WebSocket ======
function connect(name, color, rows, cols) {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
  ws = new WebSocket(`${proto}//${location.host}`)
  ws.onopen = () => {
    send({ type: MSG.JOIN, payload: { name, color } })
  }
  ws.onmessage = (e) => handleMsg(JSON.parse(e.data))
  ws.onclose = () => toast('连接断开，请刷新页面')
  ws.onerror = () => {}
}

function send(msg) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg))
}

function handleMsg(msg) {
  switch (msg.type) {
    case MSG.JOINED: {
      myPlayerId = msg.payload.playerId
      players = new Map(msg.payload.players.map(p => [p.id, p]))
      pieces = new Map(msg.payload.pieces.map(p => [p.id, p]))
      config = msg.payload.config
      $setup.classList.add('hidden')
      $game.classList.add('active')
      renderAll()
      break
    }
    case MSG.PLAYER_JOINED: {
      const p = msg.payload.player
      players.set(p.id, p)
      renderPlayers()
      break
    }
    case MSG.PLAYER_LEFT: {
      players.delete(msg.payload.playerId)
      renderPlayers()
      break
    }
    case MSG.PIECE_ADDED: {
      const p = msg.payload.piece
      pieces.set(p.id, p)
      renderPieces()
      break
    }
    case MSG.PIECE_MOVED: {
      const { pieceId, x, y } = msg.payload
      const piece = pieces.get(pieceId)
      if (piece) { piece.x = x; piece.y = y; renderPieces() }
      break
    }
    case MSG.PIECE_REMOVED: {
      pieces.delete(msg.payload.pieceId)
      if (selectedPieceId === msg.payload.pieceId) {
        selectedPieceId = null; updateSelectedInfo()
      }
      renderPieces()
      break
    }
    case MSG.GRID_CHANGED: {
      config = { rows: msg.payload.rows, cols: msg.payload.cols }
      renderAll()
      break
    }
    case MSG.COLOR_CHANGED: {
      const { playerId, color, pieceIds } = msg.payload
      const player = players.get(playerId)
      if (player) player.color = color
      for (const id of pieceIds) { const p = pieces.get(id); if (p) p.color = color }
      renderAll()
      break
    }
    case MSG.ERROR: {
      toast(msg.payload.message || '错误')
      break
    }
  }
}

// ====== 发送操作 ======
function addPiece(x, y) {
  send({ type: MSG.ADD_PIECE, payload: { x, y } })
  placementMode = false
  clearPlacementHint()
}

function movePiece(pieceId, x, y) {
  send({ type: MSG.MOVE_PIECE, payload: { pieceId, x, y } })
}

function removePiece(pieceId) {
  send({ type: MSG.REMOVE_PIECE, payload: { pieceId } })
  selectedPieceId = null; updateSelectedInfo()
}

function setGrid(rows, cols) {
  send({ type: MSG.SET_GRID, payload: { rows, cols } })
}

function changeColor(color) {
  send({ type: MSG.CHANGE_COLOR, payload: { color } })
  selectedColor = color
}

// ====== 渲染 ======
function renderAll() {
  renderGrid()
  renderPieces()
  renderPlayers()
}

function renderGrid() {
  $map.style.setProperty('--cols', config.cols)
  $map.style.setProperty('--rows', config.rows)
  // 限制最大尺寸 (手机横屏时 map 不超过容器)
  const wrapW = $mapWrap.clientWidth, wrapH = $mapWrap.clientHeight
  const ratio = config.cols / config.rows
  const cellSize = Math.min(wrapW / config.cols, wrapH / config.rows)
  $map.style.width = `${cellSize * config.cols}px`
  $map.style.height = `${cellSize * config.rows}px`
  // 重新生成格子 (performance: 仅在行列变化时重建)
  if (+$map.dataset.cols !== config.cols || +$map.dataset.rows !== config.rows) {
    $map.dataset.cols = config.cols
    $map.dataset.rows = config.rows
    $map.innerHTML = ''
    for (let y = 0; y < config.rows; y++) {
      for (let x = 0; x < config.cols; x++) {
        const cell = document.createElement('div')
        cell.className = 'cell'
        cell.dataset.x = x; cell.dataset.y = y
        cell.onclick = () => onCellClick(x, y)
        if (placementMode) cell.classList.add('placement-mode')
        $map.appendChild(cell)
      }
    }
  }
}

function renderPieces() {
  // 移除旧棋子 DOM
  $map.querySelectorAll('.piece').forEach(el => el.remove())
  // 计算同一格子的堆叠偏移
  const cellIndex = new Map()  // 'x,y' -> count
  for (const piece of pieces.values()) {
    const key = `${piece.x},${piece.y}`
    const idx = cellIndex.get(key) || 0
    cellIndex.set(key, idx + 1)
    const el = document.createElement('div')
    el.className = 'piece' + (piece.id === selectedPieceId ? ' selected' : '')
    el.dataset.pieceId = piece.id
    el.style.setProperty('--x', piece.x)
    el.style.setProperty('--y', piece.y)
    el.style.setProperty('--cols', config.cols)
    el.style.setProperty('--rows', config.rows)
    // 同格偏移堆叠
    if (idx > 0) {
      const ox = (idx % 3 - 1) * 6, oy = (Math.floor(idx / 3) - 0) * 6
      el.style.transform = `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))`
    }
    el.onclick = (e) => { e.stopPropagation(); onPieceClick(piece.id) }
    const inner = document.createElement('div')
    inner.className = 'piece-inner'
    inner.style.backgroundColor = piece.color
    el.appendChild(inner)
    $map.appendChild(el)
  }
}

function renderPlayers() {
  $players.innerHTML = ''
  for (const p of players.values()) {
    const badge = document.createElement('span')
    badge.className = 'player-badge'
    badge.innerHTML = `<span class="player-dot" style="background:${p.color}"></span>${p.name}`
    $players.appendChild(badge)
  }
  $onlineCount.textContent = `${players.size} 人在线`
}

// ====== 交互 ======
function onCellClick(x, y) {
  if (placementMode) { addPiece(x, y); return }
  if (selectedPieceId) {
    const piece = pieces.get(selectedPieceId)
    if (piece && piece.ownerId === myPlayerId) {
      movePiece(selectedPieceId, x, y)
      selectedPieceId = null; updateSelectedInfo(); renderPieces()
    }
  }
}

function onPieceClick(pieceId) {
  const piece = pieces.get(pieceId)
  if (!piece) return
  if (piece.ownerId !== myPlayerId) {
    const owner = players.get(piece.ownerId)
    toast(`属于 ${owner ? owner.name : '未知玩家'}`)
    return
  }
  selectedPieceId = pieceId
  placementMode = false
  clearPlacementHint()
  updateSelectedInfo()
  renderPieces()
}

function updateSelectedInfo() {
  if (selectedPieceId) {
    const p = pieces.get(selectedPieceId)
    $selectedInfo.textContent = p ? `已选: ${p.id} (${p.x},${p.y})` : ''
  } else {
    $selectedInfo.textContent = ''
  }
}

// ====== 工具栏按钮 ======
document.getElementById('btn-add').onclick = () => {
  placementMode = !placementMode
  if (!placementMode) { clearPlacementHint(); return }
  selectedPieceId = null; updateSelectedInfo()
  toast('点击地图上的格子放置棋子 (按 ESC 取消)')
  // 给 grid cells 加 class
  $map.querySelectorAll('.cell').forEach(c => c.classList.add('placement-mode'))
  // mousemove 预览 (桌面端)
  $map.onmousemove = (e) => {
    if (!placementMode) return
    const rect = $map.getBoundingClientRect()
    const cellW = rect.width / config.cols, cellH = rect.height / config.rows
    const x = Math.floor((e.clientX - rect.left) / cellW)
    const y = Math.floor((e.clientY - rect.top) / cellH)
    if (x >= 0 && x < config.cols && y >= 0 && y < config.rows) {
      showPlacementHint(x, y)
    } else {
      clearPlacementHint()
    }
  }
}

function showPlacementHint(x, y) {
  clearPlacementHint()
  if (placementHint && placementHint.x === x && placementHint.y === y) return
  const el = document.createElement('div')
  el.className = 'piece placement-hint'
  el.style.setProperty('--x', x)
  el.style.setProperty('--y', y)
  el.style.setProperty('--cols', config.cols)
  el.style.setProperty('--rows', config.rows)
  const inner = document.createElement('div')
  inner.className = 'piece-inner'; inner.style.backgroundColor = selectedColor
  el.appendChild(inner)
  $map.appendChild(el)
  placementHint = { x, y, el }
}

function clearPlacementHint() {
  if (placementHint) { placementHint.el.remove(); placementHint = null }
  $map.onmousemove = null
  $map.querySelectorAll('.cell').forEach(c => c.classList.remove('placement-mode'))
}

document.getElementById('btn-delete').onclick = () => {
  if (selectedPieceId) removePiece(selectedPieceId)
}

document.getElementById('btn-grid').onclick = () => {
  const rows = prompt('行数 (3-50):', config.rows)
  if (rows == null) return
  const cols = prompt('列数 (3-50):', config.cols)
  if (cols == null) return
  const r = Math.max(3, Math.min(50, +rows || 10))
  const c = Math.max(3, Math.min(50, +cols || 10))
  if (r !== config.rows || c !== config.cols) setGrid(r, c)
}

// 修改颜色按钮 (规范§四 调色板图标)
document.getElementById('btn-color').onclick = () => {
  const input = prompt('输入颜色 (如 #ff0000 或 hsl(0 60% 50%)):', selectedColor)
  if (input == null) return
  const color = input.trim()
  if (!color) return toast('颜色不能为空')
  if (color.length > 20) return toast('颜色格式无效')
  changeColor(color)
}

// 键盘快捷键
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    placementMode = false
    clearPlacementHint()
    selectedPieceId = null; updateSelectedInfo(); renderPieces()
    toast('已取消')
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (selectedPieceId && document.activeElement === document.body) removePiece(selectedPieceId)
  }
})

// ====== Toast ======
function toast(msg) {
  $toast.textContent = msg
  $toast.classList.add('show')
  clearTimeout($toast._t)
  $toast._t = setTimeout(() => $toast.classList.remove('show'), 2000)
}

// 心跳 (每 15 秒发一次 HEARTBEAT 保持连接，规范 §五)
setInterval(() => { if (ws && ws.readyState === 1) send({ type: MSG.HEARTBEAT }) }, 15000)

// 窗口大小变化时重算格子大小
window.addEventListener('resize', () => {
  if ($game.classList.contains('active')) renderGrid()
})
```

- [ ] **Step 2: 重启服务器手动验证交互流程**

Run: `node server.js`
打开两浏览器标签页 `http://localhost:3000`，验证：
- 输入昵称/颜色/行列 → 加入地图
- 点击"生成棋子" → 放置棋子 → 两页面同步看到
- 点击已选棋子 → 点击其他格子 → 移动同步
- 在另一页面点击对方棋子 → 显示"属于 XXX"提示
- 按 Delete 删除选中 → 两页面同步
- 修改地图大小 → 越界棋子被 clamp
- 主题切换生效

Expected: 所有交互按预期工作

- [ ] **Step 3: Commit**

```bash
git add public/app.js
git commit -m "feat: add frontend WebSocket client with grid rendering and piece interaction"
```

---

### Task 15: 端到端手动测试 + 最终验证

**Files:** (无变更，仅验证)

- [ ] **Step 1: 运行全部自动化测试**

Run: `npm test`

Expected: 所有测试 PASS（utils 3 + protocol 8 + game-room ~20 + server 2）

- [ ] **Step 2: 启动服务手动 E2E 测试**

Run: `npm start`

多浏览器标签页验证以下场景：
1. 玩家 A 加入 → 玩家 B 加入 → B 看到 A 的玩家列表
2. A 生成 3 个棋子 → B 的界面同步显示（坐标、颜色正确）
3. A 点击自己的棋子选中 → 高亮显示 → 点击另一个格子 → 棋子跳转 → B 界面同步
4. B 点击 A 的棋子 → 提示"属于 A" → 不能移动
5. A 按 Delete 删除选中棋子 → B 界面棋子消失
6. A 断开（关闭标签页） → 30 秒内重连同昵称 → 恢复之前棋子
7. 修改地图大小为 5×5 → 棋盘缩小 → 越界棋子 clamped
8. 修改颜色 → 所有棋子颜色同时变化
9. 主题切换 → localStorage 记忆
10. 手机 / 响应式模式 → 触摸友好

- [ ] **Step 3: 修复发现的问题并最终提交**

```bash
git add -A && git commit -m "feat: complete multiplayer grid map sandbox"

echo "=== 项目完成 ==="
echo "npm start  → http://localhost:3000"
echo "npm test   → 运行所有测试"
```

---
