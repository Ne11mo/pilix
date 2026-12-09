import { insideDisc } from './disc'
import { compactLeft, tightenRow } from './compactContours'
import { separated } from './geometry'
import { purchasedIds, stockCandidates } from './stockCandidates'
import type { Board, CalculationInput, Paths, Rect } from './types'
import type { NestShape } from './trianglePairs'
import type { OutlineShape } from './contours'
import { clusterCost, clusterExtent } from './sheetNest'
import { triangleKey, complementary, pairOptions } from './trianglePairs'
import { instanceAngle } from './instanceAngle'
import {
  outline,
  area,
  combine,
  grow,
  bounds,
  usableBoundary,
  metrics,
  normalized,
  components,
  fragmentation,
  minSize,
} from './contours'

export interface NestOptions {
  compactResult?: boolean
  fillGaps?: boolean
  pairTriangles?: boolean
  nominalOnly?: boolean
  fragmentAware?: boolean
  clustered?: boolean
}
type NestBoard = Omit<Board, 'used' | 'signature'>
type NestSettings = CalculationInput & NestOptions
type Candidate = { x: number; y: number; tight: number; score: number }
type Band = [number, number, number]

// Area swept from the two reference edges to the occupied skyline.
// A gap inside a short row is charged even when a longer row spans the sheet.
function skyline(
  parts: Rect[],
  row: 'x' | 'y',
  cross: 'x' | 'y',
  span: 'w' | 'h',
  depth: 'w' | 'h',
) {
  const stops = [...new Set(parts.flatMap((p) => [p[row], p[row] + p[span]]))].sort((a, b) => a - b)
  const bands: Band[] = []
  let total = 0
  for (let i = 1; i < stops.length; i++) {
    let end = 0
    for (const p of parts)
      if (p[row] < stops[i] && p[row] + p[span] > stops[i - 1])
        end = Math.max(end, p[cross] + p[depth])
    bands.push([stops[i - 1], stops[i], end])
    total += (stops[i] - stops[i - 1]) * end
  }
  return { total, bands }
}
export function footprint(parts: Rect[]) {
  return skyline(parts, 'y', 'x', 'h', 'w').total + skyline(parts, 'x', 'y', 'w', 'h').total
}
function increase(bands: Band[], start: number, span: number, end: number) {
  let delta = span * end
  for (const [a, b, v] of bands) {
    const overlap = Math.max(0, Math.min(start + span, b) - Math.max(start, a))
    delta -= overlap * Math.min(end, v)
  }
  return delta
}
function rotated<T extends NestShape>(p: T) {
  const theta = ((Number(p.angle) || 0) * Math.PI) / 180
  if (!theta || p.circle) return p
  const c = Math.round(Math.cos(theta) * 1e12) / 1e12,
    s = Math.round(Math.sin(theta) * 1e12) / 1e12
  const rings: Paths = outline(p).map((r) => r.map(([x, y]) => [x * c - y * s, x * s + y * c]))
  const { w, h, contour } = normalized(rings)
  return { ...p, w, h, contour, canRotate: false }
}
function search<T extends NestShape>(s: NestSettings, b: NestBoard, p: T, economic: boolean) {
  const kerf = Number(s.k),
    margin = Number(s.m)
  const medium = usableBoundary(s, b)
  if (!medium.length) return null
  const keepOut = combine(b.parts.flatMap((q) => grow(outline(q), kerf)))
  const vacant = combine(medium, keepOut, 'difference')
  const pockets = b.parts
    .filter((q) => q.circle || q.contour)
    .flatMap((q) => [
      bounds(outline(q)),
      ...outline(q)
        .slice(1)
        .map((r) => bounds([r])),
    ])
  const tryShape = (shapeSpec: T) => {
    const p = shapeSpec,
      { w, h } = p,
      turned = false
    if (w > b.w + 0.01 || h > b.h + 0.01) return
    const candidates: Candidate[] = [],
      seen = new Set<string>()
    function add(x: number, y: number, tight: number) {
      x = Math.round(x * 100) / 100
      y = Math.round(y * 100) / 100
      if (x < 0 || y < 0 || x + w > b.w + 0.01 || y + h > b.h + 0.01) return
      const key = x + ',' + y
      if (seen.has(key)) return
      seen.add(key)
      candidates.push({ x, y, tight, score: 0 })
    }
    function around(r: Rect, tight: number) {
      for (const x of [r.x, r.x + r.w - w, r.x + (r.w - w) / 2])
        for (const y of [r.y, r.y + r.h - h, r.y + (r.h - h) / 2]) add(x, y, tight)
    }
    if (economic)
      for (const r of pockets) {
        around(r, 0)
        around({ x: r.x + kerf, y: r.y + kerf, w: r.w - 2 * kerf, h: r.h - 2 * kerf }, 0)
      }
    if (b.disc) add((b.w - w) / 2, (b.h - h) / 2, 1)
    const r = bounds(medium)
    around(r, 1)
    // At every possible row start, try the gaps between occupied bounding
    // boxes. Vertex samples and a coarse grid can miss an exact-width slot.
    const rowStarts = new Set([r.y, ...b.parts.map((q) => q.y + q.h + kerf)])
    const byX = b.parts.slice().sort((a, b) => a.x - b.x)
    for (const y of rowStarts) {
      if (y + h > r.y + r.h + 1e-8) continue
      let x = r.x
      for (const q of byX) {
        if (q.y >= y + h + kerf - 1e-8 || q.y + q.h + kerf <= y + 1e-8) continue
        if (x + w + kerf <= q.x + 1e-8) add(x, y, 1)
        x = Math.max(x, q.x + q.w + kerf)
      }
      add(x, y, 1)
    }
    for (const ring of vacant) {
      around(bounds([ring]), 1)
      const stride = Math.max(1, Math.floor(ring.length / 64))
      for (let i = 0; i < ring.length; i += stride) {
        const [x, y] = ring[i]
        for (const u of [x, x - w]) for (const v of [y, y - h]) add(u, v, 1)
      }
    }
    for (let j = 0; j <= 8; j++)
      for (let i = 0; i <= 8; i++) add(r.x + (i * (r.w - w)) / 8, r.y + (j * (r.h - h)) / 8, 1)
    if (economic && b.parts.some((o) => o.contour)) {
      const xs = new Set<number>(),
        ys = new Set<number>()
      for (const ring of vacant) {
        const step = Math.max(1, Math.ceil(ring.length / 32))
        for (let i = 0; i < ring.length; i += step) {
          const [x, y] = ring[i]
          xs.add(x)
          xs.add(x - w)
          ys.add(y)
          ys.add(y - h)
        }
      }
      const take = (v: Set<number>) =>
        [...v].sort((a, b) => a - b).filter((_, i) => i % Math.max(1, Math.ceil(v.size / 50)) === 0)
      for (const x of take(xs)) for (const y of take(ys)) add(x, y, 1)
    }
    const compact = economic && b.parts.length > 0 && b.parts.length <= 24
    const horizontal = compact ? skyline(b.parts, 'y', 'x', 'h', 'w').bands : [],
      vertical = compact ? skyline(b.parts, 'x', 'y', 'w', 'h').bands : []
    for (const c of candidates)
      if (compact)
        c.score =
          increase(horizontal, c.y, h, c.x + w) +
          increase(vertical, c.x, w, c.y + h) +
          Math.max(c.y + h, ...b.parts.map((q) => q.y + q.h)) * b.w * 2 -
          pockets.reduce(
            (n, r) =>
              n +
              Math.max(0, Math.min(c.x + w, r.x + r.w) - Math.max(c.x, r.x)) *
                Math.max(0, Math.min(c.y + h, r.y + r.h) - Math.max(c.y, r.y)),
            0,
          ) *
            6
    if (compact && s.clustered) {
      const maxX = Math.max(...b.parts.map((q) => q.x + q.w)),
        maxY = Math.max(...b.parts.map((q) => q.y + q.h))
      const total = b.parts.reduce((n, q) => n + q.w * q.h, w * h)
      for (const c of candidates)
        c.score = clusterCost(
          Math.max(maxX, c.x + w) - margin,
          Math.max(maxY, c.y + h) - margin,
          total,
        )
    }
    candidates.sort((a, b) =>
      compact
        ? a.score - b.score || a.y - b.y || a.x - b.x
        : a.tight - b.tight || a.y - b.y || a.x - b.x,
    )
    const local = outline({ ...p, x: 0, y: 0, w, h, turned })
    function valid(c: Pick<Rect, 'x' | 'y'>) {
      const q = { ...p, x: c.x, y: c.y, w, h, turned, rotate: turned }
      if (
        !b.disc &&
        !b.contour &&
        (q.x < margin - 1e-8 ||
          q.y < margin - 1e-8 ||
          q.x + w > b.w - margin + 1e-8 ||
          q.y + h > b.h - margin + 1e-8)
      )
        return false
      if (
        !economic &&
        b.parts.some(
          (o) =>
            q.x < o.x + o.w + kerf &&
            q.x + q.w + kerf > o.x &&
            q.y < o.y + o.h + kerf &&
            q.y + q.h + kerf > o.y,
        )
      )
        return false
      const shape: Paths = local.map((r) => r.map(([x, y]) => [x + c.x, y + c.y]))
      if (b.disc && !b.contour && !q.contour) {
        // Polygon offsets approximate a circle and can reject a concentric
        // part whose diameter exactly matches the clear diameter of the disc.
        return (
          insideDisc(b.w, q, margin) &&
          b.parts.every((o) =>
            o.contour
              ? area(combine(shape, grow(outline(o), kerf), 'intersection')) < 0.001
              : separated(q, o, kerf),
          )
        )
      }
      return area(combine(shape, vacant, 'difference')) < 0.001
    }
    let bestPosition = null,
      bestCost = Infinity,
      tested = 0
    // On a rectangular blank a lone piece can keep both reference edges,
    // regardless of the small disconnected scraps between its teeth.
    if (
      !b.disc &&
      !b.contour &&
      !b.parts.length &&
      s.parts.length === 1 &&
      +s.parts[0].q === 1 &&
      valid({ x: margin, y: margin })
    ) {
      return { ...p, x: margin, y: margin, w, h, turned, rotate: turned }
    }
    for (const c of candidates)
      if (valid(c)) {
        const result = { ...p, x: c.x, y: c.y, w, h, turned, rotate: turned }
        if (compact)
          for (const axis of ['x', 'y', 'x'] as const) {
            let delta = result[axis] / 2
            while (delta >= 0.01) {
              const test = { ...result, [axis]: Math.round((result[axis] - delta) * 100) / 100 }
              if (test[axis] >= 0 && valid(test)) result[axis] = test[axis]
              else delta /= 2
            }
          }
        if (!s.fragmentAware) return result
        const free = components(combine(vacant, grow(outline(result), kerf), 'difference'))
        const cost = fragmentation(free, minSize(s)).penalty
        if (cost < bestCost) {
          bestCost = cost
          bestPosition = result
        }
        if (cost < 0.1 || ++tested >= 5) break
      }
    return bestPosition
  }
  const angles = new Set([p.angle ?? 0])
  if (p.canRotate && !p.circle && !s.nominalOnly) {
    angles.add(90)
    if (p.contour && economic) {
      angles.add(180)
      angles.add(270)
      const edges = outline(p)
        .flatMap((r) =>
          r.map(([x, y], i) => {
            const [u, v] = r[(i + 1) % r.length]
            return {
              length: Math.hypot(u - x, v - y),
              angle:
                Math.round(((180 - (Math.atan2(v - y, u - x) * 180) / Math.PI) % 180) * 100) / 100,
            }
          }),
        )
        .sort((a, b) => b.length - a.length)
      for (const edge of edges.slice(0, 3)) {
        angles.add(edge.angle)
        angles.add((edge.angle + 180) % 360)
      }
    }
  }
  let best = null,
    rank = Infinity
  for (const angle of angles) {
    const q = tryShape(rotated({ ...p, angle }))
    if (!q) continue
    const occupied = [...b.parts, q],
      score =
        (b.parts.length < 30 ? footprint(occupied) : q.x + q.w) +
        Math.max(...occupied.map((o) => o.y + o.h)) * b.w * 2
    const detached = s.fragmentAware
      ? fragmentation(components(combine(vacant, grow(outline(q), kerf), 'difference')), minSize(s))
          .penalty
      : 0
    const cost = (s.clustered ? clusterExtent(occupied, margin) : score) + 4 * detached
    if (cost < rank) {
      rank = cost
      best = q
    }
  }
  return best
}
export function contourNest(s: NestSettings, economic: boolean, order = 0): Board[] {
  const rack = stockCandidates(s),
    purchase = (s.source && s.purchase) || s
  const make = (v: OutlineShape, stock: boolean, id: string): NestBoard => ({
    id,
    stock,
    disc: stock && v.shape === 'Круг',
    contour: stock ? v.contour : null,
    w: +v.w,
    h: +v.h,
    parts: [],
    cuts: [],
    free: [],
  })
  const boards = rack.map((item) => make(item, true, item.id)),
    parts = s.parts.flatMap((p) =>
      Array.from({ length: +p.q }, (_, i) => ({
        angle: instanceAngle(p, i),
        id: p.id,
        uid: p.id + '/' + i,
        label: p.name,
        w: +p.w,
        h: p.shape === 'Круг' ? +p.w : +p.h,
        circle: p.shape === 'Круг',
        contour: p.shape === 'Контур' ? p.contour : null,
        canRotate: instanceAngle(p, i) === null,
      })),
    )
  parts.sort((a, b) =>
    order === 1
      ? b.w * b.h - a.w * a.h
      : order === 2
        ? Number(b.w * b.h > 200000) - Number(a.w * a.h > 200000) ||
          Number(!!b.contour) - Number(!!a.contour) ||
          Number(a.circle) - Number(b.circle) ||
          b.w * b.h - a.w * a.h
        : economic
          ? Number(!!(b.circle || b.contour)) - Number(!!(a.circle || a.contour)) ||
            b.w * b.h - a.w * a.h
          : b.w * b.h - a.w * a.h,
  )
  const nextId = purchasedIds(rack)
  const consumed = new Set<string>(),
    triangleGroups = new Map<string, typeof parts>()
  if (s.pairTriangles)
    for (const p of parts) {
      const key = triangleKey(p)
      if (key) {
        if (!triangleGroups.has(key)) triangleGroups.set(key, [])
        triangleGroups.get(key)!.push(p)
      }
    }
  for (let n = 0; n < parts.length; n++) {
    const p = parts[n]
    if (consumed.has(p.uid)) continue
    consumed.add(p.uid)
    if (s.pairTriangles && p.contour?.length === 1 && p.contour[0].length === 3) {
      const mate = triangleGroups
        .get(triangleKey(p)!)
        ?.find((q) => !consumed.has(q.uid) && complementary(p, q))
      const options = mate ? pairOptions(p, mate, +s.k) : []
      if (mate && options.length) {
        const fresh = make(purchase, false, '')
        let paired = false
        for (const board of [...boards, fresh]) {
          for (const option of options) {
            const block = search(s, board, { w: option.w, h: option.h, angle: 0 }, economic)
            if (!block) continue
            board.parts.push(
              ...option.members.map((q) => ({ ...q, x: q.x + block.x, y: q.y + block.y })),
            )
            if (board === fresh) {
              board.id = nextId()
              boards.push(board)
            }
            consumed.add(mate.uid)
            paired = true
            break
          }
          if (paired) break
          // Give each remnant a chance to take a single triangle before pairing
          // on another blank, especially when two small remnants fit one each.
          if (board.stock && (search(s, board, p, economic) || search(s, board, mate, economic)))
            break
        }
        if (paired) continue
      }
    }
    let done = false
    for (const b of boards) {
      const q =
        search(s, b, p, economic) ?? (s.fillGaps && b.parts.length ? search(s, b, p, true) : null)
      if (q) {
        b.parts.push(q)
        done = true
        break
      }
    }
    if (!done) {
      const b = make(purchase, false, nextId()),
        q = search(s, b, p, economic)
      if (!q) throw Error('Не помещается на заготовку: ' + p.label)
      b.parts.push(q)
      boards.push(b)
    }
  }
  return boards
    .filter((b) => b.parts.length)
    .map((b) => {
      if ((economic || s.compactResult) && b.parts.length > 1 && b.parts.some((p) => p.contour)) {
        b.parts = compactLeft(s, b)
        b.parts = tightenRow(s, b)
      }
      const signature = JSON.stringify([
        s.k,
        s.m,
        b.contour,
        b.parts.map((p) => [p.uid, p.x, p.y, p.w, p.h, p.contour]),
      ])
      const used = b.parts.reduce((n, p) => n + area(outline(p)), 0)
      return { ...b, signature, used, fill: used / area(outline(b)) }
    })
}
export function cheaper(s: CalculationInput, a: Board[], b: Board[]) {
  const x = metrics(s, a),
    y = metrics(s, b)
  if (x.buy !== y.buy) return x.buy < y.buy
  const fraction = (s.returnPercent ?? 70) / 100
  const saving = y.total - fraction * y.credit - (x.total - fraction * x.credit)
  if (Math.abs(saving) > 0.1) return saving > 0
  if (Math.abs(x.split - y.split) > 0.1) return x.split < y.split
  return x.small < y.small
}
