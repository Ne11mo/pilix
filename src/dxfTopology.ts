import { bounds, combine, signed } from './contours'
import type { Paths, Point } from './types'

const joinTolerance = 0.01
const same = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1]
type Endpoint = { point: Point; edges: number[] }

function joinEdges(open: Paths): Paths {
  const cells = new Map<string, Endpoint[]>()
  function endpoint(p: Point) {
    const x = Math.floor(p[0] / joinTolerance),
      y = Math.floor(p[1] / joinTolerance)
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const n of cells.get([x + dx, y + dy].join(',')) ?? [])
          if (Math.hypot(n.point[0] - p[0], n.point[1] - p[1]) <= joinTolerance) return n
    const n: Endpoint = { point: p, edges: [] }
    const key = [x, y].join(',')
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key)!.push(n)
    return n
  }
  const ends = open.map((path, i) => {
    const a = endpoint(path[0]),
      b = endpoint(path[path.length - 1])
    a.edges.push(i)
    b.edges.push(i)
    return [a, b]
  })
  for (const nodes of cells.values())
    for (const node of nodes) {
      if (node.edges.length > 2)
        throw Error('В DXF найдено разветвление. Уберите дубли и вспомогательные линии.')
      if (node.edges.length !== 2)
        throw Error('Контур DXF разомкнут. Совместите концы линий и дуг с точностью 0,01 мм.')
    }
  const visited = new Set<number>(),
    loops: Paths = []
  for (let i = 0; i < open.length; i++) {
    if (visited.has(i)) continue
    const ring: Point[] = [],
      start = ends[i][0]
    let edge = i,
      node = start
    do {
      const forward = ends[edge][0] === node
      const path = forward ? open[edge] : [...open[edge]].reverse()
      ring.push(node.point, ...path.slice(1, -1))
      visited.add(edge)
      node = ends[edge][forward ? 1 : 0]
      edge = node.edges[0] === edge ? node.edges[1] : node.edges[0]
    } while (node !== start)
    loops.push(ring)
  }
  return loops
}

// Use integer hundredths of a millimetre, matching the editor's Clipper grid.
function validateRings(rings: Paths) {
  const cross = (a: Point, b: Point, c: Point) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  const edges = rings
    .flatMap((ring, ri) =>
      ring.map((a, i) => {
        const b = ring[(i + 1) % ring.length],
          previous = ring[(i + ring.length - 1) % ring.length]
        if (
          cross(previous, a, b) === 0 &&
          (previous[0] - a[0]) * (b[0] - a[0]) + (previous[1] - a[1]) * (b[1] - a[1]) > 0
        )
          throw Error('Линии DXF накладываются друг на друга. Уберите дубли.')
        return {
          a,
          b,
          i,
          ri,
          x: Math.min(a[0], b[0]),
          right: Math.max(a[0], b[0]),
          y: Math.min(a[1], b[1]),
          bottom: Math.max(a[1], b[1]),
        }
      }),
    )
    .sort((a, b) => a.x - b.x)
  let checks = 0
  for (let i = 0; i < edges.length; i++) {
    const p = edges[i]
    for (let j = i + 1; j < edges.length && edges[j].x <= p.right; j++) {
      if (++checks > 4000000) throw Error('Упростите слишком сложную геометрию DXF.')
      const q = edges[j]
      if (p.y > q.bottom || q.y > p.bottom) continue
      const distance = Math.abs(p.i - q.i)
      if (p.ri === q.ri && (distance === 1 || distance === rings[p.ri].length - 1)) continue
      if (
        Math.sign(cross(p.a, p.b, q.a)) * Math.sign(cross(p.a, p.b, q.b)) <= 0 &&
        Math.sign(cross(q.a, q.b, p.a)) * Math.sign(cross(q.a, q.b, p.b)) <= 0
      )
        throw Error('Границы DXF пересекаются или касаются. Разделите внешний контур и отверстия.')
    }
  }
}

export function partPaths(closed: Paths, open: Paths): Paths {
  const loops = [...closed, ...joinEdges(open)]
  if (!loops.length) throw Error('В пространстве модели DXF нет контуров детали.')
  const { x, y, w, h } = bounds(loops)
  if (!(w > 0 && h > 0 && w <= 100000 && h <= 100000))
    throw Error('Проверьте габариты и единицы DXF. Максимальный размер детали — 100 000 мм.')
  const rings = loops.map((loop) => {
    const ring: Point[] = []
    for (const [px, py] of loop) {
      // CAD has Y upwards; the cutting map and the vector editor have Y downwards.
      const p: Point = [Math.round((px - x) * 100), Math.round((h - (py - y)) * 100)]
      if (!ring.length || !same(p, ring[ring.length - 1])) ring.push(p)
    }
    if (ring.length > 1 && same(ring[0], ring[ring.length - 1])) ring.pop()
    if (ring.length < 3) throw Error('Вырожденный контур DXF. Проверьте геометрию детали.')
    return ring
  })
  validateRings(rings)
  const mm: Paths = rings.map((r) => r.map(([x, y]) => [x / 100, y / 100]))
  const paths = combine(mm, [], 'union', true)
  if (paths.length !== rings.length || paths.some((r) => Math.abs(signed(r)) < 0.01))
    throw Error('Одна из границ DXF выродилась. Проверьте размер самого мелкого контура.')
  if (paths.filter((r) => signed(r) > 0).length !== 1)
    throw Error('Экспортируйте одну связную деталь с отверстиями в отдельный DXF.')
  return paths
}
