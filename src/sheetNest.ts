import { purchasedIds, stockCandidates } from './stockCandidates'
import type { Board, CalculationInput, Rect } from './types'
export type NestRow = { name: string; w: number; h: number; q: number; grain: boolean }
type Dimensions = { w: number | string; h: number | string }
type Block = Rect & {
  id: string
  name: string
  label: string
  grain: boolean
  rotate: boolean
  circle: boolean
}
interface LayoutSheet {
  id: string
  stock: boolean
  w: number
  h: number
  parts: Block[]
  cuts: Board['cuts']
  free: Rect[]
  right: number
  bottom: number
  used: number
}
// Compare the occupied width and height in millimetres. Weight the perimeter
// by the size of the job so the score scales with different measurement sizes.
export function clusterCost(width: number, height: number, partArea: number) {
  return width * height + (width + height) * Math.sqrt(partArea)
}

export function clusterExtent(parts: Rect[], m: number) {
  let right = m,
    bottom = m,
    area = 0
  for (const p of parts) {
    right = Math.max(right, p.x + p.w)
    bottom = Math.max(bottom, p.y + p.h)
    area += p.w * p.h
  }
  return clusterCost(right - m, bottom - m, area)
}

// A vacancy may span two earlier allocation cells. Keep maximal empty rectangles
// as search candidates only; they overlap and must never be booked as remnants.
function vacancies(free: Rect[], part: Rect, k: number) {
  const x = part.x - k,
    y = part.y - k,
    right = part.x + part.w + k,
    bottom = part.y + part.h + k
  const next = free.flatMap((r) => {
    const end = r.x + r.w,
      base = r.y + r.h
    if (r.x >= right || end <= x || r.y >= bottom || base <= y) return [r]
    const strips: Rect[] = []
    if (r.x < x) strips.push({ ...r, w: x - r.x })
    if (end > right) strips.push({ ...r, x: right, w: end - right })
    if (r.y < y) strips.push({ ...r, h: y - r.y })
    if (base > bottom) strips.push({ ...r, y: bottom, h: base - bottom })
    return strips
  })
  return next.filter(
    (r, i) =>
      !next.some(
        (q, j) =>
          i !== j &&
          q.x <= r.x &&
          q.y <= r.y &&
          q.x + q.w >= r.x + r.w &&
          q.y + q.h >= r.y + r.h &&
          (q.w > r.w || q.h > r.h || j < i),
      ),
  )
}

// Use guillotine splits, retaining a valid straight-cut sequence. Choose the
// available corner that keeps the growing group compact on both axes.
export function compactSheets(
  s: CalculationInput,
  rows: NestRow[],
  vertical: boolean,
  banded = false,
  overlapFree = false,
) {
  const m = +s.m,
    k = +s.k,
    purchase = (s.source && s.purchase) || s
  const specs = new Map(s.parts.map((p) => [p.id, p]))
  const blank = (v: Dimensions, stock: boolean, id: string): LayoutSheet => ({
    id,
    stock,
    w: +v.w,
    h: +v.h,
    parts: [],
    cuts: [],
    free: [{ x: m, y: m, w: +v.w - 2 * m, h: +v.h - 2 * m }],
    right: m,
    bottom: m,
    used: 0,
  })
  const boards = stockCandidates(s).map((item) => blank(item, true, item.id))
  const units = rows
    .flatMap((p) => Array<NestRow>(p.q).fill(p))
    .sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h)
  const targetWidth = Math.sqrt(units.reduce((n, p) => n + (p.w + k) * (p.h + k), 0))
  function position(b: LayoutSheet, p: NestRow) {
    let best = null,
      score = Infinity
    const turns = [[p.w, p.h]]
    if (!p.grain && p.w !== p.h) turns.push([p.h, p.w])
    const total = b.used + p.w * p.h
    for (const [index, r] of b.free.entries())
      for (const [w, h] of turns) {
        if (w > r.w || h > r.h) continue
        const right = Math.max(b.right, r.x + w),
          bottom = Math.max(b.bottom, r.y + h)
        const envelope = clusterCost(right - m, bottom - m, total)
        let cost = envelope
        if (banded) {
          const columns = Math.max(1, Math.round(targetWidth / (w + k)))
          const width = Math.min(b.w - 2 * m, columns * (w + k) - k)
          const overflow = Math.max(0, r.x + w - m - width)
          // Fill each short row before extending the group into the next row.
          cost = overflow * (b.h + 1) * (b.w + 1) + (r.y - m) * (b.w + 1) + (r.x - m)
        }
        if (cost < score) {
          score = cost
          best = { index, r, w, h, right, bottom }
        }
      }
    return best
  }
  const nextId = purchasedIds(boards)
  for (const p of units) {
    let board, place
    for (const b of boards) {
      place = position(b, p)
      if (place) {
        board = b
        break
      }
    }
    if (!board || !place) {
      board = blank(purchase, false, nextId())
      place = position(board, p)
      if (!place) return null
      boards.push(board)
    }
    const { index, r, w, h, right, bottom } = place,
      { x, y } = r
    const side = { x: x + w + k, y, w: r.w - w - k, h: vertical ? r.h : h }
    const below = { x, y: y + h + k, w: vertical ? w : r.w, h: r.h - h - k }
    const end: Board['cuts'][number] | null =
      w < r.w ? [x + w, y, x + w, y + (vertical ? r.h : h)] : null
    const cross: Board['cuts'][number] | null =
      h < r.h ? [x, y + h, x + (vertical ? w : r.w), y + h] : null
    board.cuts.push(
      ...(vertical ? [end, cross] : [cross, end]).filter(
        (cut): cut is Board['cuts'][number] => cut !== null,
      ),
    )
    if (overlapFree) board.free = vacancies(board.free, { x, y, w, h }, k)
    else board.free.splice(index, 1, ...[side, below].filter((q) => q.w > 0 && q.h > 0))
    board.parts.push({
      id: p.name,
      name: p.name,
      label: specs.get(p.name)!.name,
      grain: p.grain,
      x,
      y,
      w,
      h,
      rotate: w !== p.w,
      circle: false,
    })
    board.right = right
    board.bottom = bottom
    board.used += w * h
  }
  return boards
    .filter((b) => b.parts.length)
    .map((b) => (overlapFree ? { ...b, changed: true, cuts: [], free: [] } : b))
}
