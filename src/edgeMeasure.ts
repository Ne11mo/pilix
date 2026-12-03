import type { Board, Part, PlacedPart, Point } from './types'
import { outline } from './contours'

export function edgeRuns(p: PlacedPart, spec?: Part) {
  if (!spec || !(Number(spec.edgeMM) > 0 || (spec.edgeMM == null && spec.edges))) return []
  const runs: [Point, Point][] = []
  for (const r of outline(p))
    for (let i = 0; i < r.length; i++) {
      if (
        spec.edgeMM == null &&
        spec.edges &&
        !p.contour &&
        !p.circle &&
        !(spec.edges & (1 << (i - (p.rotate ? 1 : 0) + 4) % 4))
      )
        continue
      runs.push([r[i], r[(i + 1) % r.length]])
    }
  return runs
}
export function edgeLength(boards: Board[], specs: Part[]) {
  const rows = new Map(specs.map((p) => [p.id, p]))
  let mm = 0
  for (const b of boards)
    for (const p of b.parts)
      for (const [[x, y], [u, v]] of edgeRuns(p, rows.get(p.id))) mm += Math.hypot(u - x, v - y)
  return mm
}
