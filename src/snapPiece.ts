import { outline } from './contours'
import { fits } from './geometry'
import type { PlacedPart, Point } from './types'

export type SnapGuide = { start: Point; end: Point }

export function snapRadius(svg: SVGSVGElement | null) {
  const matrix = svg?.getScreenCTM()
  return matrix ? 8 / Math.hypot(matrix.a, matrix.b) : 0
}

function project(p: Point, a: Point, b: Point): Point {
  const dx = b[0] - a[0],
    dy = b[1] - a[1]
  const t = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy) || 0),
  )
  return [a[0] + t * dx, a[1] + t * dy]
}

export function snapPiece(
  settings: Parameters<typeof fits>[0],
  p: PlacedPart,
  parts: PlacedPart[],
  radius: number,
) {
  const kerf = Number(settings.k),
    reach = radius + kerf
  const candidates: {
    dx: number
    dy: number
    distance: number
    guide: SnapGuide
    parallel: number
  }[] = []
  const moving = outline(p)
  const long = settings.kind === 'Профиль' || settings.kind === 'Кругляк'
  for (const q of parts) {
    if (
      q.uid === p.uid ||
      q.x > p.x + p.w + reach ||
      p.x > q.x + q.w + reach ||
      q.y > p.y + p.h + reach ||
      p.y > q.y + q.h + reach
    )
      continue
    for (const ring of outline(q))
      for (let j = 0; j < ring.length; j++) {
        const start = ring[j],
          end = ring[(j + 1) % ring.length]
        const ex = end[0] - start[0],
          ey = end[1] - start[1],
          length = Math.hypot(ex, ey)
        if (!length) continue
        for (const path of moving)
          for (let i = 0; i < path.length; i++) {
            const a = path[i],
              b = path[(i + 1) % path.length]
            if (
              Math.max(a[0], b[0]) + reach < Math.min(start[0], end[0]) ||
              Math.min(a[0], b[0]) - reach > Math.max(start[0], end[0]) ||
              Math.max(a[1], b[1]) + reach < Math.min(start[1], end[1]) ||
              Math.min(a[1], b[1]) - reach > Math.max(start[1], end[1])
            )
              continue
            const ax = b[0] - a[0],
              ay = b[1] - a[1]
            const parallel = Math.abs(ax * ex + ay * ey) / (length * Math.hypot(ax, ay) || 1)
            const pairs = [
              [a, project(a, start, end)],
              [project(start, a, b), start],
            ]
            // Include both segment ends so the highlighted edge also works when
            // it extends past the moving edge in just one direction.
            pairs.push([b, project(b, start, end)], [project(end, a, b), end])
            for (const [source, target] of pairs) {
              const x = source[0] - target[0],
                y = source[1] - target[1],
                gap = Math.hypot(x, y)
              if (gap > reach) continue
              for (const side of kerf ? [1, -1] : [1]) {
                const dx = (gap ? x / gap : ey / length) * kerf * side - x
                const dy = (gap ? y / gap : -ex / length) * kerf * side - y
                const distance = Math.hypot(dx, dy)
                if (distance <= radius && (!long || Math.abs(dy) < 1e-8))
                  candidates.push({
                    dx,
                    dy: long ? 0 : dy,
                    distance,
                    guide: { start, end },
                    parallel,
                  })
              }
            }
          }
      }
  }
  candidates.sort((a, b) => a.distance - b.distance || b.parallel - a.parallel)
  const seen = new Set<string>()
  for (const c of candidates) {
    const key = c.dx.toFixed(5) + ',' + c.dy.toFixed(5)
    if (seen.has(key)) continue
    seen.add(key)
    const piece = { ...p, x: p.x + c.dx, y: p.y + c.dy }
    if (fits(settings, piece, parts)) return { piece, guide: c.guide, valid: true }
  }
  return { piece: p, guide: null, valid: fits(settings, p, parts) }
}
