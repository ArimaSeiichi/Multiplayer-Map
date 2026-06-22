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

// ====== 主题按钮（可拖动悬浮球）======
let theme = localStorage.getItem('theme') || 'light'
function applyTheme(t) {
  theme = t
  document.documentElement.setAttribute('data-theme', theme)
  localStorage.setItem('theme', theme)
  $themeBtn.innerHTML = theme === 'dark' ? ICONS.sun : ICONS.moon
}
applyTheme(theme)

// 恢复保存的位置
const savedLeft = localStorage.getItem('theme-ball-left')
const savedTop = localStorage.getItem('theme-ball-top')
if (savedLeft != null && savedTop != null) {
  $themeBtn.style.left = savedLeft
  $themeBtn.style.top = savedTop
  $themeBtn.style.right = 'auto'
  $themeBtn.style.bottom = 'auto'
}

// 拖拽（pointer 事件，支持鼠标+触摸）
let dragState = null
$themeBtn.addEventListener('pointerdown', (e) => {
  dragState = { sx: e.clientX, sy: e.clientY, ix: e.clientX, iy: e.clientY, l: $themeBtn.offsetLeft, t: $themeBtn.offsetTop }
  $themeBtn.setPointerCapture(e.pointerId)
})
$themeBtn.addEventListener('pointermove', (e) => {
  if (!dragState) return
  const dx = e.clientX - dragState.sx, dy = e.clientY - dragState.sy
  let nl = dragState.l + dx, nt = dragState.t + dy
  const bw = $themeBtn.offsetWidth, bh = $themeBtn.offsetHeight
  nl = Math.max(0, Math.min(window.innerWidth - bw, nl))
  nt = Math.max(0, Math.min(window.innerHeight - bh, nt))
  $themeBtn.style.left = nl + 'px'
  $themeBtn.style.top = nt + 'px'
  $themeBtn.style.right = 'auto'
  $themeBtn.style.bottom = 'auto'
})
$themeBtn.addEventListener('pointerup', (e) => {
  if (!dragState) return
  const dx = e.clientX - dragState.ix, dy = e.clientY - dragState.iy
  if (Math.abs(dx) < 6 && Math.abs(dy) < 6) {
    // 点击（非拖拽）→ 切换主题
    applyTheme(theme === 'dark' ? 'light' : 'dark')
  }
  // 保存位置
  localStorage.setItem('theme-ball-left', $themeBtn.style.left)
  localStorage.setItem('theme-ball-top', $themeBtn.style.top)
  dragState = null
})

// 工具栏图标
document.getElementById('btn-add').innerHTML = ICONS.plus + '<span class="btn-label">生成棋子</span>'
document.getElementById('btn-delete').innerHTML = ICONS.trash + '<span class="btn-label">删除选中</span>'
document.getElementById('btn-grid').innerHTML = ICONS.grid + '<span class="btn-label">修改地图</span>'
document.getElementById('btn-color').innerHTML = ICONS.palette + '<span class="btn-label">修改颜色</span>'
document.getElementById('random-color-icon').innerHTML = ICONS.dice
// 行列步进图标
document.getElementById('rows-minus').innerHTML = ICONS.minus
document.getElementById('rows-plus').innerHTML = ICONS.plus
document.getElementById('cols-minus').innerHTML = ICONS.minus
document.getElementById('cols-plus').innerHTML = ICONS.plus

// 颜色预设（事件委托，不受子元素重建影响）
$colorPresets.onclick = (e) => {
  const btn = e.target.closest('button')
  if (!btn || !btn.dataset.color) return
  selectedColor = btn.dataset.color
  renderColorPresets()
}
function renderColorPresets() {
  $colorPresets.innerHTML = ''
  PRESET_COLORS.forEach(c => {
    const dot = document.createElement('button')
    dot.dataset.color = c
    dot.style.cssText = `width:40px;height:40px;border-radius:50%;background:${c};border:3px solid ${c===selectedColor?'var(--selected-ring)':'transparent'};cursor:pointer;flex-shrink:0`
    dot.setAttribute('aria-label', `选择颜色 ${c}`)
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
document.getElementById('rows-plus').onclick = () => { $rows.value = Math.min(1000, +$rows.value + 1) }
document.getElementById('cols-minus').onclick = () => { $cols.value = Math.max(3, +$cols.value - 1) }
document.getElementById('cols-plus').onclick = () => { $cols.value = Math.min(1000, +$cols.value + 1) }

// #map 单个 click 监听：反算格子坐标（不再为每格建 DOM，支持 1000×1000）
// 点棋子时 onPieceClick 内 e.stopPropagation()，不会冒泡到此；点空白格才触发
$map.onclick = (e) => {
  // 只处理点击 $map 空白处（点棋子时 onPieceClick 已 stopPropagation，不会到此）
  if (e.target !== $map) return
  const rect = $map.getBoundingClientRect()
  const cw = $map.clientWidth, ch = $map.clientHeight
  if (cw === 0 || ch === 0) return
  const cellW = cw / config.cols, cellH = ch / config.rows
  const x = Math.floor((e.clientX - rect.left - $map.clientLeft) / cellW)
  const y = Math.floor((e.clientY - rect.top - $map.clientTop) / cellH)
  if (x >= 0 && x < config.cols && y >= 0 && y < config.rows) onCellClick(x, y)
}

// 加入按钮
document.getElementById('join-btn').onclick = () => {
  const name = $name.value.trim()
  if (!name) return toast('请输入昵称')
  const rows = Math.max(3, Math.min(1000, +$rows.value || 10))
  const cols = Math.max(3, Math.min(1000, +$cols.value || 10))
  config = { rows, cols }
  connect(name, selectedColor, rows, cols)
}

// ====== WebSocket ======
function connect(name, color, rows, cols) {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
  ws = new WebSocket(`${proto}//${location.host}`)
  ws.onopen = () => {
    send({ type: MSG.JOIN, payload: { name, color, rows, cols } })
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
      if (playerId === myPlayerId) { selectedColor = color; renderColorPresets() }
      renderAll()
      break
    }
    case MSG.ERROR: {
      toast(msg.payload.message || '错误')
      break
    }
    default: {
      console.warn('Unknown message type:', msg.type)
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
}

function setGrid(rows, cols) {
  send({ type: MSG.SET_GRID, payload: { rows, cols } })
}

function changeColor(color) {
  send({ type: MSG.CHANGE_COLOR, payload: { color } })
  selectedColor = color
  renderColorPresets()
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
  // 限制最大尺寸：取 wrap 去除 padding 后的可用空间
  const ws = getComputedStyle($mapWrap)
  const pw = parseFloat(ws.paddingLeft) + parseFloat(ws.paddingRight)
  const ph = parseFloat(ws.paddingTop) + parseFloat(ws.paddingBottom)
  const availW = $mapWrap.clientWidth - pw
  const availH = $mapWrap.clientHeight - ph
  const cellSize = Math.floor(Math.min(availW / config.cols, availH / config.rows))
  $map.style.width = `${cellSize * config.cols}px`
  $map.style.height = `${cellSize * config.rows}px`
  // 用 CSS 背景画网格线，大小 = 单格尺寸
  const bgX = `${cellSize}px ${cellSize}px`
  $map.style.backgroundImage =
    'linear-gradient(to right, var(--cell-border) 1px, transparent 1px),' +
    'linear-gradient(to bottom, var(--cell-border) 1px, transparent 1px)'
  $map.style.backgroundSize = bgX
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
  // 放置模式光标由 #map.placement-mode 控制（不再遍历 .cell）
  $map.classList.add('placement-mode')
  // mousemove 预览 (桌面端)
  $map.onmousemove = (e) => {
    if (!placementMode) return
    const rect = $map.getBoundingClientRect()
    const cw = $map.clientWidth, ch = $map.clientHeight
    if (cw === 0 || ch === 0) return
    const cellW = cw / config.cols, cellH = ch / config.rows
    const x = Math.floor((e.clientX - rect.left - $map.clientLeft) / cellW)
    const y = Math.floor((e.clientY - rect.top - $map.clientTop) / cellH)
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
  $map.classList.remove('placement-mode')
}

document.getElementById('btn-delete').onclick = () => {
  if (selectedPieceId) removePiece(selectedPieceId)
}

document.getElementById('btn-grid').onclick = () => {
  const rows = prompt('行数 (3-1000):', config.rows)
  if (rows == null) return
  const cols = prompt('列数 (3-1000):', config.cols)
  if (cols == null) return
  const r = Math.max(3, Math.min(1000, +rows || 10))
  const c = Math.max(3, Math.min(1000, +cols || 10))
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
