import type { CalculationInput, Paths, PlacedPart } from './types'
import { normalized, outline } from './contours'
import { stockCandidates } from './stockCandidates'

export function currentAngle(p: Pick<PlacedPart, 'angle' | 'rotate'>) {
  return Number(p.angle ?? (p.rotate ? 90 : 0))
}
export function turnPiece(piece: PlacedPart, angle: number, dx = 0, dy = 0) {
  const delta = ((angle - currentAngle(piece)) * Math.PI) / 180,
    c = Math.cos(delta),
    s = Math.sin(delta)
  const cx = piece.x + piece.w / 2,
    cy = piece.y + piece.h / 2
  const rotated: Paths = outline(piece).map((r) =>
    r.map(([x, y]) => [
      cx + dx + (x - cx) * c - (y - cy) * s,
      cy + dy + (x - cx) * s + (y - cy) * c,
    ]),
  )
  return { ...piece, ...normalized(rotated), angle, turned: false, rotate: false }
}
// A hand-arranged map is valid only for the specification and stock it was made from.
export function layoutKey(s: CalculationInput) {
  const stock = stockCandidates(s)
  return JSON.stringify([
    s.kind,
    s.w,
    s.h,
    s.t,
    s.k,
    s.m,
    s.material,
    s.parts,
    s.source,
    s.purchase,
    stock.length > 1 ? stock : stock[0],
    s.minRemnant,
    s.returnPercent,
  ])
}
