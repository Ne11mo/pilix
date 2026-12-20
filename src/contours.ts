import C from 'clipper-lib'
import type { Board, CalculationInput, NumericInput, Paths, Point, Rect, Shape } from './types'

export interface OutlineShape {
  x?: number
  y?: number
  w: NumericInput
  h: NumericInput
  contour?: Paths | null
  turned?: boolean
  shape?: Shape
  circle?: boolean
  disc?: boolean
}
type CutSettings = Pick<
  CalculationInput,
  'kind' | 'm' | 'k' | 'minRemnant' | 'returnPercent' | 'price'
>
type CutBoard = Pick<Board, 'w' | 'h' | 'contour' | 'parts' | 'cuts' | 'stock' | 'disc'>
type Operation = 'union' | 'intersection' | 'difference'

const scale = 100
const integer = (paths: Paths) =>
  paths.map((r) => r.map(([x, y]) => ({ X: Math.round(x * scale), Y: Math.round(y * scale) })))
const decimal = (paths: C.Paths): Paths =>
  paths.map((r) => r.map(({ X, Y }) => [X / scale, Y / scale]))
const fill = C.PolyFillType.pftNonZero
export function combine(
  a: Paths,
  b: Paths = [],
  op: Operation = 'union',
  even = false,
  preserveVertices = false,
): Paths {
  const clip = new C.Clipper()
  clip.PreserveCollinear = preserveVertices
  clip.AddPaths(integer(a), C.PolyType.ptSubject, true)
  clip.AddPaths(integer(b), C.PolyType.ptClip, true)
  const result: C.Paths = []
  clip.Execute(
    { union: 1, intersection: 0, difference: 2 }[op],
    result,
    even ? 0 : fill,
    even ? 0 : fill,
  )
  return decimal(result)
}
export function grow(paths: Paths, mm: number, join = C.JoinType.jtRound) {
  if (!paths.length || !mm) return paths
  const offset = new C.ClipperOffset(2, 5),
    out: C.Paths = []
  offset.AddPaths(integer(paths), join, C.EndType.etClosedPolygon)
  offset.Execute(out, Math.round(mm * scale))
  return decimal(out)
}
export function signed(r: Point[]) {
  return (
    r.reduce((a, [x, y], i) => {
      const [u, v] = r[(i + 1) % r.length]
      return a + x * v - y * u
    }, 0) / 2
  )
}
export const area = (paths: Paths) => Math.abs(paths.reduce((a, r) => a + signed(r), 0))
const serialized = new WeakMap<Paths, string>()
export function svgPath(paths: Paths) {
  let d = serialized.get(paths)
  if (d == null) {
    const fmt = (v: number) => Math.round(v * 100) / 100
    d = paths.map((r) => 'M' + r.map(([x, y]) => fmt(x) + ' ' + fmt(y)).join('L') + 'Z').join('')
    serialized.set(paths, d)
  }
  return d
}
export const box = (x: number, y: number, w: number, h: number): Paths => [
  [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ],
]
export function oval(x: number, y: number, w: number, h: number): Paths {
  const n = Math.min(512, Math.max(64, Math.ceil(Math.PI * Math.sqrt(Math.max(w, h) / 0.2))))
  return [
    Array.from({ length: n }, (_, i) => [
      x + (w / 2) * (1 + Math.cos((i * 2 * Math.PI) / n)),
      y + (h / 2) * (1 + Math.sin((i * 2 * Math.PI) / n)),
    ]),
  ]
}
export function bounds(paths: Paths): Rect {
  let x = Infinity,
    y = Infinity,
    r = -Infinity,
    b = -Infinity
  for (const ring of paths)
    for (const [u, v] of ring) {
      x = Math.min(x, u)
      y = Math.min(y, v)
      r = Math.max(r, u)
      b = Math.max(b, v)
    }
  return { x, y, w: r - x, h: b - y }
}
export function normalized(paths: Paths): Rect & { contour: Paths } {
  const { x, y, w, h } = bounds(paths)
  if (!(w > 0 && h > 0 && area(paths) > 0.01)) throw Error('Контур должен содержать материал.')
  return { x, y, w, h, contour: paths.map((r) => r.map(([u, v]) => [(u - x) / w, (v - y) / h])) }
}
const outlines = new WeakMap<OutlineShape, OutlineShape & { paths: Paths }>()
export function outline(p: OutlineShape): Paths {
  const prior = outlines.get(p)
  if (
    prior &&
    prior.x === p.x &&
    prior.y === p.y &&
    prior.w === p.w &&
    prior.h === p.h &&
    prior.contour === p.contour &&
    prior.turned === p.turned &&
    prior.shape === p.shape &&
    prior.circle === p.circle &&
    prior.disc === p.disc
  )
    return prior.paths
  const paths = makeOutline(p)
  outlines.set(p, {
    x: p.x,
    y: p.y,
    w: p.w,
    h: p.h,
    contour: p.contour,
    turned: p.turned,
    shape: p.shape,
    circle: p.circle,
    disc: p.disc,
    paths,
  })
  return paths
}
function makeOutline(p: OutlineShape): Paths {
  const x = Number(p.x) || 0,
    y = Number(p.y) || 0,
    w = +p.w,
    h = +p.h
  if (p.contour)
    return p.contour.map((r) =>
      r.map(([u, v]) => (p.turned ? [x + (1 - v) * w, y + u * h] : [x + u * w, y + v * h])),
    )
  return p.disc || p.circle || p.shape === 'Круг' ? oval(x, y, w, h) : box(x, y, w, h)
}
export function components(paths: Paths, preserveVertices = false): Paths[] {
  const tree = new C.PolyTree(),
    clip = new C.Clipper()
  clip.PreserveCollinear = preserveVertices
  clip.AddPaths(integer(paths), C.PolyType.ptSubject, true)
  clip.Execute(1, tree, fill, fill)
  const out: Paths[] = []
  for (let n = tree.GetFirst(); n; n = n.GetNext())
    if (!n.IsHole()) out.push(decimal([n.Contour(), ...n.Childs().map((c) => c.Contour())]))
  return out
}
export function usableBoundary(s: Pick<CutSettings, 'kind' | 'm'>, b: OutlineShape) {
  if (['Кругляк', 'Профиль'].includes(s.kind)) return box(+s.m, 0, +b.w - 2 * +s.m, +b.h)
  return grow(outline(b), -s.m)
}
export function remnants(s: CutSettings, b: CutBoard) {
  const raw = usableBoundary(s, b)
  const scraps = b.parts.flatMap((p) => grow(outline(p), +s.k))
  for (const [x, y, u, v] of b.cuts || [])
    if (+s.k > 0) scraps.push(...box(x, y, Math.max(+s.k, u - x), Math.max(+s.k, v - y)))
  return components(combine(raw, combine(scraps), 'difference'))
}
export const minSize = (s: Pick<CutSettings, 'minRemnant'>) =>
  Math.max(1, Number(s.minRemnant) || 100)
export function scoreBoard(s: CutSettings, b: CutBoard, accepted?: Paths[]) {
  const pieces = remnants(s, b),
    min = minSize(s),
    long = ['Кругляк', 'Профиль'].includes(s.kind)
  let credit = 0,
    small = 0,
    scrap = 0
  const selected: Paths[] = []
  function recover(paths: Paths, manual = false) {
    const core = long
      ? bounds(paths).w >= min
        ? paths
        : []
      : grow(paths, -(min / 2 - 0.01), C.JoinType.jtMiter)
    if (!core.length) return manual ? paths : []
    return long
      ? paths
      : combine(paths, grow(core, min / 2 - 0.01, C.JoinType.jtMiter), 'intersection')
  }
  function value(paths: Paths, recovered: Paths) {
    const frame = bounds(paths)
    return area(recovered) * Math.min(1, area(paths) / (frame.w * frame.h))
  }
  // Narrow scrap is a property of the original cut, even after a partial return.
  for (const paths of pieces) {
    const recovered = recover(paths)
    if (!recovered.length) {
      small++
      scrap += area(paths)
      continue
    }
    selected.push(paths)
    if (!accepted) credit += value(paths, recovered)
    const slivers = components(combine(paths, recovered, 'difference')).filter((r) => area(r) >= 1)
    small += slivers.length
    scrap += area(paths) - area(recovered)
  }
  // An empty saved list means the operator explicitly returned nothing.
  if (accepted) for (const paths of accepted) credit += value(paths, recover(paths, true))
  return {
    credit,
    small,
    scrap,
    selected: accepted ?? selected,
    split: fragmentation(pieces, min).penalty,
    total: area(outline(b)),
    used: b.parts.reduce((n, p) => n + area(outline(p)), 0),
  }
}
export function metrics<T extends CutBoard>(
  s: CutSettings,
  boards: T[],
  record?: (board: T, selected: Paths[], usage: ReturnType<typeof scoreBoard>) => void,
  accepted?: (board: T) => Paths[],
) {
  const v = {
    eff: 0,
    loss: 0,
    cost: 0,
    count: 0,
    credit: 0,
    small: 0,
    scrap: 0,
    split: 0,
    total: 0,
    used: 0,
    buy: 0,
  }
  for (const b of boards) {
    const q = scoreBoard(s, b, accepted?.(b))
    record?.(b, q.selected, q)
    v.count += q.selected.length
    for (const k of ['credit', 'small', 'scrap', 'split', 'total', 'used'] as const) v[k] += q[k]
    if (!b.stock) v.buy += q.total
  }
  v.loss = Math.max(0, v.total - v.used - v.credit)
  v.cost = ((v.total - v.credit * ((s.returnPercent ?? 70) / 100)) / 1e6) * (Number(s.price) || 0)
  v.eff = v.total ? (v.used + v.credit) / v.total : 0
  return v
}

// Free material disconnected from the largest remaining piece of each board.
// Use the actual post-kerf contours, including interior holes and through cuts.
export function fragmentation(pieces: Paths[], min: number) {
  const sizes = pieces.map(area).filter((v) => v >= 0.1)
  const largest = Math.max(0, ...sizes),
    detached = sizes.reduce((a, v) => a + v, 0) - largest
  // Charge small offcuts in proportion to their area, with the full surcharge
  // reserved for larger fragments. The largest piece incurs no surcharge.
  const maxSurcharge = min * min * 0.25
  const surcharge =
    sizes.reduce((sum, size) => sum + Math.min(size, maxSurcharge), 0) -
    Math.min(largest, maxSurcharge)
  return {
    largest,
    fragments: sizes.length,
    penalty: detached + surcharge,
  }
}
