import { area, combine, components, grow, normalized, outline } from './contours'

import type { Paths, Point, Stock } from './types'

export type ReceiptPiece = {
  board: number
  uid: string
  x: number
  y: number
  w: number
  h: number
  contour?: Paths
  circle?: boolean
}

export function parseExactAngle(text: string): number | null {
  const value = text.trim().replace('−', '-').replace(',', '.')
  if (!/^[+-]?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value)) return null
  const angle = Number(value)
  return Number.isFinite(angle) && Math.abs(angle) <= Number.MAX_SAFE_INTEGER / 100 ? angle : null
}

export function sliderAngle(angle: number): number {
  const remainder = angle % 360
  const signed = remainder > 180 ? remainder - 360 : remainder < -180 ? remainder + 360 : remainder
  return Math.round(signed * 100) / 100 || 0
}

export function editReceiptSelection(
  available: Paths[],
  selected: ReceiptPiece[],
  board: number,
  drawing: Paths,
  operation: 'keep' | 'remove' | 'replace',
  kerf: number,
): ReceiptPiece[] {
  const stock = available.flat()
  // Intersecting two coincident outlines can drop a user-added collinear
  // point. Keep the drawn ring intact when no clipping is necessary.
  const region =
    operation === 'replace' && !combine(drawing, stock, 'difference').length
      ? drawing
      : combine(drawing, stock, 'intersection', false, operation === 'replace')
  if (area(region) <= 0.01) throw new Error('В выделении нет свободного материала.')

  const intersects = (a: Paths, b: Paths) => area(combine(a, b, 'intersection')) > 0.01
  const onBoard = selected.filter((piece) => piece.board === board)
  const touched = onBoard.filter((piece) => intersects(outline(piece), region))
  const asPieces = (paths: Paths): ReceiptPiece[] =>
    components(paths, operation === 'replace')
      .filter((rings: Paths) => area(rings) > 0.01)
      .map((rings: Paths) => ({ ...normalized(rings), board, uid: crypto.randomUUID() }))

  if (operation === 'replace') {
    return [...selected.filter((piece) => piece.board !== board), ...asPieces(region)]
  }
  if (operation === 'remove') {
    if (!touched.length) throw new Error('Нарисуйте вырез на выбранном остатке.')
    const removed = grow(region, kerf)
    return selected.flatMap((piece) => {
      if (piece.board !== board || !intersects(outline(piece), removed)) return [piece]
      return asPieces(combine(outline(piece), removed, 'difference'))
    })
  }

  const kept = selected.filter((piece) => !touched.includes(piece))
  const protectedStock = onBoard
    .filter((piece) => !touched.includes(piece))
    .flatMap((piece) => grow(outline(piece), kerf))
  const added = asPieces(combine(region, protectedStock, 'difference'))
  if (!added.length) throw new Error('Для этой области недостаточно места с учётом пропила.')
  return [...kept, ...added]
}

export function splitStockItem(item: Stock): Stock[] {
  if (!item.contour?.length) return [item]
  const pieces = components(outline(item)).sort((a, b) => area(b) - area(a))
  if (!pieces.length) throw Error('В остатке нет материала.')
  if (pieces.length === 1) return [item]
  return pieces.map((piece, index) => {
    const { w, h, contour } = normalized(piece)
    return {
      ...item,
      id: index === 0 ? item.id : 'О-' + crypto.randomUUID().slice(0, 8),
      w,
      h,
      contour,
    }
  })
}

// Project in the coordinate system of the view. In 3D this is the projected
// top surface, so close parallel edges are picked by actual screen distance.
type EdgeHit = { ring: number; index: number; point: Point }
export function nearestEdge(paths: Paths, [x, y]: Point, tolerance: number): EdgeHit | null {
  let closest: EdgeHit | null = null
  let best = tolerance * tolerance
  paths.forEach((ring, i) => {
    ring.forEach(([ax, ay], j) => {
      const [bx, by] = ring[(j + 1) % ring.length]
      const dx = bx - ax,
        dy = by - ay,
        length2 = dx * dx + dy * dy
      if (!length2) return
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length2))
      const px = ax + t * dx,
        py = ay + t * dy
      const d = (x - px) ** 2 + (y - py) ** 2
      if (d < best) {
        best = d
        closest = { ring: i, index: j, point: [px, py] }
      }
    })
  })
  return closest
}
