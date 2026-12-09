import { bounds, box, combine, grow, outline, usableBoundary } from './contours'
import { fits } from './geometry'
import type { Board, CalculationInput, Paths, PlacedPart, Point } from './types'

// With positively wound material, a right-facing edge has increasing y.
// Holes have the opposite winding, so their walls participate in the same sweep.
function faces(paths: Paths, right: boolean) {
  const edges: [Point, Point][] = []
  for (const ring of paths)
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length]
      if (right ? b[1] > a[1] : a[1] > b[1]) edges.push(right ? [a, b] : [b, a])
    }
  return edges.sort((a, b) => a[0][1] - b[0][1])
}

function xAt([a, b]: [Point, Point], y: number) {
  return a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])
}

function travel(left: [Point, Point][], right: [Point, Point][], limit: number) {
  let first = 0
  for (const a of left) {
    while (first < right.length && right[first][1][1] <= a[0][1]) first++
    for (let j = first; j < right.length && right[j][0][1] < a[1][1]; j++) {
      const b = right[j]
      const low = Math.max(a[0][1], b[0][1]),
        high = Math.min(a[1][1], b[1][1])
      if (high <= low) continue
      // Horizontal separation is linear along each pair of edges.
      const lo = xAt(a, low) - xAt(b, low),
        hi = xAt(a, high) - xAt(b, high)
      if (Math.max(lo, hi) < -0.005) continue
      limit = Math.min(limit, Math.max(0, Math.min(lo, hi)))
      if (!limit) return 0
    }
  }
  return limit
}

// Find row placements by sliding in from the right. Sampling the height
// allows a part to sit between teeth at a different vertical offset.
function rowContacts(
  occupied: Paths,
  local: Paths,
  range: { top: number; bottom: number; left: number },
  initialY: number,
) {
  const obstacle = faces(occupied, true)
  const right = bounds(occupied)
  const start = right.x + right.w + 1
  const heights = new Set([initialY])
  for (let i = 0; i <= 16; i++)
    heights.add(Math.round((range.top + ((range.bottom - range.top) * i) / 16) * 100) / 100)
  const candidates = []
  for (const y of heights) {
    const moving = faces(
      local.map((r) => r.map(([u, v]) => [u + start, v + y])),
      false,
    )
    const x = Math.ceil((start - travel(moving, obstacle, start - range.left)) * 100 - 1e-8) / 100
    candidates.push({ x, y }, { x: x + 0.01, y })
  }
  return candidates.sort((a, b) => a.x - b.x || Math.abs(a.y - initialY) - Math.abs(b.y - initialY))
}

type Sheet = Pick<Board, 'w' | 'h' | 'disc' | 'contour' | 'parts'>

function fitsNeighbors(settings: Parameters<typeof fits>[0], p: PlacedPart, parts: PlacedPart[]) {
  const k = +settings.k
  const near = parts.filter(
    (q) =>
      q.uid !== p.uid &&
      q.x <= p.x + p.w + k &&
      q.x + q.w + k >= p.x &&
      q.y <= p.y + p.h + k &&
      q.y + q.h + k >= p.y,
  )
  return fits(settings, p, near) && near.every((q) => fits(settings, q, [p]))
}

export function tightenRow(s: CalculationInput, board: Sheet) {
  const parts = board.parts.slice()
  const top = Math.max(+s.m, Math.min(...parts.map((p) => p.y)))
  const maxY = (ps: PlacedPart[]) => Math.max(...ps.map((p) => p.y + p.h))
  const bottom = maxY(parts)
  if (
    board.disc ||
    board.contour ||
    parts.length > 24 ||
    Math.max(...parts.map((p) => p.y)) >= Math.min(...parts.map((p) => p.y + p.h))
  )
    return parts
  const order = parts.map((_, i) => i).sort((a, b) => parts[a].x - parts[b].x)
  const placed = [parts[order[0]]]
  const settings = { ...s, w: board.w, h: board.h }
  // Allow a slight stagger in a single row. Charge any added height against
  // the width it saves so a shorter row still leaves a useful strip below.
  const bandEnd = Math.min(
    board.h - Number(s.m),
    Math.max(bottom, top + 1.2 * Math.max(...parts.map((p) => p.h))),
  )
  let occupied = combine(grow(outline(placed[0]), +s.k))
  for (const i of order.slice(1)) {
    const p = parts[i]
    const local = combine(outline({ ...p, x: 0, y: 0 }))
    const positions = rowContacts(
      occupied,
      local,
      { top, bottom: Math.max(top, bandEnd - p.h), left: +s.m },
      p.y,
    )
    const pos = positions.find((c) => fitsNeighbors(settings, { ...p, ...c }, placed))
    if (!pos) return board.parts
    parts[i] = { ...p, ...pos }
    placed.push(parts[i])
    occupied = combine(occupied, grow(outline(parts[i]), +s.k))
  }
  const width = (ps: typeof parts) => Math.max(...ps.map((p) => p.x + p.w))
  const addedHeight = Math.max(0, maxY(parts) - bottom)
  return width(board.parts) - width(parts) > addedHeight + 0.01 ? parts : board.parts
}

export function compactLeft(s: CalculationInput, board: Sheet) {
  const medium = usableBoundary(s, board)
  const edge = bounds(medium).x
  const walls =
    board.disc || board.contour
      ? faces(combine(box(0, 0, board.w, board.h), medium, 'difference'), true)
      : []
  const kerf = Number(s.k)
  const parts = board.parts.slice()
  function obstacle(index: number) {
    const piece = parts[index]
    return { piece, right: faces(combine(grow(outline(piece), kerf)), true) }
  }
  const obstacles = parts.map((_, i) => obstacle(i))
  const order = parts.map((_, i) => i).sort((a, b) => parts[a].x - parts[b].x)
  const settings = { ...s, w: board.w, h: board.h, disc: board.disc, boundary: board.contour }
  for (const i of order) {
    const p = parts[i]
    if (p.x <= edge) continue
    const left = faces(combine(outline(p)), false)
    let distance = travel(left, walls, p.x - edge)
    for (let j = order.length - 1; j >= 0; j--) {
      const { piece, right } = obstacles[order[j]]
      if (
        p === piece ||
        piece.x >= p.x + p.w + kerf ||
        piece.x + piece.w + kerf < p.x - distance ||
        piece.y >= p.y + p.h + kerf ||
        piece.y + piece.h + kerf <= p.y
      )
        continue
      distance = travel(left, right, distance)
      if (!distance) break
    }
    // Round toward the starting point to preserve clearance.
    const contact = Math.ceil((p.x - distance) * 100 - 1e-8) / 100
    // Clip operations and rotated vertices round independently to 0.01 mm.
    for (const offset of [0, 0.01, 0.02, 0.05, 0.1]) {
      const x = Math.round((contact + offset) * 100) / 100
      if (x >= p.x) break
      const moved = { ...p, x }
      if (!fitsNeighbors(settings, moved, parts)) continue
      parts[i] = moved
      obstacles[i] = obstacle(i)
      break
    }
  }
  return parts
}
