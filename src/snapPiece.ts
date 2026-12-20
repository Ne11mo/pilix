import { outline, usableBoundary } from './contours'
import { fits } from './geometry'
import type { Paths, PlacedPart, Point } from './types'

type Segment = { start: Point; end: Point }
export type SnapGuide = Segment & { touches: Point[] }

export function snapRadius(svg: SVGSVGElement | null) {
  const matrix = svg?.getScreenCTM()
  return matrix ? 8 / Math.hypot(matrix.a, matrix.b) : 0
}

type Edge = Segment & { nx: number; ny: number; length: number }
type Contact = {
  nx: number
  ny: number
  offset: number
  from: number
  to: number
  guide: Edge
  corner?: Point
}
type Shift = { dx: number; dy: number; guide?: Edge; a?: Contact; b?: Contact }

// Clipper gives outer rings and cutouts opposite winding, so the same normal
// points away from the material on both sides of a frame.
function edges(paths: Paths) {
  return paths.flatMap((ring) =>
    ring
      .map((start, i) => {
        const end = ring[(i + 1) % ring.length]
        const x = end[0] - start[0],
          y = end[1] - start[1],
          length = Math.hypot(x, y)
        return { start, end, length, nx: y / length, ny: -x / length }
      })
      .filter((e) => e.length > 0),
  )
}

const eps = 1e-6
function onSegment(c: Contact, dx: number, dy: number) {
  const t = -c.ny * dx + c.nx * dy
  return t >= c.from - eps && t <= c.to + eps
}

function guidesAt(contacts: Contact[], dx: number, dy: number, corner?: Edge): SnapGuide[] {
  const hits = new Map<Edge, Point[]>()
  for (const c of contacts) {
    if (Math.abs(c.nx * dx + c.ny * dy - c.offset) >= eps || !onSegment(c, dx, dy)) continue
    const { guide } = c
    const t = -c.ny * dx + c.nx * dy - c.from
    const point: Point = c.corner ?? [guide.start[0] - guide.ny * t, guide.start[1] + guide.nx * t]
    const points = hits.get(guide) ?? []
    if (!points.some(([x, y]) => Math.hypot(x - point[0], y - point[1]) < eps)) points.push(point)
    hits.set(guide, points)
  }
  if (!hits.size && corner) hits.set(corner, [corner.start])
  return Array.from(hits, ([{ start, end }, touches]) => ({ start, end, touches }))
}

export function snapPiece(
  settings: Parameters<typeof fits>[0],
  p: PlacedPart,
  parts: PlacedPart[],
  radius: number,
) {
  const long = settings.kind === 'Профиль' || settings.kind === 'Кругляк'
  const moving = edges(outline(p))
  const contacts: Contact[] = []
  const singles: Shift[] = [],
    pairs: Shift[] = []
  const limit = radius * Math.SQRT2
  // Each vertex/edge contact constrains one component of the translation.
  // Keep the finite span too, so no guide can snap to an imaginary extension.
  function contact(edge: Edge, vertex: Point, gap: number, sign: 1 | -1, guide: Edge) {
    if (long && Math.abs(edge.ny) > eps) return
    const x = vertex[0] - edge.start[0],
      y = vertex[1] - edge.start[1]
    const offset = gap - x * edge.nx - y * edge.ny
    if (Math.abs(offset) > radius + eps) return
    const t = -x * edge.ny + y * edge.nx
    if (t < -limit || t > edge.length + limit) return
    const nx = sign * edge.nx,
      ny = sign * edge.ny
    const c = {
      nx,
      ny,
      offset,
      from: -t,
      to: edge.length - t,
      guide,
      corner: sign === -1 ? vertex : undefined,
    }
    contacts.push(c)
    if (t >= 0 && t <= edge.length) singles.push({ dx: nx * offset, dy: ny * offset, a: c })
  }
  function consider(paths: Paths, gap: number) {
    const reach = limit + gap
    for (const fixed of edges(paths)) {
      const { start, end } = fixed
      for (const m of moving) {
        const [x, y] = m.start,
          [u, v] = m.end
        if (
          Math.max(x, u) + reach < Math.min(start[0], end[0]) ||
          Math.min(x, u) - reach > Math.max(start[0], end[0]) ||
          Math.max(y, v) + reach < Math.min(start[1], end[1]) ||
          Math.min(y, v) - reach > Math.max(start[1], end[1])
        )
          continue
        contact(fixed, m.start, gap, 1, fixed)
        contact(fixed, m.end, gap, 1, fixed)
        // When a fixed corner touches a moving edge, mark the side facing
        // the moving edge, not its perpendicular neighbour.
        if (fixed.nx * m.nx + fixed.ny * m.ny < -eps) {
          contact(m, start, gap, -1, fixed)
          contact(m, end, gap, -1, fixed)
        }
        // Two corners can meet on the rounded kerf even if neither vertex
        // projects onto the opposite straight segment.
        if (!long && gap) {
          const ax = x - start[0],
            ay = y - start[1],
            d = Math.hypot(ax, ay)
          if (
            d > eps &&
            Math.abs(d - gap) <= radius &&
            ax * fixed.nx + ay * fixed.ny > 0 &&
            ax * m.nx + ay * m.ny < 0
          )
            singles.push({ dx: ax * (gap / d - 1), dy: ay * (gap / d - 1), guide: fixed })
        }
      }
    }
  }
  const boundary = usableBoundary(settings, { ...settings, contour: settings.boundary })
  // The allowed side of the stock boundary is the inside.
  consider(
    boundary.map((r) => r.slice().reverse()),
    0,
  )
  const reach = limit + Number(settings.k) + 0.04
  const nearby: PlacedPart[] = []
  for (const q of parts) {
    if (
      q.uid === p.uid ||
      q.x > p.x + p.w + reach ||
      p.x > q.x + q.w + reach ||
      q.y > p.y + p.h + reach ||
      p.y > q.y + q.h + reach
    )
      continue
    nearby.push(q)
    consider(outline(q), Number(settings.k))
  }

  // Solve the two normal equations together, including non-orthogonal corners.
  // Limit pair search on densely tessellated curves. All edges remain eligible
  // for individual snaps and for highlighting at the resolved position.
  const nearest = new Map<string, Contact>()
  for (const a of contacts.sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset))) {
    const key = [a.nx, a.ny, a.offset, a.from, a.to].map((n) => n.toFixed(5)).join(',')
    if (nearest.has(key)) continue
    for (const b of nearest.values()) {
      const det = a.nx * b.ny - a.ny * b.nx
      if (a.guide === b.guide || Math.abs(det) < 0.1) continue
      const dx = (a.offset * b.ny - a.ny * b.offset) / det,
        dy = (a.nx * b.offset - a.offset * b.nx) / det
      if (Math.hypot(dx, dy) <= limit + eps && onSegment(a, dx, dy) && onSegment(b, dx, dy))
        pairs.push({ dx, dy, a, b })
    }
    nearest.set(key, a)
    if (nearest.size === 32) break
  }
  const byDistance = (a: Shift, b: Shift) => a.dx * a.dx + a.dy * a.dy - b.dx * b.dx - b.dy * b.dy
  const seen = new Set<string>()
  for (const { dx, dy, guide, a, b } of [...pairs.sort(byDistance), ...singles.sort(byDistance)]) {
    const key = dx.toFixed(6) + ',' + dy.toFixed(6)
    if (seen.has(key)) continue
    seen.add(key)
    let piece = { ...p, x: p.x + dx, y: p.y + dy }
    if (!fits(settings, piece, nearby)) {
      // Clipper rounds both outlines to 0.01 mm. At an oblique edge this
      // can turn exact tangency into a tiny overlap. Retry on the free
      // side of the same normals; never reduce the specified clearance.
      if (!a || (Math.abs(a.nx * a.ny) < eps && (!b || Math.abs(b.nx * b.ny) < eps))) continue
      const dot = b ? a.nx * b.nx + a.ny * b.ny : 0
      const x = (a.nx + (b?.nx ?? 0)) / (1 + dot),
        y = (a.ny + (b?.ny ?? 0)) / (1 + dot)
      if (Math.hypot(x, y) > 2) continue
      const corrected = [0.01, 0.02]
        .map((mm) => ({ ...piece, x: piece.x + mm * x, y: piece.y + mm * y }))
        .find((q) => fits(settings, q, nearby))
      if (!corrected) continue
      piece = corrected
    }
    return { piece, guides: guidesAt(contacts, dx, dy, guide), valid: true }
  }
  return { piece: p, guides: [], valid: fits(settings, p, nearby) }
}
