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
