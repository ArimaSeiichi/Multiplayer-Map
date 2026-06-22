// public/app.js — 多人方格地图沙盒前端

// ====== 常量 ======
const PRESET_COLORS = [
  '#ef4444','#f97316','#eab308','#22c55e','#06b6d4',
  '#3b82f6','#8b5cf6','#ec4899','#78716c','#84cc16',
  '#14b8a6','#6366f1',
]
const MSG = {
  JOIN: 'join', ADD_PIECE: 'addPiece', MOVE_PIECE: 'movePiece',
  REMOVE_PIECE: 'removePiece', RENAME_PIECE: 'renamePiece',
  SET_GRID: 'setGrid', CHANGE_COLOR: 'changeColor',
  HEARTBEAT: 'heartbeat', JOINED: 'joined', PLAYER_JOINED: 'playerJoined',
  PLAYER_LEFT: 'playerLeft', PIECE_ADDED: 'pieceAdded', PIECE_MOVED: 'pieceMoved',
  PIECE_REMOVED: 'pieceRemoved', PIECE_RENAMED: 'pieceRenamed',
  GRID_CHANGED: 'gridChanged', COLOR_CHANGED: 'colorChanged',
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
document.getElementById('btn-deselect').innerHTML = ICONS.x + '<span class="btn-label">取消选中</span>'
document.getElementById('btn-rename').innerHTML = ICONS.edit + '<span class="btn-label">改名</span>'
document.getElementById('btn-grid').innerHTML = ICONS.grid + '<span class="btn-label">修改地图</span>'
document.getElementById('btn-color').innerHTML = ICONS.palette + '<span class="btn-label">修改颜色</span>'
document.getElementById('random-color-icon').innerHTML = ICONS.dice
// 行列步进图标
document.getElementById('rows-minus').innerHTML = ICONS.minus
document.getElementById('rows-plus').innerHTML = ICONS.plus
document.getElementById('cols-minus').innerHTML = ICONS.minus
document.getElementById('cols-plus').innerHTML = ICONS.plus

// 按钮涟漪效果（事件委托）
document.addEventListener('click', (e) => {
  const btn = e.target.closest('button')
  if (!btn) return
  const ripple = document.createElement('span')
  ripple.className = 'ripple'
  btn.appendChild(ripple)
  ripple.addEventListener('animationend', () => ripple.remove())
})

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

// #map 统一点击处理（无 stopPropagation，无每元素 onclick，杜绝间歇失效）
$map.onclick = (e) => {
  // 点击棋子（识别 data-piece-id，避免依赖 stopPropagation）
  const pieceEl = e.target.closest('.piece')
  if (pieceEl && !pieceEl.classList.contains('placement-hint')) {
    const pieceId = pieceEl.dataset.pieceId
    if (pieceId) { onPieceClick(pieceId); return }
  }
  // 点击空地：反算坐标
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
      dismissPopover()
      renderPieces()
      break
    }
    case MSG.PIECE_RENAMED: {
      const p = pieces.get(msg.payload.pieceId)
      if (p) p.name = msg.payload.name
      updateSelectedInfo()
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

// ====== 棋子堆叠布局 ======
function layoutGroup(n) {
  if (n <= 0) return { scale: 0.7, offsets: [{ x: 0, y: 0 }] }
  // scale: 1→0.7, 2→0.55, 3→0.50, 4→0.45, 5-6→0.40, 7-9→0.34, 10-15→0.26, 16+→0.20
  let scale, offsets = []
  if (n === 1) {
    scale = 0.70; offsets = [{ x: 0, y: 0 }]
  } else if (n === 2) {
    scale = 0.55; offsets = [{ x: -14, y: 0 }, { x: 14, y: 0 }]
  } else if (n === 3) {
    scale = 0.50; offsets = [{ x: 0, y: -16 }, { x: -16, y: 14 }, { x: 16, y: 14 }]
  } else if (n === 4) {
    scale = 0.45; offsets = [{ x: -13, y: -13 }, { x: 13, y: -13 }, { x: -13, y: 13 }, { x: 13, y: 13 }]
  } else if (n <= 6) {
    scale = 0.40
    const cw = n <= 4 ? 2 : 3
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cw), c = i % cw
      offsets.push({ x: (c - (cw - 1) / 2) * 24, y: (r - (Math.ceil(n / cw) - 1) / 2) * 24 })
    }
  } else if (n <= 9) {
    scale = 0.34
    for (let i = 0; i < n; i++) {
      offsets.push({ x: (i % 3 - 1) * 22, y: (Math.floor(i / 3) - 1) * 22 })
    }
  } else {
    scale = Math.max(0.18, 0.30 - (n - 10) * 0.008)
    const r = 30
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n - Math.PI / 2
      offsets.push({ x: Math.round(Math.cos(a) * r), y: Math.round(Math.sin(a) * r) })
    }
  }
  return { scale, offsets }
}

function renderPieces() {
  // 移除旧棋子（带退出动画的跳过立即移除）
  const oldPieces = $map.querySelectorAll('.piece')
  oldPieces.forEach(el => {
    if (el.dataset.leaving) return // 已在退场动画中
    el.remove()
  })

  // 按格子分组（包含所有玩家棋子）
  const cellGroups = new Map() // 'x,y' → [piece, ...]
  for (const piece of pieces.values()) {
    const key = `${piece.x},${piece.y}`
    if (!cellGroups.has(key)) cellGroups.set(key, [])
    cellGroups.get(key).push(piece)
  }

  for (const group of cellGroups.values()) {
    const { scale, offsets } = layoutGroup(group.length)

    group.forEach((piece, i) => {
      const el = document.createElement('div')
      el.className = 'piece' + (piece.id === selectedPieceId ? ' selected' : '')
      el.dataset.pieceId = piece.id
      el.style.setProperty('--x', piece.x)
      el.style.setProperty('--y', piece.y)
      el.style.setProperty('--cols', config.cols)
      el.style.setProperty('--rows', config.rows)
      el.style.setProperty('--scale', scale)
      el.style.setProperty('--ox', offsets[i] ? offsets[i].x : 0)
      el.style.setProperty('--oy', offsets[i] ? offsets[i].y : 0)

      const inner = document.createElement('div')
      inner.className = 'piece-inner'
      inner.style.backgroundColor = piece.color

      el.appendChild(inner)

      // 棋子名称标签（堆叠时显示在棋子下方）
      const label = document.createElement('span')
      label.className = 'piece-label'
      label.textContent = piece.name || ''
      el.appendChild(label)
      $map.appendChild(el)

      // 入场动画
      el.animate([
        { transform: 'translate(calc(-50% + var(--ox)*1%), calc(-50% + var(--oy)*1%)) scale(0)', opacity: 0 },
        { transform: 'translate(calc(-50% + var(--ox)*1%), calc(-50% + var(--oy)*1%)) scale(1.2)', opacity: 1, offset: 0.7 },
        { transform: 'translate(calc(-50% + var(--ox)*1%), calc(-50% + var(--oy)*1%)) scale(1))', opacity: 1 }
      ], { duration: 280, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' })
    })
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
  if (placementMode) { addPiece(piece.x, piece.y); return }
  // 点击已选中的棋子 → 取消选中
  if (selectedPieceId === pieceId) { deselectPiece(); return }
  // 已有选中棋子：点同格其他棋子 → 切换选中；点不同格 → 移动选中棋子过去
  if (selectedPieceId && selectedPieceId !== pieceId) {
    const sel = pieces.get(selectedPieceId)
    if (sel && sel.ownerId === myPlayerId) {
      if (sel.x !== piece.x || sel.y !== piece.y) {
        movePiece(selectedPieceId, piece.x, piece.y)
        deselectPiece()
        return
      }
      // 同格：允许切换到点击的棋子
    }
  }
  // 堆叠格子弹窗
  const siblings = []
  for (const p of pieces.values()) {
    if (p.x === piece.x && p.y === piece.y) siblings.push(p)
  }
  if (siblings.length > 1) { showCellPopover(piece.x, piece.y, siblings); return }
  selectPiece(pieceId)
}

function selectPiece(pieceId) {
  const piece = pieces.get(pieceId)
  if (!piece) return
  if (piece.ownerId !== myPlayerId) {
    const owner = players.get(piece.ownerId)
    toast(`属于 ${owner ? owner.name : '未知玩家'}`)
    return
  }
  selectedPieceId = pieceId
  dismissPopover()
  updateSelectedInfo()
  renderPieces()
}
function deselectPiece() {
  selectedPieceId = null
  clearPlacementHint()
  updateSelectedInfo()
  renderPieces()
}

function updateSelectedInfo() {
  if (selectedPieceId) {
    const p = pieces.get(selectedPieceId)
    $selectedInfo.textContent = p ? `已选: ${p.name || p.id} (${p.x},${p.y})` : ''
  } else {
    $selectedInfo.textContent = ''
  }
}

// ====== 单元格弹窗（堆叠棋子选择器）======
let popoverEl = null
function showCellPopover(x, y, siblings) {
  dismissPopover()
  // 创建弹窗容器
  popoverEl = document.createElement('div')
  popoverEl.className = 'cell-popover'
  // 根据点击位置定位弹窗（尽量靠近该格，但不越界）
  const rect = $map.getBoundingClientRect()
  const cellW = rect.width / config.cols, cellH = rect.height / config.rows
  let left = rect.left + (x + 0.5) * cellW
  let top = rect.top + (y + 0.5) * cellH
  popoverEl.style.left = left + 'px'
  popoverEl.style.top = top + 'px'

  const title = document.createElement('div')
  title.className = 'popover-title'
  title.textContent = `此格 ${siblings.length} 个棋子`
  popoverEl.appendChild(title)

  siblings.forEach(p => {
    const row = document.createElement('div')
    row.className = 'popover-row'
    row.innerHTML = `<span class="player-dot" style="background:${p.color}"></span><span class="popover-name">${p.name||p.id}</span>`
    row.onclick = () => { selectPiece(p.id) }
    popoverEl.appendChild(row)
  })

  document.body.appendChild(popoverEl)
  // 点击弹窗外关闭，点击弹窗内选中棋子（无 stopPropagation，仅判断 contains）
  setTimeout(() => {
    popoverEl._dismiss = (ev) => {
      if (popoverEl && !popoverEl.contains(ev.target)) dismissPopover()
    }
    document.addEventListener('click', popoverEl._dismiss)
  }, 0)
}
function dismissPopover() {
  if (popoverEl) {
    if (popoverEl._dismiss) document.removeEventListener('click', popoverEl._dismiss)
    popoverEl.remove()
    popoverEl = null
  }
}

// ====== 改名 ======
function renamePiece(pieceId, newName) {
  send({ type: MSG.RENAME_PIECE, payload: { pieceId, name: newName } })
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

document.getElementById('btn-deselect').onclick = () => {
  if (selectedPieceId) deselectPiece()
}

document.getElementById('btn-delete').onclick = () => {
  if (selectedPieceId) removePiece(selectedPieceId)
}

document.getElementById('btn-rename').onclick = () => {
  if (!selectedPieceId) return toast('请先选中一个棋子')
  const piece = pieces.get(selectedPieceId)
  if (!piece) return
  const input = prompt('为棋子命名 (1-12字符):', piece.name || '')
  if (input == null) return
  const name = input.trim()
  if (!name || name.length > 12) return toast('名称需为1-12字符')
  renamePiece(selectedPieceId, name)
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
