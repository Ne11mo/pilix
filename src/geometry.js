import { layoutRegions } from './sheetPacking'
import { outline, combine, area, grow, usableBoundary } from './contours'
import { insideDisc, stockArea } from './disc'
// Distances are measured between the finished contours, in millimetres.
export function separated(a, b, k) {
  if (!a.circle && !b.circle)
    return (
      a.x + a.w + k <= b.x || b.x + b.w + k <= a.x || a.y + a.h + k <= b.y || b.y + b.h + k <= a.y
    )
  if (!a.circle) return separated(b, a, k)
  const cx = a.x + a.w / 2,
    cy = a.y + a.h / 2
  if (b.circle)
    return Math.hypot(cx - b.x - b.w / 2, cy - b.y - b.h / 2) + 1e-7 >= (a.w + b.w) / 2 + k
  const dx = Math.max(b.x - cx, 0, cx - b.x - b.w),
    dy = Math.max(b.y - cy, 0, cy - b.y - b.h)
  return Math.hypot(dx, dy) + 1e-7 >= a.w / 2 + k
}
export function fits(s, p, others) {
  if (s.boundary || p.contour || others.some((q) => q.contour)) {
    const shape = outline(p),
      inside = usableBoundary(s, { ...s, contour: s.boundary })
    if (area(combine(shape, inside, 'difference')) > 0.001) return false
    return others.every(
      (q) =>
        (p.uid != null && q.uid === p.uid) ||
        area(combine(shape, grow(outline(q), +s.k), 'intersection')) < 0.001,
    )
  }
  const m = +s.m,
    edge = ['Профиль', 'Кругляк'].includes(s.kind) ? 0 : m
  return (
    (!s.disc || insideDisc(s.w, p, m)) &&
    p.x >= m &&
    p.y >= edge &&
    p.x + p.w <= s.w - m &&
    p.y + p.h <= s.h - edge &&
    others.every((q) => (p.uid != null && q.uid === p.uid) || separated(p, q, +s.k))
  )
}
function strips(p) {
  if (!p.circle) return [p]
  const r = p.w / 2,
    n = 16,
    dx = p.w / n
  return Array.from({ length: n }, (_, i) => {
    const d = Math.max(0, Math.abs((i + 0.5) * dx - r) - dx / 2),
      dy = Math.sqrt(r * r - d * d)
    return { x: p.x + i * dx, y: p.y + r - dy, w: dx, h: dy * 2 }
  })
}
export function regions(s, parts) {
  const m = +s.m,
    my = ['Профиль', 'Кругляк'].includes(s.kind) ? 0 : m
  const pieces = parts.flatMap(strips).map((p) => ({ ...p, x: p.x - m, y: p.y - my }))
  return layoutRegions({ w: s.w - 2 * m, h: s.h - 2 * my, pieces }, +s.k).map((r) => ({
    ...r,
    x: r.x + m,
    y: r.y + my,
  }))
}
function cornerFit(s, p, board) {
  const spec = s.parts.find((r) => r.id === p.id),
    kerf = +s.k
  const orientations = [[p.w, p.h]]
  if (spec.rotate && p.w !== p.h) orientations.push([p.h, p.w])
  for (const c of board.parts.filter((q) => q.circle)) {
    const neighbors = board.parts.filter(
      (q) => !q.circle && q.x < c.x + c.w && q.x + q.w > c.x && q.y < c.y + c.h && q.y + q.h > c.y,
    )
    for (const [w, h] of orientations) {
      const xs = new Set([c.x, c.x + c.w - w]),
        ys = new Set([c.y, c.y + c.h - h])
      for (const q of neighbors) {
        xs.add(q.x + q.w + kerf)
        xs.add(q.x - w - kerf)
        ys.add(q.y + q.h + kerf)
        ys.add(q.y - h - kerf)
      }
      for (const x of xs)
        for (const y of ys) {
          if (x < c.x || x + w > c.x + c.w || y < c.y || y + h > c.y + c.h) continue
          const candidate = { ...p, x, y, w, h, rotate: w !== +spec.w }
          if (fits(s, candidate, board.parts)) return candidate
        }
    }
  }
}
export function refine(s, boards, improve = true) {
  const counts = new Map()
  for (const board of boards)
    for (const p of board.parts) {
      const n = counts.get(p.id) || 0
      p.uid = p.id + '/' + n
      counts.set(p.id, n + 1)
    }
  const mixed = boards.some((b) => b.parts.some((p) => p.circle))
  if (mixed && improve) {
    for (let i = 0; i < boards.length; i++) {
      const src = boards[i]
      for (const p of [...src.parts]) {
        if (p.circle) continue
        for (let j = 0; j <= i; j++) {
          const dst = boards[j],
            candidate = cornerFit({ ...s, disc: dst.disc, w: dst.w, h: dst.h }, p, dst)
          if (candidate) {
            if (src === dst && p.x === candidate.x && p.y === candidate.y) break
            src.parts.splice(src.parts.indexOf(p), 1)
            dst.parts.push(candidate)
            src.changed = dst.changed = true
            break
          }
        }
      }
    }
  }
  return boards
    .filter((b) => b.parts.length)
    .map((b) => {
      const original = b.parts.map((p) => [p.uid, p.x, p.y, p.w, p.h, p.circle])
      b.signature = JSON.stringify([s.w, s.h, s.m, s.k, original])
      if (b.changed || b.parts.some((p) => p.circle)) {
        b.free = b.disc ? [] : regions({ ...s, w: b.w, h: b.h }, b.parts)
        b.cuts = []
      }
      b.used = b.parts.reduce((n, p) => n + p.w * p.h * (p.circle ? Math.PI / 4 : 1), 0)
      b.fill = b.used / stockArea(b)
      return b
    })
}

export function applyPositions(s, b) {
  const offsets = s.positions?.[b.id]
  if (offsets?.signature === b.signature) {
    const next = b.parts.map((p) => ({ ...p, ...offsets.coords[p.uid] }))
    if (next.every((p) => fits(s, p, next))) {
      b.parts = next
      b.changed = true
      b.free = b.disc ? [] : regions(s, next)
      b.cuts = []
    }
  }
  return b
}
