import type { Paths, Rect } from './types'
import { bounds } from './contours'

const cache = new WeakMap<Paths, Rect>()

// Find space for a label inside a contour, including offcuts with holes.
// Scan a small grid in board coordinates. This is only used for annotations.
export function labelFrame(paths: Paths): Rect {
  const prior = cache.get(paths)
  if (prior) return prior
  const frame = bounds(paths)
  const { x, y, w, h } = frame
  if (
    paths.length === 1 &&
    paths[0].length === 4 &&
    paths[0].every(([u, v]) => (u === x || u === x + w) && (v === y || v === y + h))
  )
    return frame
  const n = 24,
    dx = w / n,
    dy = h / n
  let best = 0,
    result = frame
  const heights = Array<number>(n).fill(0)
  for (let row = 0; row < n; row++) {
    const scan = y + dy * (row + 0.5)
    const crossings: number[] = []
    for (const ring of paths) {
      for (let i = 0; i < ring.length; i++) {
        const [u, v] = ring[i],
          [a, b] = ring[(i + 1) % ring.length]
        if (v > scan !== b > scan) crossings.push(u + ((scan - v) * (a - u)) / (b - v))
      }
    }
    crossings.sort((a, b) => a - b)
    let pos = 0
    for (let i = 0; i < n; i++) {
      while (pos < crossings.length && crossings[pos] < x + (i + 0.5) * dx) pos++
      heights[i] = pos % 2 ? heights[i] + 1 : 0
      let height = heights[i]
      for (let j = i; j >= 0 && height; j--) {
        height = Math.min(height, heights[j])
        const widthMM = (i - j + 1) * dx,
          heightMM = height * dy
        const score = Math.min(widthMM, 4 * heightMM) + 0.1 * Math.min(widthMM, heightMM)
        if (score > best) {
          best = score
          result = { x: x + j * dx, y: y + (row + 1 - height) * dy, w: widthMM, h: heightMM }
        }
      }
    }
  }
  cache.set(paths, result)
  return result
}
